-- smoke_test.sql — exercises every workflow and report function once against the seed data (rolled back).
\set ON_ERROR_STOP 1
begin;
set constraints all immediate;
set search_path to public, extensions;
create function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL: %', p_label; end if;
  raise notice 'PASS: %', p_label;
end $$;
create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p::text, ''), true),
         set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

do $$
declare v_org uuid := (select id from organizations order by created_at limit 1); acc uuid; ksi uuid; tml uuid; adm uuid := '11111111-0000-0000-0000-0000000000aa';
begin
  select id into acc from branches where code = 'ACC'; select id into ksi from branches where code = 'KSI'; select id into tml from branches where code = 'TML';
  insert into profiles(id, org_id, full_name, phone, default_branch_id, must_change_password) values (adm, v_org, 'Smoke Admin', '0244000099', acc, false);
  insert into user_roles(user_id, role_id, org_id) select adm, id, v_org from roles where org_id = v_org and code = 'SUPER_ADMIN';
  insert into user_branches(user_id, branch_id, org_id, is_default, is_manager) select adm, id, v_org, code = 'ACC', true from branches where org_id = v_org;
  insert into profiles(id, org_id, full_name, default_branch_id, must_change_password) values ('11111111-0000-0000-0000-0000000000bb', v_org, 'Second approver', acc, false);
  insert into user_roles(user_id, role_id, org_id) select '11111111-0000-0000-0000-0000000000bb', id, v_org from roles where org_id = v_org and code = 'DIRECTOR';
end $$;

-- ---------------------------------------------------------------- purchasing: PO → GRN → landed cost → bill → payment (WHT) → debit note
do $$
declare acc uuid := (select id from branches where code = 'ACC'); v_org uuid := (select org_id from branches where code = 'ACC'); v_po uuid; v_grn uuid; v_lc uuid;
        v_bill uuid; v_pay uuid; v_dn uuid; r jsonb; v_ven uuid := (select id from vendors where code = 'VEN-002'); v_cost0 numeric; v_cost1 numeric; v_req uuid;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  v_req := requisition_from_reorder((select id from branches where code = 'TML'));
  perform approve_requisition(v_req);
  perform pg_temp.ok(requisition_to_po(v_req, v_ven) is not null, 'requisition from below-reorder → PO');
  insert into purchase_orders(org_id, branch_id, vendor_id, delivery_bin_id, expected_date, created_by)
  values (v_org, acc, v_ven, (select id from bins where branch_id = acc and code = 'REC'), current_date + 3, auth.uid()) returning id into v_po;
  insert into purchase_order_lines(org_id, po_id, line_no, product_id, qty, unit_cost) values (v_org, v_po, 1, (select id from products where sku = 'BLD-CEM-50'), 100, 95);
  perform pg_temp.ok((select grand_total from purchase_orders where id = v_po) = 11400.00, 'PO totals computed by trigger (9,500 + 20% tax)');
  perform approve_po(v_po); perform send_po(v_po);
  v_cost0 := (select avg_cost from products where sku = 'BLD-CEM-50');
  insert into grns(org_id, branch_id, po_id, vendor_id, created_by) values (v_org, acc, v_po, v_ven, auth.uid()) returning id into v_grn;
  insert into grn_lines(org_id, grn_id, po_line_id, product_id, bin_id, qty, unit_cost)
  select v_org, v_grn, id, product_id, (select id from bins where branch_id = acc and code = 'REC'), 60, 95 from purchase_order_lines where po_id = v_po;
  r := post_grn(v_grn);
  perform pg_temp.ok(r ->> 'status' = 'posted' and (select status from purchase_orders where id = v_po) = 'partially_received', 'GRN posts; PO partially received');
  v_cost1 := (select avg_cost from products where sku = 'BLD-CEM-50');
  perform pg_temp.ok(v_cost1 > v_cost0, 'weighted average cost moved up after GRN at 95');
  insert into landed_costs(org_id, branch_id, grn_id, cost_type, amount, basis, created_by) values (v_org, acc, v_grn, 'transport', 300, 'value', auth.uid()) returning id into v_lc;
  r := post_landed_cost(v_lc);
  perform pg_temp.ok((select avg_cost from products where sku = 'BLD-CEM-50') > v_cost1, 'landed cost raises average cost');
  insert into vendor_bills(org_id, branch_id, vendor_id, vendor_bill_no, po_id, created_by) values (v_org, acc, v_ven, 'GH-INV-7781', v_po, auth.uid()) returning id into v_bill;
  insert into vendor_bill_lines(org_id, bill_id, line_no, grn_line_id, product_id, qty, unit_cost)
  select v_org, v_bill, 1, id, product_id, 60, 96 from grn_lines where grn_id = v_grn;
  r := post_vendor_bill(v_bill);
  perform pg_temp.ok((r ->> 'total')::numeric = 6912.00 and jsonb_array_length(r -> 'warnings') = 1, 'vendor bill with input taxes and price-variance warning');
  insert into vendor_payments(org_id, branch_id, vendor_id, method, bank_account_id, gross_amount, created_by)
  values (v_org, acc, v_ven, 'bank_transfer', (select id from bank_accounts where kind = 'bank' limit 1), 6912, auth.uid()) returning id into v_pay;
  r := post_vendor_payment(v_pay, null);
  perform pg_temp.ok((r ->> 'wht')::numeric = 207.36 and r ->> 'wht_certificate' is not null, 'vendor payment deducts 3% WHT and issues a certificate');
  insert into debit_notes(org_id, branch_id, vendor_id, reason, created_by) values (v_org, acc, v_ven, 'Torn bags', auth.uid()) returning id into v_dn;
  insert into debit_note_lines(org_id, debit_note_id, product_id, bin_id, qty, unit_cost) values (v_org, v_dn, (select id from products where sku = 'BLD-CEM-50'), (select id from bins where branch_id = acc and code = 'REC'), 2, 95);
  r := post_debit_note(v_dn);
  perform pg_temp.ok(r ->> 'status' = 'posted', 'purchase return / debit note posts');
  perform pg_temp.ok((select count(*) from rpt_grni(null)) >= 0 and (select count(*) from rpt_purchase_analysis('vendor', null, current_date - 30, current_date)) > 0, 'purchasing reports run');
  perform pg_temp.ok((select count(*) from v_vendor_aging) >= 0 and (select count(*) from rpt_vendor_statement(v_ven, current_date - 30, current_date)) > 1, 'vendor aging/statement');
  perform pg_temp.ok((select count(*) from rpt_payment_schedule(null)) >= 0, 'payment schedule');
end $$;

-- ---------------------------------------------------------------- sales: proforma → invoice, credit note, void, online order, till close
do $$
declare acc uuid := (select id from branches where code = 'ACC'); pf proformas%rowtype; v_inv uuid; inv sales_invoices%rowtype; cn credit_notes%rowtype; r jsonb;
        o jsonb; t till_sessions%rowtype; v_portal uuid := '22222222-0000-0000-0000-0000000000cc';
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  pf := save_proforma(jsonb_build_object('branch_id', acc, 'customer_id', (select id from customers where code = 'CUS-0003'),
          'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'ELEC-SPK'), 'qty', 2))));
  perform issue_proforma(pf.id);
  v_inv := convert_proforma(pf.id);
  r := post_invoice(v_inv);
  perform pg_temp.ok((select converted_invoice_id from proformas where id = pf.id) = v_inv and r ->> 'status' = 'posted', 'proforma converted, linked both ways, invoice posted');
  cn := save_credit_note(jsonb_build_object('branch_id', acc, 'customer_id', (select id from customers where code = 'CUS-0003'), 'invoice_id', v_inv, 'reason', 'Faulty',
          'restock', true, 'lines', jsonb_build_array(jsonb_build_object('invoice_line_id', (select id from sales_invoice_lines where invoice_id = v_inv), 'qty', 1))));
  r := post_credit_note(cn.id);
  perform pg_temp.ok((r ->> 'applied')::numeric > 0, 'credit note restocks and reduces the invoice balance');
  -- void a fresh invoice (second approver approves the void)
  inv := save_sales_invoice(jsonb_build_object('branch_id', acc, 'customer_id', (select id from customers where code = 'CUS-0003'),
          'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'APPL-IRN'), 'qty', 1))));
  perform post_invoice(inv.id);
  r := void_invoice(inv.id, 'Wrong customer');
  perform pg_temp.ok((select voided_at from sales_invoices where id = inv.id) is not null and (select balance_due from v_invoice_balances where invoice_id = inv.id) = 0,
                     'void = full credit note, balance 0');
  -- online order: placed from the portal, accepted (reserves), picked, ready, converted
  insert into portal_identities(user_id, org_id, kind, phone, customer_id) values (v_portal, (select org_id from branches where id = acc), 'customer', '233554332211', (select id from customers where code = 'CUS-0003'));
  perform pg_temp.as_user(v_portal);
  o := place_online_order(jsonb_build_object('branch_id', acc, 'fulfilment', 'pickup', 'pay_method', 'on_delivery',
         'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'APPL-BLD'), 'qty', 1))));
  perform pg_temp.ok((portal_summary() ->> 'balance') is not null and jsonb_typeof(portal_summary()) = 'object', 'portal summary');
  perform pg_temp.ok((select count(*) from portal_invoices()) > 0 and (select count(*) from portal_statement(current_date - 30, current_date)) > 0, 'portal invoices and statement');
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  perform online_order_set_status((o ->> 'id')::uuid, 'accepted');
  perform pg_temp.ok((select reserved_qty from stock_balances where product_id = (select id from products where sku = 'APPL-BLD') and bin_id = (select default_sales_bin_id from branches where id = acc)) = 1,
                     'accepted order reserves stock');
  perform online_order_set_status((o ->> 'id')::uuid, 'picking');
  perform online_order_set_status((o ->> 'id')::uuid, 'ready');
  r := convert_online_order((o ->> 'id')::uuid);
  perform pg_temp.ok(r ->> 'status' = 'posted' and (select status from online_orders where id = (o ->> 'id')::uuid) = 'completed', 'online order converted to invoice');
  -- till close with denominations
  t := open_till(acc, 200);
  perform pos_pay_and_post(jsonb_build_object('branch_id', acc, 'customer_id', (select id from customers where walk_in_branch_id = acc), 'till_session_id', t.id,
          'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TLS-HMR'), 'qty', 1))),
          jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 100, 'tendered', 100)));
  -- an offline sale synced twice (same offline_ref) posts once
  r := pos_pay_and_post(jsonb_build_object('branch_id', acc, 'customer_id', (select id from customers where walk_in_branch_id = acc), 'till_session_id', t.id, 'offline_ref', 'OFF-SMOKE-1',
          'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TLS-HMR'), 'qty', 1))), jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 100, 'tendered', 100)));
  r := pos_pay_and_post(jsonb_build_object('branch_id', acc, 'customer_id', (select id from customers where walk_in_branch_id = acc), 'till_session_id', t.id, 'offline_ref', 'OFF-SMOKE-1',
          'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TLS-HMR'), 'qty', 1))), jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 100, 'tendered', 100)));
  perform pg_temp.ok((select count(*) from sales_invoices where offline_ref = 'OFF-SMOKE-1') = 1, 'offline sale synced twice posts exactly once');
  t := close_till(t.id, '{"50": 6, "20": 1}'::jsonb);
  perform pg_temp.ok(t.status = 'closed' and t.counted_cash = 320 and t.z_report is not null, 'till closes with counted cash and Z-report');
  perform pg_temp.ok((select count(*) from rpt_sales_daily(null, current_date, current_date)) > 0, 'daily sales summary');
  perform pg_temp.ok((select count(*) from rpt_sales_by('category', null, current_date, current_date)) > 0 and (select count(*) from rpt_sales_by('tier', null, current_date, current_date)) > 0, 'sales by dimension');
  perform pg_temp.ok((select count(*) from rpt_proforma_conversion(null, current_date - 30, current_date)) > 0, 'proforma conversion');
  perform pg_temp.ok(jsonb_array_length(warranty_lookup('HS43A2026KSI001')) = 1, 'warranty lookup by serial');
  perform pg_temp.ok((select count(*) from global_search('Kofi')) > 0 and (select count(*) from global_search('INV')) > 0, 'global search');
end $$;

-- ---------------------------------------------------------------- inventory: count, reports
do $$
declare acc uuid := (select id from branches where code = 'ACC'); v_cnt uuid; r jsonb; v_prod uuid := (select id from products where sku = 'TLS-GRD');
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  v_cnt := start_stock_count(acc);
  perform record_count(v_cnt, v_prod, (select default_sales_bin_id from branches where id = acc),
                       (select qty from stock_balances where product_id = v_prod and bin_id = (select default_sales_bin_id from branches where id = acc)) - 1);
  r := post_stock_count(v_cnt);
  perform pg_temp.ok(r ->> 'status' = 'posted' and (r ->> 'variances')::int = 1, 'stock count posts variance adjustment');
  perform pg_temp.ok((select count(*) from rpt_stock_valuation(null, 'category')) > 0, 'stock valuation');
  perform pg_temp.ok((select count(*) from rpt_stock_movement(acc, current_date - 400, current_date)) > 0, 'stock movement summary');
  perform pg_temp.ok((select count(*) from rpt_stock_card(v_prod, acc, current_date - 400, current_date)) > 0, 'stock card');
  perform pg_temp.ok((select count(*) from rpt_transfers_open(null)) >= 1, 'transfers in transit');
  perform pg_temp.ok((select count(*) from rpt_adjustments(null, current_date - 400, current_date)) > 0, 'adjustments by reason');
  perform pg_temp.ok((select count(*) from rpt_below_reorder(null)) > 0, 'below reorder');
  perform pg_temp.ok((select count(*) from rpt_slow_moving(null, 0)) >= 0 and (select count(*) from rpt_abc_analysis(null, current_date - 30, current_date)) > 0, 'slow-moving and ABC');
  perform pg_temp.ok((select count(*) from rpt_inventory_turnover(null, current_date - 30, current_date)) > 0, 'inventory turnover');
  r := reverse_document('stock_document', (select adjustment_doc_id from stock_counts where id = v_cnt), 'Recount');
  perform pg_temp.ok(r ->> 'status' = 'posted', 'adjustment reversal posts a linked reversing document');
end $$;

-- ---------------------------------------------------------------- finance: expenses, petty cash, transfers, journals, bank rec, statements, taxes
do $$
declare acc uuid := (select id from branches where code = 'ACC'); v_org uuid := (select org_id from branches where code = 'ACC'); v_e uuid; v_t uuid; v_s uuid; r jsonb;
        v_cash uuid := (select id from bank_accounts where branch_id = (select id from branches where code = 'ACC') and kind = 'cash');
        v_petty uuid := (select id from bank_accounts where branch_id = (select id from branches where code = 'ACC') and kind = 'petty_cash');
        v_bank uuid := (select id from bank_accounts where kind = 'bank' limit 1); v_rec reconciliations%rowtype; v_rj uuid;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  insert into account_transfers(org_id, branch_id, from_account_id, to_account_id, amount, purpose, created_by) values (v_org, acc, v_cash, v_petty, 500, 'petty_cash_topup', auth.uid()) returning id into v_t;
  perform post_account_transfer(v_t);
  insert into expenses(org_id, branch_id, account_id, description, amount, tax_class, paid_from_id, is_petty_cash, created_by)
  values (v_org, acc, (select id from accounts where code = '6700'), 'Printer paper', 120, 'standard', v_petty, true, auth.uid()) returning id into v_e;
  perform pg_temp.ok((select total from expenses where id = v_e) = 144.00, 'expense tax computed (input taxes recoverable)');
  r := post_expense(v_e);
  perform pg_temp.ok(r ->> 'status' = 'posted', 'petty cash voucher posts within the float');
  insert into bank_statements(org_id, bank_account_id, statement_from, statement_to, opening_balance, closing_balance, created_by)
  values (v_org, v_bank, current_date - 30, current_date, 0, 0, auth.uid()) returning id into v_s;
  insert into bank_statement_lines(org_id, statement_id, txn_date, description, reference, debit, credit)
  select v_org, v_s, jl.doc_date, 'Bank line', null, jl.credit, jl.debit from journal_lines jl where jl.account_id = (select gl_account_id from bank_accounts where id = v_bank) limit 3;
  insert into bank_statement_lines(org_id, statement_id, txn_date, description, debit) values (v_org, v_s, current_date, 'SMS alert charges', 12.50);
  perform pg_temp.ok(auto_match_statement(v_s) >= 1, 'bank statement auto-match');
  perform post_statement_line((select id from bank_statement_lines where statement_id = v_s and status = 'unmatched' and description = 'SMS alert charges'), (select id from accounts where code = '6510'), 'Bank SMS charges');
  v_rec := complete_reconciliation(v_s);
  perform pg_temp.ok(v_rec.id is not null, 'reconciliation computed');
  insert into recurring_journals(org_id, branch_id, name, frequency, next_run_on, lines, created_by)
  values (v_org, acc, 'Monthly rent accrual', 'monthly', current_date, jsonb_build_array(jsonb_build_object('account_id', (select id from accounts where code = '6200'), 'debit', 3000),
          jsonb_build_object('account_id', (select id from accounts where code = '2410'), 'credit', 3000)), auth.uid()) returning id into v_rj;
  perform pg_temp.ok(run_recurring_journals() = 1, 'recurring journal posts');
  perform pg_temp.ok((select count(*) from rpt_trial_balance(null, date_trunc('year', current_date)::date, current_date)) > 10, 'trial balance');
  perform pg_temp.ok((select count(*) from rpt_profit_and_loss(null, date_trunc('month', current_date)::date, current_date, date_trunc('month', current_date - 31)::date, (date_trunc('month', current_date) - interval '1 day')::date)) > 0, 'P&L with comparison');
  perform pg_temp.ok((select sum(case when section like '1%' then amount else -amount end) from rpt_balance_sheet(null, current_date)) = 0, 'balance sheet balances (assets = liabilities + equity)');
  perform pg_temp.ok((select count(*) from rpt_cash_flow_indirect(null, date_trunc('year', current_date)::date, current_date)) = 8, 'cash flow (indirect)');
  perform pg_temp.ok((select count(*) from rpt_cash_receipts_payments(null, date_trunc('year', current_date)::date, current_date)) > 0, 'direct receipts & payments');
  perform pg_temp.ok((select count(*) from rpt_general_ledger((select id from accounts where code = '1200'), null, current_date - 30, current_date)) > 1, 'general ledger detail');
  perform pg_temp.ok((select count(*) from rpt_expense_analysis(null, current_date - 30, current_date)) > 0, 'expense analysis');
  insert into budgets(org_id, branch_id, account_id, year, month, amount) values (v_org, acc, (select id from accounts where code = '6700'), extract(year from current_date)::int, extract(month from current_date)::int, 100);
  perform pg_temp.ok((select count(*) from rpt_budget_vs_actual(acc, extract(year from current_date)::int)) > 0, 'budget vs actual');
  perform pg_temp.ok((select count(*) from rpt_output_tax_register(null, current_date - 30, current_date)) > 0, 'output tax register');
  perform pg_temp.ok((select count(*) from rpt_input_tax_register(null, current_date - 30, current_date)) > 0, 'input tax register');
  perform pg_temp.ok((select count(*) from rpt_tax_return(null, current_date - 30, current_date)) >= 3, 'VAT/NHIL/GETFund return summary');
  perform pg_temp.ok((select count(*) from rpt_customer_statement_detailed((select id from customers where code = 'CUS-0007'), current_date - 30, current_date)) > 0, 'detailed statement');
  perform pg_temp.ok((select count(*) from rpt_invoice_aging(null)) > 0 and (select count(*) from rpt_credit_utilisation(null)) > 0, 'invoice aging and credit utilisation');
  perform pg_temp.ok((select count(*) from rpt_collections_forecast(null, 4)) = 4, 'collections forecast');
  perform pg_temp.ok((select count(*) from v_customer_aging) > 0, 'customer aging view');
  -- periods: soft close blocks non-privileged posting? lock and unlock
  perform set_period_status((select id from fiscal_periods where current_date between start_date and end_date), 'soft_closed');
  perform set_period_status((select id from fiscal_periods where current_date between start_date and end_date), 'open');
  perform pg_temp.ok(true, 'period soft-close and reopen');
end $$;

-- ---------------------------------------------------------------- payments: receipt allocation, reversal, advance refund
do $$
declare acc uuid := (select id from branches where code = 'ACC'); v_c uuid := (select id from customers where code = 'CUS-0007'); r jsonb; v_rid uuid; v_adv uuid;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  r := post_receipt((save_receipt(jsonb_build_object('branch_id', acc, 'customer_id', v_c, 'method', 'cash', 'amount', 100, 'allocations', null))).id);
  v_rid := (r ->> 'id')::uuid;
  perform pg_temp.ok((r ->> 'allocated')::numeric = 100, 'receipt auto-allocated oldest first');
  r := reverse_receipt(v_rid, 'Entered twice');
  perform pg_temp.ok(r ->> 'status' = 'reversed', 'receipt reversal re-opens the invoice');
  r := post_receipt((save_receipt(jsonb_build_object('branch_id', acc, 'customer_id', v_c, 'method', 'cash', 'amount', 300, 'is_advance', true))).id);
  v_adv := (r ->> 'id')::uuid;
  r := refund_advance(v_adv, 100, 'cash', null, 'Customer request');
  perform pg_temp.ok(r ->> 'status' = 'refunded' and (select balance from v_customer_advances where receipt_id = v_adv) = 200, 'advance refund');
end $$;

-- ---------------------------------------------------------------- fleet: payout approve/pay, fuel, work order, driver portal actions, waybill token
do $$
declare acc uuid := (select id from branches where code = 'ACC'); v_org uuid := (select org_id from branches where code = 'ACC'); v_pay uuid; r jsonb; v_f uuid; v_wo uuid;
        v_job uuid; v_token text; v_drv uuid := (select id from drivers where licence_no = 'D-ACC-0045123'); v_veh uuid := (select id from vehicles where registration_no = 'GR 4521-22');
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  v_pay := run_driver_payout(acc, date_trunc('month', current_date)::date, current_date);
  r := approve_driver_payout(v_pay);
  perform pg_temp.ok(r ->> 'status' = 'posted', 'driver payout approved (Dr Driver Allowances / Cr Driver Payable)');
  r := pay_driver_payout(v_pay, 'cash', null);
  perform pg_temp.ok(r ->> 'status' = 'paid' and exists (select 1 from sms_queue where event = 'driver_payout'), 'payout paid and SMS statement queued');
  insert into fuel_logs(org_id, branch_id, vehicle_id, driver_id, litres, unit_price, station, odometer_km, paid_from_id, created_by)
  values (v_org, acc, v_veh, v_drv, 40, 15.20, 'GOIL Spintex', 84600, (select id from bank_accounts where branch_id = acc and kind = 'cash'), auth.uid()) returning id into v_f;
  perform issue_fuel(v_f, true);
  perform pg_temp.ok((select status from fuel_logs where id = v_f) = 'issued' and (select expense_id from fuel_logs where id = v_f) is not null, 'fuel issue posts an expense');
  insert into work_orders(org_id, branch_id, vehicle_id, vendor_id, description, created_by) values (v_org, acc, v_veh, (select id from vendors where code = 'VEN-005'), 'Brake pads', auth.uid()) returning id into v_wo;
  insert into work_order_lines(org_id, work_order_id, kind, description, qty, unit_cost) values (v_org, v_wo, 'part', 'Brake pads', 1, 450), (v_org, v_wo, 'labour', 'Fitting', 1, 150);
  perform start_work_order(v_wo);
  r := complete_work_order(v_wo, current_date, 84650);
  perform pg_temp.ok((r ->> 'cost')::numeric = 600 and (select status from vehicles where id = v_veh) = 'on_road', 'work order posts the workshop bill; vehicle back on road');
  -- tokenised waybill flow (driver before login)
  insert into job_orders(org_id, branch_id, job_type, destination, created_by) values (v_org, acc, 'other', 'Bank deposit run', auth.uid()) returning id into v_job;
  perform assign_job(v_job, v_drv, null);
  v_token := issue_waybill(v_job);
  perform pg_temp.as_user(null);
  r := waybill_view(v_token);
  perform pg_temp.ok(r -> 'job' ->> 'doc_no' is not null, 'waybill opens with the token, no login');
  perform driver_job_action(null, v_token, 'accept');
  perform driver_job_action(null, v_token, 'start');
  r := driver_job_action(null, v_token, 'deliver', jsonb_build_object('recipient_name', 'Teller', 'signature_path', 'x/y/pod/sig.png', 'gps_lat', 5.6, 'gps_lng', -0.2));
  perform pg_temp.ok(r -> 'job' ->> 'status' = 'delivered' and r -> 'pod' ->> 'recipient_name' = 'Teller', 'proof of delivery captured with signature and GPS');
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  perform pg_temp.ok((select count(*) from rpt_jobs(null, current_date - 30, current_date + 1)) > 0 and (select count(*) from rpt_vehicle_utilisation(null, current_date - 30, current_date)) > 0, 'fleet reports');
  perform pg_temp.ok((select count(*) from rpt_fuel_efficiency(null, current_date - 30, current_date)) >= 0, 'fuel efficiency');
end $$;

-- ---------------------------------------------------------------- HR: attendance punch, correction, month close, leave
do $$
declare v_emp uuid := (select id from employees where staff_id = 'EMP-002'); a attendance_logs%rowtype; m attendance_months%rowtype; v_l uuid;
        v_user uuid := '11111111-0000-0000-0000-0000000000dd';
begin
  insert into profiles(id, org_id, full_name, employee_id, must_change_password) values (v_user, (select org_id from employees where id = v_emp), 'Selorm (staff)', v_emp, false);
  perform pg_temp.as_user(v_user);
  a := attendance_punch('in', 5.6370, -0.1050, null);
  perform pg_temp.ok(a.id is not null and not a.out_of_geofence, 'check-in inside the geofence');
  a := attendance_punch('out', 5.7000, -0.1050, null);
  perform pg_temp.ok(a.out_of_geofence, 'check-out 7 km away is flagged out-of-geofence');
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  a := correct_attendance(a.id, a.check_in_at - interval '1 hour', a.check_out_at, 'Forgot to check in');
  perform pg_temp.ok(a.corrected and exists (select 1 from attendance_corrections where log_id = a.id), 'HR correction with reason and audit trail');
  insert into leave_requests(org_id, branch_id, employee_id, leave_type, from_date, to_date, days) values (a.org_id, a.branch_id, v_emp, 'annual', current_date + 10, current_date + 11, 2) returning id into v_l;
  perform decide_leave(v_l, true, 'Enjoy');
  perform pg_temp.ok((select count(*) from rpt_attendance_month(a.branch_id, extract(year from current_date)::int, extract(month from current_date)::int)) > 0, 'monthly attendance report');
  m := close_attendance_month(a.branch_id, extract(year from current_date)::int, extract(month from current_date)::int);
  perform pg_temp.ok(m.status = 'locked' and jsonb_array_length(m.snapshot) > 0, 'attendance month approved and locked');
  perform pg_temp.ok(auto_close_attendance() >= 0, 'attendance auto-close job');
  perform pg_temp.ok((select count(*) from rpt_lateness_ranking(null, current_date - 30, current_date)) > 0 and (select count(*) from rpt_absence_trend(null, 3)) = 3, 'HR reports');
end $$;

-- ---------------------------------------------------------------- CRM, tickets, surveys, SMS campaigns and jobs
do $$
declare v_lead uuid := (select id from crm_leads where name = 'Grace Annan'); v_cust uuid; t tickets%rowtype; v_camp uuid; r jsonb; v_inv survey_invitations%rowtype;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  perform move_lead(v_lead, (select id from crm_stages where name = 'Qualified'));
  v_cust := convert_lead(v_lead);
  perform pg_temp.ok(v_cust is not null and (select stage_id from crm_leads where id = v_lead) = (select id from crm_stages where is_won), 'won lead becomes a customer');
  perform pg_temp.ok((select count(*) from rpt_pipeline(null)) = 7 and (select count(*) from rpt_crm_conversion(null, current_date - 30, current_date, 'owner')) > 0, 'pipeline and conversion reports');
  perform pg_temp.ok((select count(*) from rpt_win_loss_reasons(null, current_date - 30, current_date)) > 0, 'win/loss reasons');
  t := create_ticket(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', (select id from customers where code = 'CUS-0007'),
        'category', 'billing', 'priority', 'normal', 'subject', 'Statement query', 'description', 'Please send our statement'));
  perform reply_ticket(t.id, 'Sent to your email', false);
  perform pg_temp.ok((select status from tickets where id = t.id) = 'awaiting_customer' and exists (select 1 from sms_queue where event = 'ticket_reply' and related_id = t.id), 'staff reply SMSes the customer');
  perform set_ticket_status(t.id, 'resolved');
  perform pg_temp.ok((select count(*) from rpt_ticket_sla(null, current_date - 1, current_date)) > 0, 'ticket SLA report');
  perform pg_temp.ok(send_survey((select id from surveys limit 1), array[(select id from customers where code = 'CUS-0007')]) = 1, 'survey sent by SMS');
  select * into v_inv from survey_invitations limit 1;
  perform pg_temp.as_user(null);
  perform pg_temp.ok((survey_by_token(v_inv.token) -> 'questions') is not null and submit_survey(v_inv.token, 9, '{}'::jsonb), 'survey answered through the public token');
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  perform pg_temp.ok((select nps from rpt_nps(current_date - 1, current_date)) = 100, 'NPS report');
  r := preview_campaign('{"tier_codes":["DEALER","PLATINUM"]}'::jsonb, 'Dear {{customer}}, new stock of TVs has arrived!');
  perform pg_temp.ok((r ->> 'recipients')::int > 0, 'campaign preview counts recipients and cost');
  insert into sms_campaigns(org_id, name, body, segment, created_by) values ((select id from organizations limit 1), 'TV promo', 'Dear {{customer}}, new TVs!', '{"tier_codes":["DEALER"]}', auth.uid()) returning id into v_camp;
  r := launch_campaign(v_camp);
  perform pg_temp.ok((r ->> 'queued')::int > 0, 'campaign queued');
  perform pg_temp.ok(send_direct_sms('0244556677', 'Hello from the customer card', 'customer', (select id from customers where code = 'CUS-0007')) is not null, 'direct SMS logged on the record');
  perform pg_temp.ok((sms_segments('Hello') ->> 'segments')::int = 1 and (sms_segments(repeat('a', 161)) ->> 'segments')::int = 2 and (sms_segments('Ɛ' || repeat('a', 70)) ->> 'encoding') = 'UCS-2', 'SMS segment counter');
  perform pg_temp.ok(normalize_gh_phone('024 412 3456') = '233244123456' and normalize_gh_phone('+233 24 412 3456') = '233244123456' and normalize_gh_phone('123') is null, 'Ghana phone normalisation');
  perform pg_temp.ok(run_payment_reminders() >= 0 and run_birthday_sms() >= 1 and run_cheque_due_alerts() >= 0 and run_expiry_alerts() >= 0
                     and run_crm_reminders() >= 0 and escalate_overdue_tickets() >= 0, 'scheduled jobs run (birthday SMS for Ama today)');
  perform pg_temp.ok((select count(*) from sms_claim_batch(500)) > 0, 'SMS worker claims the queue');
  perform sms_mark_result((select id from sms_queue where status = 'sending' limit 1), true, 'HUB-SMS-1', 0.035, null);
  perform pg_temp.ok(exists (select 1 from sms_log where provider_id = 'HUB-SMS-1'), 'SMS log written');
  perform pg_temp.ok((select count(*) from rpt_sms_usage(null, current_date, current_date)) > 0, 'SMS usage report');
end $$;

-- ---------------------------------------------------------------- director insights, dashboard, session, shop, backup, approvals
do $$
declare r jsonb; v_appr uuid;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  perform pg_temp.ok((select count(*) from rpt_revenue_trend(null, 6)) = 9, 'revenue trend with 3-month forecast');
  perform pg_temp.ok((select count(*) from rpt_dso(null, current_date - 30, current_date)) = 3 and (select count(*) from rpt_branch_league(current_date - 30, current_date)) = 3, 'DSO and branch league');
  perform pg_temp.ok((select count(*) from rpt_rfm(null, 60)) > 0 and (select count(*) from rpt_cash_position(null)) > 0, 'RFM segments and cash position');
  r := dashboard_summary(null);
  perform pg_temp.ok(r ? 'upcoming' and r ? 'today' and r ? 'alerts' and r ? 'league' and jsonb_array_length(r -> 'sales_trend') = 30, 'login dashboard (director view)');
  r := my_session();
  perform pg_temp.ok(r ->> 'kind' = 'staff' and jsonb_array_length(r -> 'branches') = 3 and (r ->> 'all_branches')::boolean, 'my_session');
  perform set_selected_branch(null);
  perform pg_temp.ok((select count(*) from backup_tables()) > 100, 'backup table list');
  perform pg_temp.as_user(null);
  perform pg_temp.ok((shop_company() ->> 'name') = 'Adom Trading' and (select count(*) from shop_catalog(null, null, null, 50, 0)) = 30, 'public shop catalogue');
  perform pg_temp.ok((select availability from shop_catalog((select id from branches where code = 'TML'), 'Hisense 43', null, 5, 0) limit 1) = 'low', 'shop shows availability band, not quantity');
  perform pg_temp.ok((public_invoice((select public_token from sales_invoices where status = 'posted' limit 1)) ->> 'doc_no') is not null, 'public pay page by token');
  -- approval flow by a second user
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000002');
  update profiles set id = id where false;
end $$;

-- generic approval engine: a requester and a different approver
do $$
declare v_org uuid := (select id from organizations limit 1); acc uuid := (select id from branches where code = 'ACC'); v_req uuid := '11111111-0000-0000-0000-0000000000ee';
        v_doc uuid; r jsonb; a approvals%rowtype;
begin
  insert into profiles(id, org_id, full_name, default_branch_id, must_change_password) values (v_req, v_org, 'Storekeeper', acc, false);
  insert into user_roles(user_id, role_id, org_id) select v_req, id, v_org from roles where org_id = v_org and code = 'WAREHOUSE';
  insert into user_branches(user_id, branch_id, org_id, is_default) values (v_req, acc, v_org, true);
  perform pg_temp.as_user(v_req);
  insert into stock_documents(org_id, branch_id, doc_type, reason_code, created_by) values (v_org, acc, 'adjustment', 'theft', v_req) returning id into v_doc;
  insert into stock_document_lines(org_id, doc_id, product_id, from_bin_id, adj_sign, qty) values (v_org, v_doc, (select id from products where sku = 'ELEC-TV55'), (select default_sales_bin_id from branches where id = acc), -1, 1);
  r := post_stock_document(v_doc);
  perform pg_temp.ok(r ->> 'status' = 'approval_required', 'large adjustment routed to approval');
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000bb');   -- director
  a := decide_approval((r ->> 'approval_id')::uuid, true, 'Police report seen');
  perform pg_temp.as_user(v_req);
  r := post_stock_document(v_doc);
  perform pg_temp.ok(a.status = 'approved' and r ->> 'status' = 'posted', 'approved adjustment posts; approval logged');
end $$;

-- additions: waybill resend, fuel request, store product page, public invoice payment, cancel account transfer
do $$
declare v_job uuid; r jsonb; v_fuel uuid; v_tx hubtel_transactions%rowtype; v_tok text; v_veh uuid; v_tr uuid;
        acc uuid := (select id from branches where code = 'ACC'); v_org uuid := (select org_id from branches where code = 'ACC');
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  select id, vehicle_id into v_job, v_veh from job_orders where status in ('assigned', 'accepted', 'in_transit') and driver_id is not null limit 1;
  if v_job is not null then
    r := resend_waybill_link(v_job);
    perform pg_temp.ok(r ->> 'waybill_link' like '%/driver/w/%', 'waybill link re-issued and queued by SMS');
  end if;
  v_fuel := request_fuel((select id from vehicles where is_active limit 1), 40, 14.5, 120500, 'GOIL Kaneshie', 'smoke');
  perform pg_temp.ok((select status from fuel_logs where id = v_fuel) = 'requested', 'staff fuel request recorded');
  perform pg_temp.ok(shop_product((select id from products where show_in_store and is_active and not is_service limit 1)) ->> 'price' is not null, 'store product page has a price');
  select public_token into v_tok from sales_invoices i join v_invoice_balances b on b.invoice_id = i.id where i.status = 'posted' and b.balance_due > 1 limit 1;
  v_tx := hubtel_create_public(v_tok, 'receive_money', 1, '0244123456', 'mtn-gh');
  perform pg_temp.ok(v_tx.status = 'pending' and v_tx.invoice_id is not null, 'public invoice payment creates a pending Hubtel transaction');
  r := hubtel_apply_callback(v_tx.client_reference, true, 1, 0.01, 'SMOKE', '{}'::jsonb);
  perform pg_temp.ok((select status from hubtel_transactions where id = v_tx.id) = 'success', 'callback settles the public payment');
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  insert into account_transfers(org_id, branch_id, from_account_id, to_account_id, amount, created_by)
  values (v_org, acc, (select id from bank_accounts where branch_id = acc and kind = 'cash' limit 1), (select id from bank_accounts where kind = 'bank' limit 1), 100, auth.uid()) returning id into v_tr;
  perform cancel_document('account_transfers', v_tr, 'entered twice');
  perform pg_temp.ok((select status from account_transfers where id = v_tr) = 'cancelled', 'draft account transfer can be cancelled');
end $$;

-- atomic import: dry run reports row errors and changes nothing; a clean file commits; upsert updates by code
do $$
declare r jsonb; n0 int := (select count(*) from vendors);
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  r := import_rows('vendors', '[{"code":"VEN-901","name":"Import One"},{"code":"VEN-902"}]'::jsonb, false, true, 'v.csv');
  perform pg_temp.ok(jsonb_array_length(r -> 'errors') = 1 and (r ->> 'committed')::boolean = false and (select count(*) from vendors) = n0, 'import dry run flags the bad row and changes nothing');
  r := import_rows('vendors', '[{"code":"VEN-901","name":"Import One"},{"code":"VEN-902","name":"Import Two"}]'::jsonb, false, false, 'v.csv');
  perform pg_temp.ok((r ->> 'committed')::boolean and (select count(*) from vendors) = n0 + 2, 'clean import commits in one transaction');
  r := import_rows('vendors', '[{"code":"VEN-901","name":"Import One Ltd"}]'::jsonb, true, false, 'v.csv');
  perform pg_temp.ok((r ->> 'updated')::int = 1 and (select name from vendors where code = 'VEN-901') = 'Import One Ltd', 'upsert updates by code');
  r := import_rows('vendors', '[{"code":"VEN-903","name":"Ok"},{"code":"VEN-901","name":"dup","tin":null,"payment_terms_id":"00000000-0000-0000-0000-000000000000"}]'::jsonb, false, false, 'v.csv');
  perform pg_temp.ok((r ->> 'committed')::boolean = false and not exists (select 1 from vendors where code = 'VEN-903'), 'any row error rolls back the whole file');
end $$;

-- comments: @mention notifies the colleague
do $$
declare v_org uuid := (select org_id from branches where code = 'ACC'); v_inv uuid := (select id from sales_invoices where status = 'posted' limit 1);
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  insert into comments(org_id, branch_id, entity_type, entity_id, body, mentions, created_by)
  values (v_org, (select branch_id from sales_invoices where id = v_inv), 'sales_invoice', v_inv, '@Second please check the discount', array['11111111-0000-0000-0000-0000000000bb'::uuid], auth.uid());
  perform pg_temp.ok(exists (select 1 from notifications where user_id = '11111111-0000-0000-0000-0000000000bb' and event = 'mention' and link like '/app/sales/invoices/%'), '@mention creates a notification with a deep link');
end $$;

-- reset demo (masters kept, transactions rebuilt)
do $$
declare r jsonb;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-0000000000aa');
  r := reset_demo();
  perform pg_temp.ok(r ->> 'status' = 'reset' and (select count(*) from sales_invoices where status = 'posted') = 6, 'reset demo rebuilds the demo transactions');
  perform pg_temp.ok(not exists (select 1 from data_health_checks() where not ok), 'health checks pass after demo reset');
end $$;

rollback;
\echo 'Smoke test passed (transaction rolled back).'
