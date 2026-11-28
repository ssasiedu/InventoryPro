-- acceptance_test.sql — database acceptance tests (prompt §20, tests 1–15, 17, 18).
-- Run after migrations + seed.sql:  psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/acceptance_test.sql
-- Everything runs in one transaction that is rolled back, so the database is left unchanged.
\set ON_ERROR_STOP 1
begin;
set constraints all immediate;          -- fire the deferred "journal balanced" check at each statement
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

-- ---------------------------------------------------------------- fixtures: users, a test product, stock
do $$
declare v_org uuid := (select id from organizations order by created_at limit 1); acc uuid; ksi uuid;
begin
  select id into acc from branches where org_id = v_org and code = 'ACC';
  select id into ksi from branches where org_id = v_org and code = 'KSI';
  insert into profiles(id, org_id, full_name, phone, default_branch_id, must_change_password) values
    ('11111111-0000-0000-0000-000000000001', v_org, 'Test Admin', '0244000001', acc, false),
    ('11111111-0000-0000-0000-000000000002', v_org, 'Accra Cashier', '0244000002', acc, false),
    ('11111111-0000-0000-0000-000000000003', v_org, 'Kumasi Cashier', '0244000003', ksi, false),
    ('11111111-0000-0000-0000-000000000004', v_org, 'Kumasi Manager', '0244000004', ksi, false),
    ('11111111-0000-0000-0000-000000000005', v_org, 'Accra Manager', '0244000005', acc, false);
  insert into user_roles(user_id, role_id, org_id)
  select u, (select id from roles where org_id = v_org and code = r), v_org from (values
    ('11111111-0000-0000-0000-000000000001'::uuid, 'SUPER_ADMIN'), ('11111111-0000-0000-0000-000000000002'::uuid, 'CASHIER'),
    ('11111111-0000-0000-0000-000000000003'::uuid, 'CASHIER'), ('11111111-0000-0000-0000-000000000004'::uuid, 'BRANCH_MANAGER'),
    ('11111111-0000-0000-0000-000000000005'::uuid, 'BRANCH_MANAGER')) x(u, r);
  insert into user_branches(user_id, branch_id, org_id, is_default, is_manager) values
    ('11111111-0000-0000-0000-000000000001', acc, v_org, true, false),
    ('11111111-0000-0000-0000-000000000002', acc, v_org, true, false),
    ('11111111-0000-0000-0000-000000000003', ksi, v_org, true, false),
    ('11111111-0000-0000-0000-000000000004', ksi, v_org, true, true),
    ('11111111-0000-0000-0000-000000000005', acc, v_org, true, true);
  update profiles set pin_hash = crypt('4321', gen_salt('bf')) where id = '11111111-0000-0000-0000-000000000005';

  -- test product: cost 80, General price fixed at 100.00 (tax-exclusive)
  insert into products(org_id, sku, name, tax_class, avg_cost, last_cost) values (v_org, 'TEST-100', 'Test item at GHS 100', 'standard', 0, 80);
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  insert into stock_documents(org_id, branch_id, doc_type, reason_code, created_by) values (v_org, acc, 'adjustment', 'opening_stock', auth.uid());
  insert into stock_document_lines(org_id, doc_id, product_id, to_bin_id, qty, unit_cost)
  select v_org, d.id, (select id from products where sku = 'TEST-100'), (select default_sales_bin_id from branches where id = acc), 200, 80
    from stock_documents d where d.notes is null and d.reason_code = 'opening_stock' and d.status = 'draft';
  perform post_stock_document((select id from stock_documents where status = 'draft' and reason_code = 'opening_stock' limit 1));
  perform set_manual_price((select id from products where sku = 'TEST-100'), (select id from price_tiers where org_id = v_org and code = 'GENERAL'), 100, 'test fixture');
  perform set_manual_price((select id from products where sku = 'TEST-100'), (select id from price_tiers where org_id = v_org and code = 'DEALER'), 100, 'test fixture');
end $$;

-- ---------------------------------------------------------------- 1. Standard-rated invoice 1,000 → NHIL 25, GETFund 25, VAT 150, total 1,200; journal balances
do $$
declare inv sales_invoices%rowtype; r jsonb; d numeric; c numeric;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  inv := save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', (select id from customers where code = 'CUS-0003'),
           'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TEST-100'), 'qty', 10))));
  r := post_invoice(inv.id);
  select * into inv from sales_invoices where id = inv.id;
  perform pg_temp.ok(inv.subtotal = 1000 and inv.taxable_total = 1000, 'T1 subtotal and taxable are 1,000.00');
  perform pg_temp.ok((select amount from sales_invoice_taxes where invoice_id = inv.id and code = 'NHIL') = 25.00, 'T1 NHIL 25.00');
  perform pg_temp.ok((select amount from sales_invoice_taxes where invoice_id = inv.id and code = 'GETFUND') = 25.00, 'T1 GETFund 25.00');
  perform pg_temp.ok((select amount from sales_invoice_taxes where invoice_id = inv.id and code = 'VAT') = 150.00, 'T1 VAT 150.00');
  perform pg_temp.ok(inv.grand_total = 1200.00, 'T1 grand total 1,200.00');
  select sum(debit), sum(credit) into d, c from journal_lines where journal_id = inv.journal_id;
  perform pg_temp.ok(d = c and d > 0, 'T1 invoice journal balances (' || d || ' = ' || c || ')');
  perform pg_temp.ok((select (calc_document(inv.org_id, current_date, false, '[{"qty":1,"unit_price":1000,"tax_class":"standard"}]', 0) ->> 'grand_total')::numeric) = 1200,
                     'T1 calc_document 1,000 → 1,200 (unit test)');
end $$;

-- ---------------------------------------------------------------- 2. Tax-inclusive 120.00 → taxable 100, NHIL 2.50, GETFund 2.50, VAT 15.00
do $$
declare v jsonb; t jsonb;
begin
  v := calc_document((select id from organizations order by created_at limit 1), current_date, false,
                     '[{"qty":1,"unit_price":120,"tax_class":"standard","price_includes_tax":true}]', 0);
  perform pg_temp.ok((v ->> 'taxable_total')::numeric = 100.00, 'T2 taxable 100.00');
  select jsonb_object_agg(x ->> 'code', (x ->> 'amount')::numeric) into t from jsonb_array_elements(v -> 'taxes') x;
  perform pg_temp.ok((t ->> 'NHIL')::numeric = 2.50 and (t ->> 'GETFUND')::numeric = 2.50 and (t ->> 'VAT')::numeric = 15.00, 'T2 NHIL 2.50, GETFund 2.50, VAT 15.00');
  perform pg_temp.ok((v ->> 'grand_total')::numeric = 120.00, 'T2 total stays 120.00');
end $$;

-- ---------------------------------------------------------------- 3. Tax-exempt customer: no tax lines, certificate recorded
do $$
declare inv sales_invoices%rowtype;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  inv := save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', (select id from customers where code = 'CUS-0010'),
           'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TEST-100'), 'qty', 2))));
  perform post_invoice(inv.id);
  select * into inv from sales_invoices where id = inv.id;
  perform pg_temp.ok(inv.tax_total = 0 and inv.grand_total = 200 and not exists (select 1 from sales_invoice_taxes where invoice_id = inv.id and amount <> 0),
                     'T3 exempt invoice has no tax');
  perform pg_temp.ok(inv.is_tax_exempt and inv.exemption_cert_no = 'GRA/EX/2026/00417', 'T3 exemption certificate number stored for printing');
end $$;

-- ---------------------------------------------------------------- 4. Cashier discount rule (database-enforced)
do $$
declare inv sales_invoices%rowtype; r jsonb; v_walkin uuid := (select id from customers where walk_in_branch_id = (select id from branches where code = 'ACC'));
        v_failed boolean := false;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000002');   -- Accra cashier
  inv := save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', v_walkin, 'invoice_discount', 30,
           'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TEST-100'), 'qty', 10))));
  r := post_invoice(inv.id, 1164);
  select * into inv from sales_invoices where id = inv.id;
  perform pg_temp.ok(r ->> 'status' = 'posted' and inv.taxable_total = 970 and inv.tax_total = 194 and inv.grand_total = 1164,
                     'T4 3% (30.00) on 1,000 → taxable 970, tax 194, total 1,164');
  -- 3.5% straight through the API: not posted
  inv := save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', v_walkin, 'invoice_discount', 35,
           'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TEST-100'), 'qty', 10))));
  r := post_invoice(inv.id, (select grand_total from sales_invoices where id = inv.id));
  perform pg_temp.ok(r ->> 'status' = 'approval_required' and (select status from sales_invoices where id = inv.id) = 'draft',
                     'T4 3.5% rejected by the database (left unposted, approval requested)');
  -- manager PIN override then posts
  perform override_discount_with_pin(inv.id, '11111111-0000-0000-0000-000000000005', '4321');
  r := post_invoice(inv.id, (select grand_total from sales_invoices where id = inv.id));
  perform pg_temp.ok(r ->> 'status' = 'posted' and exists (select 1 from rpt_discounts(null, current_date, current_date) d where d.invoice_id = inv.id and d.override_method = 'pin'),
                     'T4 manager PIN override posts and appears in the discount audit');
  -- Dealer-tier customer: cashier discount control disabled
  begin
    perform save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', (select id from customers where code = 'CUS-0003'),
             'invoice_discount', 10, 'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TEST-100'), 'qty', 1))));
  exception when others then v_failed := sqlerrm like 'Discounts are not available%';
  end;
  perform pg_temp.ok(v_failed, 'T4 cashier discount for a Dealer-tier customer is rejected');
end $$;

-- ---------------------------------------------------------------- 5. Credit limit 5,000, balance 4,500, new 1,000 → blocked / approval
do $$
declare v_c uuid; inv sales_invoices%rowtype; r jsonb; v_msg text;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  insert into customers(org_id, code, customer_type, trading_name, price_tier_id, credit_limit, payment_terms_id, credit_mode, phone)
  values ((select id from organizations order by created_at limit 1), 'TEST-CR', 'business', 'Credit Test Ltd', (select id from price_tiers where code = 'GENERAL'),
          5000, (select id from payment_terms where code = 'NET30'), 'block', '0244999000') returning id into v_c;
  perform post_customer_opening_balance(v_c, (select id from branches where code = 'ACC'), 4500, current_date, 'TEST');
  perform pg_temp.ok(((check_credit(v_c, 0)) ->> 'balance')::numeric = 4500, 'T5 balance is 4,500');
  inv := save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', v_c,
           'lines', jsonb_build_array(jsonb_build_object('description', 'Credit test service', 'qty', 1, 'unit_price', 1000, 'tax_class', 'exempt'))));
  begin
    perform pg_temp.as_user('11111111-0000-0000-0000-000000000005');   -- manager without credit-override rights in block mode
    r := post_invoice(inv.id);
  exception when others then v_msg := sqlerrm;
  end;
  perform pg_temp.ok(v_msg like 'Credit limit exceeded%' and (select status from sales_invoices where id = inv.id) = 'draft', 'T5 block mode: credit invoice blocked');
  update customers set credit_mode = 'warn' where id = v_c;
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000002');   -- cashier (no credit override)
  r := post_invoice(inv.id);
  perform pg_temp.ok(r ->> 'status' = 'approval_required' and r ->> 'rule' = 'CREDIT_OVERRIDE', 'T5 warn mode: routed to approval');
end $$;

-- ---------------------------------------------------------------- 6. Pricing: Dealer markup 15% → 115; Platinum margin 20% → 125; rounding
do $$
begin
  perform pg_temp.ok(compute_tier_price(100, 'markup', 15, 'none') = 115.00, 'T6 markup 15% on 100 → 115.00');
  perform pg_temp.ok(compute_tier_price(100, 'margin', 20, 'none') = 125.00, 'T6 margin 20% on 100 → 125.00');
  perform pg_temp.ok(compute_tier_price(100, 'addon', 7.5, 'none') = 107.50, 'T6 add-on 7.50 → 107.50');
  perform pg_temp.ok(apply_rounding(115.23, 'nearest_0_50') = 115.00 and apply_rounding(115.26, 'nearest_0_50') = 115.50
                     and apply_rounding(115.01, 'up_1_00') = 116.00 and apply_rounding(115.04, 'nearest_0_10') = 115.00, 'T6 rounding rules');
  perform pg_temp.ok((select price from product_prices pp join products p on p.id = pp.product_id join price_tiers t on t.id = pp.price_tier_id
                      where p.sku = 'APPL-AC-1.5' and t.code = 'PLATINUM') = round(4650 / 0.8, 2), 'T6 seeded Platinum price computed from cost by margin');
end $$;

-- ---------------------------------------------------------------- 7. Inter-branch transfer of 10 units Accra → Kumasi
do $$
declare v_doc uuid; acc uuid := (select id from branches where code = 'ACC'); ksi uuid := (select id from branches where code = 'KSI');
        v_prod uuid := (select id from products where sku = 'TEST-100'); a0 numeric; a1 numeric; k0 numeric; k1 numeric; t1 numeric; r jsonb;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  a0 := available_qty(v_prod, acc); k0 := coalesce((select sum(qty) from stock_balances where product_id = v_prod and branch_id = ksi), 0);
  insert into stock_documents(org_id, branch_id, doc_type, dest_branch_id, created_by) values ((select org_id from branches where id = acc), acc, 'branch_transfer', ksi, auth.uid()) returning id into v_doc;
  insert into stock_document_lines(org_id, doc_id, product_id, from_bin_id, qty) values ((select org_id from branches where id = acc), v_doc, v_prod, (select default_sales_bin_id from branches where id = acc), 10);
  perform validate_stock_document(v_doc);
  r := dispatch_transfer(v_doc);
  a1 := available_qty(v_prod, acc);
  t1 := (select qty from stock_balances where product_id = v_prod and bin_id = (select in_transit_bin_id from branches where id = acc));
  k1 := coalesce((select sum(qty) from stock_balances where product_id = v_prod and branch_id = ksi), 0);
  perform pg_temp.ok(a0 - a1 = 10, 'T7 Accra drops by 10 on dispatch');
  perform pg_temp.ok(t1 = 10, 'T7 In-Transit holds 10');
  perform pg_temp.ok(k1 = k0, 'T7 Kumasi unchanged before acceptance');
  perform pg_temp.ok(exists (select 1 from sms_queue where event = 'transfer_dispatched' and related_id = v_doc and to_phone = '233244000004'),
                     'T7 SMS to the Kumasi manager is logged');
  -- the Kumasi manager accepts
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000004');
  r := accept_transfer(v_doc, jsonb_build_array(jsonb_build_object('line_id', (select id from stock_document_lines where doc_id = v_doc), 'received_qty', 10,
                       'dest_bin_id', (select default_sales_bin_id from branches where id = ksi))));
  perform pg_temp.ok(coalesce((select sum(qty) from stock_balances where product_id = v_prod and branch_id = ksi), 0) = k0 + 10, 'T7 Kumasi +10 after acceptance');
  perform pg_temp.ok((select count(*) from stock_ledger where doc_id = v_doc and doc_no is not null and doc_type = 'stock_document') = 4,
                     'T7 product journal shows 4 movement lines linked to the transfer');
  perform pg_temp.ok((select transfer_stage from stock_documents where id = v_doc) = 'received', 'T7 transfer marked received');
end $$;

-- ---------------------------------------------------------------- 8. Pending cheque: no AR effect until cleared; bounce changes nothing in AR
do $$
declare v_c uuid := (select id from customers where code = 'CUS-0004'); inv sales_invoices%rowtype; ch cheques%rowtype; ch2 cheques%rowtype;
        b0 numeric; b1 numeric; s0 integer; s1 integer; r jsonb; v_bank uuid := (select id from bank_accounts where kind = 'bank' limit 1); bc integer;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  inv := save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', v_c,
           'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TEST-100'), 'qty', 5))));
  perform post_invoice(inv.id);
  b0 := (select balance_due from v_invoice_balances where invoice_id = inv.id);
  s0 := (select count(*) from rpt_customer_statement(v_c, current_date - 30, current_date + 30));
  ch := record_cheque(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', v_c, 'cheque_no', 'T-1001', 'drawer_bank', 'GCB',
          'cheque_date', current_date + 3, 'amount', 500, 'receiving_account_id', v_bank,
          'allocations', jsonb_build_array(jsonb_build_object('invoice_id', inv.id, 'amount', 500))));
  perform pg_temp.ok((select balance_due from v_invoice_balances where invoice_id = inv.id) = b0, 'T8 pending cheque leaves invoice balance unchanged');
  perform pg_temp.ok((select count(*) from rpt_customer_statement(v_c, current_date - 30, current_date + 30)) = s0, 'T8 pending cheque not on the statement');
  perform pg_temp.ok(exists (select 1 from v_upcoming_payments where kind = 'cheque' and id = ch.id and bucket = 'next_7'), 'T8 cheque appears on the dashboard (next 7 days)');
  perform pg_temp.ok((dashboard_summary(null) -> 'upcoming' -> 'cheques' -> 'next_7' ->> 'count')::int >= 1, 'T8 dashboard summary counts it');
  r := clear_cheque(ch.id, current_date + 3, 'BANKREF-77');
  perform pg_temp.ok((select balance_due from v_invoice_balances where invoice_id = inv.id) = b0 - 500, 'T8 clearing reduces the invoice balance by 500');
  perform pg_temp.ok((select count(*) from rpt_customer_statement(v_c, current_date - 30, current_date + 30)) = s0 + 1, 'T8 clearing adds the statement line');
  -- a different cheque bounces
  bc := (select bounced_cheque_count from customers where id = v_c);
  b1 := (select balance_due from v_invoice_balances where invoice_id = inv.id);
  ch2 := record_cheque(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', v_c, 'cheque_no', 'T-1002', 'drawer_bank', 'GCB',
          'cheque_date', current_date, 'amount', 100, 'receiving_account_id', v_bank));
  r := bounce_cheque(ch2.id, 'Insufficient funds', 0, false);
  perform pg_temp.ok((select balance_due from v_invoice_balances where invoice_id = inv.id) = b1
                     and (select count(*) from rpt_customer_statement(v_c, current_date - 30, current_date + 30)) = s0 + 1, 'T8 bounced cheque changes nothing in AR');
  perform pg_temp.ok((select bounced_cheque_count from customers where id = v_c) = bc + 1, 'T8 customer flagged (bounced count +1)');
end $$;

-- ---------------------------------------------------------------- 9. Advance of 2,000 applied to two invoices; statement and advances account reconcile
do $$
declare v_c uuid := (select id from customers where code = 'CUS-0002'); i1 sales_invoices%rowtype; i2 sales_invoices%rowtype; r jsonb; v_gl numeric;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  update customers set credit_limit = 10000, payment_terms_id = (select id from payment_terms where code = 'NET30') where id = v_c;
  r := post_receipt((save_receipt(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', v_c, 'method', 'cash', 'amount', 2000, 'is_advance', true))).id);
  i1 := save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', v_c,
           'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TEST-100'), 'qty', 10))));   -- 1,200
  perform post_invoice(i1.id);
  i2 := save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', v_c,
           'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TEST-100'), 'qty', 10))));   -- 1,200
  perform post_invoice(i2.id);
  perform apply_advance(v_c, i1.id, 1200);
  perform apply_advance(v_c, i2.id, 800);
  perform pg_temp.ok((select balance_due from v_invoice_balances where invoice_id = i1.id) = 0 and (select balance_due from v_invoice_balances where invoice_id = i2.id) = 400,
                     'T9 advance settles invoice 1 and 800 of invoice 2');
  perform pg_temp.ok(coalesce((select sum(balance) from v_customer_advances where customer_id = v_c), 0) = 0, 'T9 advance fully used');
  select coalesce(sum(jl.credit - jl.debit), 0) into v_gl from journal_lines jl where jl.customer_id = v_c and jl.account_id = (select account_id from posting_rules where role = 'CUSTOMER_ADVANCES');
  perform pg_temp.ok(v_gl = 0, 'T9 Customer Advances account for the customer nets to 0');
  perform pg_temp.ok((select balance from rpt_customer_statement(v_c, current_date - 1, current_date) order by line_date desc, balance limit 1) is not null
                     and customer_ar_balance(v_c) = (select balance from v_customer_balances where customer_id = v_c), 'T9 statement (GL) = document balance');
end $$;

-- ---------------------------------------------------------------- 10. RLS: Kumasi cashier cannot read/write Accra invoices; portal customer sees only own
do $$
declare v_org uuid := (select id from organizations order by created_at limit 1); v_c uuid := (select id from customers where code = 'CUS-0001');
begin
  insert into portal_identities(user_id, org_id, kind, phone, customer_id) values ('22222222-0000-0000-0000-000000000001', v_org, 'customer', '233244123456', v_c);
end $$;
set local role authenticated;
select pg_temp.as_user('11111111-0000-0000-0000-000000000003');   -- Kumasi cashier
do $$
declare n integer; v_err text;
begin
  select count(*) into n from sales_invoices where branch_id = (select id from branches where code = 'ACC');
  perform pg_temp.ok(n = 0, 'T10 Kumasi cashier reads 0 Accra invoices through the API');
  select count(*) into n from receipts where branch_id = (select id from branches where code = 'ACC');
  perform pg_temp.ok(n = 0, 'T10 Kumasi cashier reads 0 Accra receipts');
  select count(*) into n from journal_lines;
  perform pg_temp.ok(n = 0, 'T10 cashier without finance rights reads no journal lines');
  begin
    insert into sales_invoices(org_id, branch_id, customer_id) values ((select org_id from branches limit 1), (select id from branches where code = 'ACC'), (select id from customers limit 1));
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err is not null, 'T10 direct insert into sales_invoices is denied');
  v_err := null;
  begin
    perform save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', (select id from customers where code = 'CUS-0001'), 'lines', '[]'::jsonb));
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err like 'Branch access denied%', 'T10 creating an Accra invoice through the RPC is denied');
  v_err := null;
  begin
    update stock_balances set qty = qty + 1000;
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err is not null, 'T10 stock balances cannot be written directly');
  v_err := null;
  begin
    perform gl_post(null, null, current_date, 'x', null, null, null, '[]');
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err like 'permission denied%', 'T10 internal gl_post() is not executable by API users');
end $$;
select pg_temp.as_user('22222222-0000-0000-0000-000000000001');   -- portal customer Ama Mensah
do $$
declare n integer; m integer;
begin
  select count(*), count(*) filter (where customer_id = (select auth_customer_id())) into n, m from sales_invoices;
  perform pg_temp.ok(n > 0 and n = m, 'T10 portal customer sees only her own invoices (' || n || ')');
  select count(*) into n from customers;
  perform pg_temp.ok(n = 1, 'T10 portal customer sees only her own customer record');
  select count(*) into n from stock_balances;
  perform pg_temp.ok(n = 0, 'T10 portal customer cannot read stock balances');
end $$;
reset role;

-- ---------------------------------------------------------------- 11. Repeated Hubtel callback posts exactly one receipt
do $$
declare inv sales_invoices%rowtype; t hubtel_transactions%rowtype; r1 jsonb; r2 jsonb;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  inv := save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', (select id from customers where code = 'CUS-0003'),
           'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where sku = 'TEST-100'), 'qty', 1))));
  perform post_invoice(inv.id);
  t := hubtel_create_transaction('receive_money', inv.id, null, 120, '0244123456', 'mtn-gh');
  perform pg_temp.as_user(null);                                   -- callbacks arrive without a user session
  r1 := hubtel_apply_callback(t.client_reference, true, 120, 1.20, 'HUB-123', '{"ResponseCode":"0000"}');
  r2 := hubtel_apply_callback(t.client_reference, true, 120, 1.20, 'HUB-123', '{"ResponseCode":"0000"}');
  perform pg_temp.ok(r1 ->> 'status' = 'posted' and r2 ->> 'status' = 'duplicate', 'T11 second callback is recognised as a duplicate');
  perform pg_temp.ok((select count(*) from receipts where hubtel_transaction_id = t.id) = 1, 'T11 exactly one receipt posted');
  perform pg_temp.ok((select balance_due from v_invoice_balances where invoice_id = inv.id) = 0, 'T11 invoice settled by the callback');
end $$;

-- ---------------------------------------------------------------- 12. Drafts do not touch stock/GL; posting does; posted documents are immutable
do $$
declare v_prod uuid := (select id from products where sku = 'TEST-100'); q0 numeric; g0 bigint; inv sales_invoices%rowtype; v_doc uuid; v_j uuid; v_err text; r jsonb;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  q0 := (select sum(qty) from stock_balances where product_id = v_prod); g0 := (select count(*) from journal_lines);
  inv := save_sales_invoice(jsonb_build_object('branch_id', (select id from branches where code = 'ACC'), 'customer_id', (select id from customers where code = 'CUS-0003'),
           'lines', jsonb_build_array(jsonb_build_object('product_id', v_prod, 'qty', 3))));
  insert into stock_documents(org_id, branch_id, doc_type, reason_code, created_by) values (inv.org_id, inv.branch_id, 'adjustment', 'damaged', auth.uid()) returning id into v_doc;
  insert into stock_document_lines(org_id, doc_id, product_id, from_bin_id, adj_sign, qty) values (inv.org_id, v_doc, v_prod, (select default_sales_bin_id from branches where id = inv.branch_id), -1, 2);
  insert into journals(org_id, branch_id, doc_date, memo) values (inv.org_id, inv.branch_id, current_date, 'Test manual journal') returning id into v_j;
  insert into journal_lines(org_id, journal_id, account_id, branch_id, debit) values (inv.org_id, v_j, (select account_id from posting_rules where role = 'BANK_CHARGES'), inv.branch_id, 50);
  insert into journal_lines(org_id, journal_id, account_id, branch_id, credit) values (inv.org_id, v_j, (select account_id from posting_rules where role = 'CASH'), inv.branch_id, 50);
  perform pg_temp.ok((select sum(qty) from stock_balances where product_id = v_prod) = q0, 'T12 drafts do not change stock');
  perform pg_temp.ok((select count(*) from journal_lines jl join journals j on j.id = jl.journal_id where j.status = 'posted') = (select count(*) from journal_lines jl join journals j on j.id = jl.journal_id where j.status = 'posted' and jl.journal_id <> v_j),
                     'T12 draft journal is not posted');
  perform post_invoice(inv.id);
  perform post_stock_document(v_doc);
  perform validate_journal(v_j);
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000005');   -- a different user posts (segregation)
  update user_roles set role_id = (select id from roles where code = 'ACCOUNTANT') where user_id = '11111111-0000-0000-0000-000000000005';
  r := post_journal(v_j);
  perform pg_temp.ok((select sum(qty) from stock_balances where product_id = v_prod) = q0 - 5, 'T12 posting the invoice (3) and adjustment (2) moves stock');
  perform pg_temp.ok((select status from journals where id = v_j) = 'posted', 'T12 manual journal posted');
  begin update sales_invoices set grand_total = 1 where id = inv.id; exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err like 'Posted document%immutable%', 'T12 posted invoice cannot be edited');
  v_err := null;
  begin update stock_document_lines set qty = 99 where doc_id = v_doc; exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err is not null, 'T12 posted adjustment lines cannot be edited');
  v_err := null;
  begin delete from stock_ledger where doc_id = v_doc; exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err like '%append-only%', 'T12 stock ledger rows cannot be deleted');
  v_err := null;
  begin
    insert into journals(org_id, branch_id, doc_date, status) values (inv.org_id, inv.branch_id, current_date, 'posted') returning id into v_j;
    insert into journal_lines(org_id, journal_id, account_id, branch_id, debit) values (inv.org_id, v_j, (select account_id from posting_rules where role = 'CASH'), inv.branch_id, 10);
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err like '%not balanced%', 'T12 an unbalanced posted journal is rejected');
  update user_roles set role_id = (select id from roles where code = 'BRANCH_MANAGER') where user_id = '11111111-0000-0000-0000-000000000005';
end $$;

-- ---------------------------------------------------------------- 13. Driver with 3 verified jobs at 50.00 → payout 150.00; unverified excluded
do $$
declare v_org uuid := (select id from organizations order by created_at limit 1); acc uuid := (select id from branches where code = 'ACC');
        v_drv uuid; v_job uuid; i integer; v_pay uuid; v_net numeric;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  insert into drivers(org_id, branch_id, full_name, phone, licence_no, licence_expiry, assigned_vehicle_id)
  values (v_org, acc, 'Test Driver', '0244777000', 'D-TEST-1', current_date + 365, (select id from vehicles where registration_no = 'GR 4521-22')) returning id into v_drv;
  for i in 1..4 loop
    insert into job_orders(org_id, branch_id, job_type, distance_km, destination, created_by) values (v_org, acc, 'delivery', 5, 'Test drop ' || i, auth.uid()) returning id into v_job;
    perform assign_job(v_job, v_drv, null);
    update job_orders set status = 'delivered', started_at = now(), delivered_at = now() where id = v_job;
    if i <= 3 then perform verify_job(v_job); end if;
  end loop;
  v_pay := run_driver_payout(acc, date_trunc('month', current_date)::date, current_date);
  select net into v_net from driver_payout_lines where payout_id = v_pay and driver_id = v_drv;
  perform pg_temp.ok(v_net = 150.00, 'T13 three verified jobs at 50.00 → 150.00 (fourth, unverified, excluded)');
  perform pg_temp.ok((select jobs_count from driver_payout_lines where payout_id = v_pay and driver_id = v_drv) = 3, 'T13 payout lists 3 jobs');
end $$;

-- ---------------------------------------------------------------- 14. Blocking vehicle issue → Off Road, visible on the fleet dashboard
do $$
declare v_veh uuid := (select id from vehicles where registration_no = 'AS 1187-23');
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  perform report_vehicle_issue(v_veh, 'Brake failure', 'brakes', 'blocking');
  perform pg_temp.ok((select status from vehicles where id = v_veh) = 'off_road' and (select current_issue_id from vehicles where id = v_veh) is not null,
                     'T14 Blocking issue sets the vehicle Off Road with its current issue');
  perform pg_temp.ok(exists (select 1 from rpt_maintenance_cost(null, current_date - 30, current_date) m where m.vehicle_id = v_veh and m.status = 'off_road' and m.current_issue = 'Brake failure'),
                     'T14 shows on the fleet dashboard data');
  perform pg_temp.ok((dashboard_summary(null) -> 'alerts' ->> 'vehicles_off_road')::int >= 1, 'T14 counted in dashboard alerts');
end $$;

-- ---------------------------------------------------------------- 15. Portal OTP: works, expires after 5 minutes, locks after 5 failures
do $$
declare r jsonb; v_code text; i integer;
begin
  perform pg_temp.as_user(null);
  insert into settings(org_id, key, value) values ((select id from organizations order by created_at limit 1), 'otp_debug_echo', '"true"')
    on conflict (org_id, key) where branch_id is null do update set value = excluded.value;
  r := otp_create('0244123456', 'portal_login', '10.0.0.1');
  v_code := r ->> 'code';
  perform pg_temp.ok((r ->> 'ok')::boolean and (r ->> 'expires_in')::int = 300 and length(v_code) = 6, 'T15 6-digit OTP issued with a 5-minute expiry');
  perform pg_temp.ok(exists (select 1 from sms_queue where event = 'otp' and to_phone = '233244123456'), 'T15 OTP SMS queued');
  perform pg_temp.ok(((otp_create('0244123456', 'portal_login', '10.0.0.1')) ->> 'ok')::boolean = false, 'T15 resend cooldown enforced');
  r := otp_check('0244123456', 'portal_login', v_code);
  perform pg_temp.ok((r ->> 'ok')::boolean, 'T15 correct code accepted');
  -- expiry
  update otp_requests set created_at = created_at - interval '2 minutes';
  r := otp_create('0244123456', 'portal_login', '10.0.0.2');
  update otp_requests set expires_at = now() - interval '1 second' where consumed_at is null and not locked;
  r := otp_check('0244123456', 'portal_login', r ->> 'code');
  perform pg_temp.ok(not (r ->> 'ok')::boolean and (r ->> 'expired')::boolean, 'T15 code rejected after expiry');
  -- lockout
  update otp_requests set created_at = created_at - interval '2 minutes';
  r := otp_create('0244123456', 'portal_login', '10.0.0.3');
  v_code := r ->> 'code';
  for i in 1..5 loop r := otp_check('0244123456', 'portal_login', case when v_code = '000000' then '111111' else '000000' end); end loop;
  perform pg_temp.ok((r ->> 'locked')::boolean, 'T15 locked after 5 wrong attempts');
  r := otp_check('0244123456', 'portal_login', v_code);
  perform pg_temp.ok(not (r ->> 'ok')::boolean, 'T15 even the right code is refused once locked');
end $$;

-- ---------------------------------------------------------------- 17. Daily cash report method totals = posted receipts
do $$
declare acc uuid := (select id from branches where code = 'ACC'); a numeric; b numeric;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  select sum(total) into a from rpt_daily_cash(acc, current_date, current_date);
  select sum(amount) into b from receipts where branch_id = acc and doc_date = current_date and status = 'posted' and receipt_type in ('payment', 'advance') and reversed_by_id is null;
  perform pg_temp.ok(a = b, 'T17 daily cash total ' || a || ' = posted receipts ' || b);
  select sum(cash + momo + card + bank_transfer + cleared_cheques + advances) into a from rpt_daily_cash(acc, current_date, current_date);
  perform pg_temp.ok(a = b, 'T17 method columns add up to the receipts');
end $$;

-- ---------------------------------------------------------------- 18. Reconciliations: stock ledger = balances = GL inventory; AR sub-ledger = AR control
do $$
declare r record; n integer := 0;
begin
  perform pg_temp.as_user('11111111-0000-0000-0000-000000000001');
  for r in select * from data_health_checks() loop
    if not r.ok then raise exception 'FAIL: T18 % (difference %, %)', r.check_name, r.difference, r.details; end if;
    n := n + 1;
  end loop;
  perform pg_temp.ok(n >= 8, 'T18 all ' || n || ' data-health checks pass after the whole test run');
end $$;

rollback;
\echo 'All acceptance tests passed (transaction rolled back).'
