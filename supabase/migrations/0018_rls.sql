-- 0018_rls.sql
-- Row-level security on every table, generated from one permission map, plus hand-written portal policies,
-- column-level protection of secrets, and EXECUTE grants (internal posting helpers are not callable from the API).
set search_path to public, extensions;

-- ---------------------------------------------------------------- guards added now that all objects exist
create or replace function get_setting(p_org uuid, p_key text, p_branch uuid default null) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select case when current_user in ('authenticated', 'anon') and p_org is distinct from auth_org_id() then null else coalesce(
    (select value from settings where org_id = p_org and branch_id = p_branch and key = p_key and p_branch is not null),
    (select value from settings where org_id = p_org and branch_id is null and key = p_key)) end;
$$;


-- ---------------------------------------------------------------- policy map
create temporary table rls_map (
  tbl text primary key,
  read_perm text,        -- permission needed to read (null = any active staff member of the org)
  write_perm text,       -- permission needed to insert/update/delete directly (null = writes only through RPCs)
  branch_col text,       -- branch scoping column (null = company-wide)
  draft_only boolean not null default false,  -- direct writes only while status = 'draft'
  parent text,           -- for line tables: "parent_table:fk_column" (row visible when the parent is)
  allow_delete boolean not null default true
);

insert into rls_map(tbl, read_perm, write_perm, branch_col, draft_only, parent, allow_delete) values
  -- core
  ('warehouses', null, 'inventory.edit', 'branch_id', false, null, false),
  ('bins', null, 'inventory.edit', 'branch_id', false, null, false),
  ('roles', null, 'roles.manage', null, false, null, true),
  ('role_permissions', null, 'roles.manage', null, false, null, true),
  ('user_roles', null, 'users.manage', null, false, null, true),
  ('user_branches', null, 'users.manage', null, false, null, true),
  ('settings', null, null, null, false, null, false),
  ('number_sequences', 'settings.view', 'settings.edit', null, false, null, false),
  ('approval_rules', null, 'settings.edit', null, false, null, false),
  ('approval_log', 'approvals.view', null, null, false, null, false),
  ('audit_log', 'audit.view', null, null, false, null, false),
  ('attachments', null, null, 'branch_id', false, null, true),
  ('comments', null, null, 'branch_id', false, null, false),
  ('import_logs', 'import.run', null, null, false, null, false),
  ('payment_terms', null, 'settings.edit', null, false, null, false),
  -- masters
  ('customers', 'customers.view', 'customers.edit', null, false, null, false),
  ('customer_contacts', 'customers.view', 'customers.edit', null, false, null, true),
  ('vendors', 'vendors.view', 'vendors.edit', null, false, null, false),
  ('vendor_contacts', 'vendors.view', 'vendors.edit', null, false, null, true),
  ('product_categories', null, 'products.edit', null, false, null, true),
  ('units', null, 'products.edit', null, false, null, true),
  ('products', null, 'products.edit', null, false, null, false),
  ('product_barcodes', null, 'products.edit', null, false, null, true),
  ('product_units', null, 'products.edit', null, false, null, true),
  ('product_images', null, 'products.edit', null, false, null, true),
  ('product_reorder_levels', 'inventory.view', 'inventory.edit', 'branch_id', false, null, true),
  ('price_tiers', null, 'pricing.edit', null, false, null, false),
  ('price_rules', 'pricing.view', 'pricing.edit', null, false, null, true),
  ('product_prices', null, null, null, false, null, false),
  ('price_history', 'pricing.view', null, null, false, null, false),
  ('cost_history', 'pricing.view', null, null, false, null, false),
  ('price_recalc_queue', 'pricing.view', null, null, false, null, false),
  ('promotions', null, 'pricing.edit', null, false, null, true),
  ('tax_rates', null, 'taxes.edit', null, false, null, false),
  ('tax_groups', null, 'taxes.edit', null, false, null, false),
  ('tax_group_rates', null, 'taxes.edit', null, false, null, true),
  -- finance
  ('accounts', null, 'finance.edit', null, false, null, false),
  ('posting_rules', 'finance.view', 'settings.edit', null, false, null, false),
  ('fiscal_years', null, null, null, false, null, false),
  ('fiscal_periods', null, null, null, false, null, false),
  ('bank_accounts', null, 'finance.edit', null, false, null, false),
  ('journals', 'finance.view', 'finance.edit', 'branch_id', true, null, true),
  ('journal_lines', null, null, null, false, 'journals:journal_id', true),
  ('recurring_journals', 'finance.view', 'finance.edit', 'branch_id', false, null, true),
  ('expenses', 'expenses.view', 'expenses.edit', 'branch_id', true, null, true),
  ('account_transfers', 'finance.view', 'finance.edit', 'branch_id', true, null, true),
  ('bank_statements', 'finance.bank_rec', 'finance.bank_rec', null, false, null, true),
  ('bank_statement_lines', 'finance.bank_rec', 'finance.bank_rec', null, false, 'bank_statements:statement_id', true),
  ('reconciliations', 'finance.view', null, null, false, null, false),
  ('budgets', 'finance.view', 'finance.edit', null, false, null, true),
  -- inventory
  ('stock_document_lines', null, null, null, false, 'stock_documents:doc_id', true),
  ('stock_balances', null, null, 'branch_id', false, null, false),
  ('stock_ledger', 'inventory.view', null, 'branch_id', false, null, false),
  ('stock_counts', 'inventory.count', null, 'branch_id', false, null, false),
  ('stock_count_lines', null, null, null, false, 'stock_counts:count_id', false),
  ('serial_register', null, null, 'branch_id', false, null, false),
  -- sales (writes go through save_* / post_* RPCs)
  ('proformas', 'sales.view', null, 'branch_id', false, null, false),
  ('proforma_lines', null, null, null, false, 'proformas:proforma_id', false),
  ('sales_invoices', 'sales.view', null, 'branch_id', false, null, false),
  ('sales_invoice_lines', null, null, null, false, 'sales_invoices:invoice_id', false),
  ('sales_invoice_line_serials', null, null, null, false, 'sales_invoice_lines:line_id', false),
  ('sales_invoice_taxes', null, null, null, false, 'sales_invoices:invoice_id', false),
  ('discount_overrides', 'sales.view', null, 'branch_id', false, null, false),
  ('till_sessions', 'pos.use', null, 'branch_id', false, null, false),
  ('credit_notes', 'sales.view', null, 'branch_id', false, null, false),
  ('credit_note_lines', null, null, null, false, 'credit_notes:credit_note_id', false),
  ('delivery_notes', 'sales.view', 'sales.edit', 'branch_id', false, null, false),
  ('online_orders', 'sales.view', null, 'branch_id', false, null, false),
  ('online_order_lines', null, null, null, false, 'online_orders:order_id', false),
  -- payments
  ('receipts', 'payments.view', null, 'branch_id', false, null, false),
  ('receipt_allocations', 'payments.view', null, 'branch_id', false, null, false),
  ('customer_refunds', 'payments.view', null, 'branch_id', false, null, false),
  ('cheques', 'payments.view', null, 'branch_id', false, null, false),
  ('cheque_events', 'payments.view', null, 'branch_id', false, null, false),
  ('hubtel_transactions', 'payments.view', null, 'branch_id', false, null, false),
  -- purchasing
  ('purchase_requisitions', 'purchasing.view', 'purchasing.edit', 'branch_id', true, null, true),
  ('purchase_requisition_lines', null, null, null, false, 'purchase_requisitions:requisition_id', true),
  ('purchase_orders', 'purchasing.view', 'purchasing.edit', 'branch_id', true, null, true),
  ('purchase_order_lines', null, null, null, false, 'purchase_orders:po_id', true),
  ('grns', 'purchasing.view', 'purchasing.grn', 'branch_id', true, null, true),
  ('grn_lines', null, null, null, false, 'grns:grn_id', true),
  ('landed_costs', 'purchasing.view', 'purchasing.grn', 'branch_id', true, null, true),
  ('vendor_bills', 'purchasing.view', 'purchasing.bill', 'branch_id', true, null, true),
  ('vendor_bill_lines', null, null, null, false, 'vendor_bills:bill_id', true),
  ('vendor_payments', 'purchasing.view', 'purchasing.pay', 'branch_id', true, null, true),
  ('vendor_payment_allocations', 'purchasing.view', null, 'branch_id', false, null, false),
  ('wht_certificates', 'purchasing.view', null, 'branch_id', false, null, false),
  ('issued_cheques', 'purchasing.view', null, 'branch_id', false, null, false),
  ('debit_notes', 'purchasing.view', 'purchasing.bill', 'branch_id', true, null, true),
  ('debit_note_lines', null, null, null, false, 'debit_notes:debit_note_id', true),
  -- fleet
  ('vehicles', 'fleet.view', 'fleet.edit', 'branch_id', false, null, false),
  ('vehicle_documents', 'fleet.view', 'fleet.edit', 'branch_id', false, null, true),
  ('drivers', 'fleet.view', 'fleet.edit', 'branch_id', false, null, false),
  ('rate_cards', 'fleet.view', 'fleet.edit', null, false, null, true),
  ('job_orders', 'fleet.view', 'fleet.edit', 'branch_id', false, null, false),
  ('job_order_items', null, null, null, false, 'job_orders:job_id', true),
  ('waybills', 'fleet.view', null, 'branch_id', false, null, false),
  ('proof_of_delivery', 'fleet.view', null, 'branch_id', false, null, false),
  ('driver_payouts', 'fleet.view', null, 'branch_id', false, null, false),
  ('driver_payout_lines', null, null, null, false, 'driver_payouts:payout_id', false),
  ('driver_earnings', 'fleet.view', 'fleet.payout.run', 'branch_id', false, null, false),
  ('fuel_logs', 'fleet.view', 'fleet.edit', 'branch_id', false, null, false),
  ('vehicle_issues', 'fleet.view', 'fleet.maintenance', 'branch_id', false, null, false),
  ('work_orders', 'fleet.view', 'fleet.maintenance', 'branch_id', false, null, false),
  ('work_order_lines', null, null, null, false, 'work_orders:work_order_id', true),
  ('maintenance_schedules', 'fleet.view', 'fleet.edit', 'branch_id', false, null, true),
  -- HR
  ('shifts', null, 'hr.edit', null, false, null, true),
  ('employees', 'hr.view', 'hr.edit', 'branch_id', false, null, false),
  ('employee_documents', 'hr.view', 'hr.edit', 'branch_id', false, null, true),
  ('attendance_logs', 'hr.view', null, 'branch_id', false, null, false),
  ('attendance_corrections', 'hr.view', null, null, false, null, false),
  ('attendance_months', 'hr.view', null, 'branch_id', false, null, false),
  ('leave_requests', 'hr.view', 'hr.edit', 'branch_id', false, null, false),
  ('holidays', null, 'hr.edit', null, false, null, true),
  ('employee_history', 'hr.view', null, null, false, null, false),
  -- CRM and support
  ('crm_stages', null, 'settings.edit', null, false, null, true),
  ('crm_leads', 'crm.view', 'crm.edit', 'branch_id', false, null, true),
  ('crm_stage_history', 'crm.view', null, 'branch_id', false, null, false),
  ('crm_activities', 'crm.view', 'crm.edit', 'branch_id', false, null, true),
  ('ticket_sla_policies', null, 'settings.edit', null, false, null, true),
  ('tickets', 'tickets.view', null, 'branch_id', false, null, false),
  ('ticket_messages', 'tickets.view', null, 'branch_id', false, null, false),
  ('surveys', 'crm.view', 'sms.campaigns', null, false, null, true),
  ('survey_questions', 'crm.view', 'sms.campaigns', null, false, null, true),
  ('survey_invitations', 'crm.view', null, null, false, null, false),
  ('survey_responses', 'crm.view', null, null, false, null, false),
  ('profile_change_requests', 'customers.view', null, null, false, null, false),
  -- messaging
  ('sms_templates', 'sms.view', 'sms.templates', null, false, null, true),
  ('sms_campaigns', 'sms.campaigns', 'sms.campaigns', null, true, null, true),
  ('sms_queue', 'sms.view', null, null, false, null, false),
  ('sms_log', 'sms.view', null, null, false, null, false),
  ('sms_optouts', 'sms.view', null, null, false, null, false);

do $$
declare m record; v_ptab text; v_pfk text; v_read text; v_write text; v_has_status boolean;
begin
  for m in select * from rls_map loop
    execute format('alter table %I enable row level security', m.tbl);
    if m.parent is not null then
      v_ptab := split_part(m.parent, ':', 1); v_pfk := split_part(m.parent, ':', 2);
      -- line tables: visible/editable exactly when the parent is
      execute format('create policy staff_select on %I for select to authenticated using (exists (select 1 from %I p where p.id = %I.%I))',
                     m.tbl, v_ptab, m.tbl, v_pfk);
      if (select write_perm from rls_map where tbl = v_ptab) is not null then
        execute format('create policy staff_write on %I for all to authenticated using (exists (select 1 from %I p where p.id = %I.%I and p.status::text in (''draft'', ''open'', ''in_progress'') and has_permission(%L))) with check (exists (select 1 from %I p where p.id = %I.%I and p.status::text in (''draft'', ''open'', ''in_progress'') and has_permission(%L)))',
                       m.tbl, v_ptab, m.tbl, v_pfk, (select write_perm from rls_map where tbl = v_ptab), v_ptab, m.tbl, v_pfk, (select write_perm from rls_map where tbl = v_ptab));
      elsif v_ptab = 'stock_documents' then
        execute format('create policy staff_write on %I for all to authenticated using (exists (select 1 from stock_documents p where p.id = %I.doc_id and p.status = ''draft'' and has_permission(''inventory.edit'') and can_access_branch(p.branch_id))) with check (exists (select 1 from stock_documents p where p.id = %I.doc_id and p.status = ''draft'' and has_permission(''inventory.edit'') and can_access_branch(p.branch_id)))',
                       m.tbl, m.tbl, m.tbl);
      elsif v_ptab = 'job_orders' then
        execute format('create policy staff_write on %I for all to authenticated using (exists (select 1 from job_orders p where p.id = %I.job_id and p.status in (''draft'', ''assigned'') and has_permission(''fleet.edit''))) with check (exists (select 1 from job_orders p where p.id = %I.job_id and p.status in (''draft'', ''assigned'') and has_permission(''fleet.edit'')))',
                       m.tbl, m.tbl, m.tbl);
      end if;
      continue;
    end if;

    v_read := format('staff_row_ok(org_id, %s, %L)', coalesce(m.branch_col, 'null'), m.read_perm);
    execute format('create policy staff_select on %I for select to authenticated using (%s)', m.tbl, v_read);
    if m.write_perm is not null then
      v_write := format('staff_row_ok(org_id, %s, %L)', coalesce(m.branch_col, 'null'), m.write_perm);
      select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = m.tbl and column_name = 'status') into v_has_status;
      if m.draft_only and v_has_status then
        execute format('create policy staff_insert on %I for insert to authenticated with check (%s and status::text = ''draft'')', m.tbl, v_write);
        execute format('create policy staff_update on %I for update to authenticated using (%s and status::text = ''draft'') with check (%s)', m.tbl, v_write, v_write);
        if m.allow_delete then
          execute format('create policy staff_delete on %I for delete to authenticated using (%s and status::text = ''draft'')', m.tbl, v_write);
        end if;
      else
        execute format('create policy staff_insert on %I for insert to authenticated with check (%s)', m.tbl, v_write);
        execute format('create policy staff_update on %I for update to authenticated using (%s) with check (%s)', m.tbl, v_write, v_write);
        if m.allow_delete then
          execute format('create policy staff_delete on %I for delete to authenticated using (%s)', m.tbl, v_write);
        end if;
      end if;
    end if;
  end loop;
end $$;

drop table rls_map;

-- ---------------------------------------------------------------- hand-written policies
alter table organizations enable row level security;
create policy org_select on organizations for select to authenticated using (id = auth_org_id());
create policy org_update on organizations for update to authenticated using (id = auth_org_id() and has_permission('branding.edit')) with check (id = auth_org_id());

alter table branches enable row level security;
create policy branches_select on branches for select to authenticated using (org_id = auth_org_id());
create policy branches_write on branches for all to authenticated using (org_id = auth_org_id() and has_permission('settings.edit')) with check (org_id = auth_org_id() and has_permission('settings.edit'));

alter table profiles enable row level security;
create policy profiles_select on profiles for select to authenticated using (id = auth.uid() or org_id = auth_org_id());
create policy profiles_admin on profiles for update to authenticated using (org_id = auth_org_id() and has_permission('users.manage')) with check (org_id = auth_org_id());
create policy profiles_insert on profiles for insert to authenticated with check (org_id = auth_org_id() and has_permission('users.manage'));

alter table portal_identities enable row level security;
create policy portal_identities_own on portal_identities for select to authenticated using (user_id = auth.uid() or (org_id = auth_org_id() and has_permission('users.manage')));

alter table approvals enable row level security;
create policy approvals_select on approvals for select to authenticated using (
  staff_row_ok(org_id, branch_id, null) and (requested_by = auth.uid() or has_permission('approvals.view')
    or exists (select 1 from approval_rules r where r.org_id = approvals.org_id and r.code = approvals.rule_code and has_permission(r.approver_permission))));

alter table login_history enable row level security;
create policy login_history_select on login_history for select to authenticated using (user_id = auth.uid() or (org_id = auth_org_id() and has_permission('audit.view')));

alter table notifications enable row level security;
create policy notifications_own on notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_own_update on notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table notification_prefs enable row level security;
create policy notification_prefs_own on notification_prefs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and org_id = auth_org_id());

alter table permissions enable row level security;
create policy permissions_read on permissions for select to authenticated using (true);

alter table changelog_entries enable row level security;
create policy changelog_read on changelog_entries for select to authenticated using (true);

alter table otp_requests enable row level security;     -- no policies: service role only

-- attachments & comments: staff of the branch may add; only the uploader or an admin may delete
create policy attachments_insert on attachments for insert to authenticated with check (staff_row_ok(org_id, branch_id, null));
create policy attachments_delete on attachments for delete to authenticated using (staff_row_ok(org_id, branch_id, null) and (created_by = auth.uid() or has_permission('admin.all')));
drop policy if exists staff_delete on attachments;
create policy comments_insert on comments for insert to authenticated with check (staff_row_ok(org_id, branch_id, null) and created_by = auth.uid());

-- stock documents: the receiving branch of a transfer can see it too
alter table stock_documents enable row level security;
create policy staff_select on stock_documents for select to authenticated using (
  org_id = auth_org_id() and has_permission('inventory.view') and (can_access_branch(branch_id) or (dest_branch_id is not null and can_access_branch(dest_branch_id))));
create policy staff_insert on stock_documents for insert to authenticated with check (staff_row_ok(org_id, branch_id, 'inventory.edit') and status = 'draft');
create policy staff_update on stock_documents for update to authenticated using (staff_row_ok(org_id, branch_id, 'inventory.edit') and status = 'draft') with check (staff_row_ok(org_id, branch_id, 'inventory.edit'));
create policy staff_delete on stock_documents for delete to authenticated using (staff_row_ok(org_id, branch_id, 'inventory.edit') and status = 'draft');
alter table transfer_receipts enable row level security;
create policy staff_select on transfer_receipts for select to authenticated using (
  org_id = auth_org_id() and has_permission('inventory.view') and exists (select 1 from stock_documents d where d.id = transfer_id));
alter table transfer_discrepancies enable row level security;
create policy staff_select on transfer_discrepancies for select to authenticated using (
  org_id = auth_org_id() and has_permission('inventory.view') and exists (select 1 from stock_documents d where d.id = transfer_id));
-- stock balances are visible to anyone who sells or manages stock in the branch
drop policy staff_select on stock_balances;
create policy staff_select on stock_balances for select to authenticated using (
  staff_row_ok(org_id, branch_id, null) and (has_permission('inventory.view') or has_permission('sales.view') or has_permission('pos.use')));
drop policy staff_select on serial_register;
create policy staff_select on serial_register for select to authenticated using (
  staff_row_ok(org_id, branch_id, null) and (has_permission('inventory.serial.view') or has_permission('sales.view')));
-- tills: cashiers see their own sessions; managers see the branch
drop policy staff_select on till_sessions;
create policy staff_select on till_sessions for select to authenticated using (
  staff_row_ok(org_id, branch_id, null) and (user_id = auth.uid() or has_permission('pos.till.manage') or has_permission('reports.sales')));
-- employees: an employee can see their own record
create policy employee_self on employees for select to authenticated using (id = auth_employee_id());

-- ---------------------------------------------------------------- portal policies (customer / driver / employee)
create policy portal_customer on customers for select to authenticated using (id = auth_customer_id());
create policy portal_customer on customer_contacts for select to authenticated using (customer_id = auth_customer_id());
create policy portal_customer on sales_invoices for select to authenticated using (customer_id = auth_customer_id() and status = 'posted');
create policy portal_customer on sales_invoice_lines for select to authenticated using (exists (select 1 from sales_invoices i where i.id = invoice_id and i.customer_id = auth_customer_id() and i.status = 'posted'));
create policy portal_customer on sales_invoice_taxes for select to authenticated using (exists (select 1 from sales_invoices i where i.id = invoice_id and i.customer_id = auth_customer_id() and i.status = 'posted'));
create policy portal_customer on proformas for select to authenticated using (customer_id = auth_customer_id() and status in ('validated', 'posted'));
create policy portal_customer on proforma_lines for select to authenticated using (exists (select 1 from proformas p where p.id = proforma_id and p.customer_id = auth_customer_id() and p.status in ('validated', 'posted')));
create policy portal_customer on receipts for select to authenticated using (customer_id = auth_customer_id() and status = 'posted');
create policy portal_customer on receipt_allocations for select to authenticated using (exists (select 1 from sales_invoices i where i.id = invoice_id and i.customer_id = auth_customer_id()));
create policy portal_customer on credit_notes for select to authenticated using (customer_id = auth_customer_id() and status = 'posted');
create policy portal_customer on cheques for select to authenticated using (customer_id = auth_customer_id());
create policy portal_customer on customer_refunds for select to authenticated using (customer_id = auth_customer_id());
create policy portal_customer on tickets for select to authenticated using (customer_id = auth_customer_id());
create policy portal_customer on ticket_messages for select to authenticated using (not is_internal and exists (select 1 from tickets t where t.id = ticket_id and t.customer_id = auth_customer_id()));
create policy portal_customer on online_orders for select to authenticated using (customer_id = auth_customer_id());
create policy portal_customer on online_order_lines for select to authenticated using (exists (select 1 from online_orders o where o.id = order_id and o.customer_id = auth_customer_id()));
create policy portal_customer on survey_invitations for select to authenticated using (customer_id = auth_customer_id());
create policy portal_customer on profile_change_requests for select to authenticated using (customer_id = auth_customer_id());
create policy portal_customer on hubtel_transactions for select to authenticated using (customer_id = auth_customer_id());

create policy portal_driver on drivers for select to authenticated using (id = auth_driver_id());
create policy portal_driver on job_orders for select to authenticated using (driver_id = auth_driver_id() and status <> 'draft');
create policy portal_driver on job_order_items for select to authenticated using (exists (select 1 from job_orders j where j.id = job_id and j.driver_id = auth_driver_id()));
create policy portal_driver on proof_of_delivery for select to authenticated using (exists (select 1 from job_orders j where j.id = job_id and j.driver_id = auth_driver_id()));
create policy portal_driver on driver_earnings for select to authenticated using (driver_id = auth_driver_id());
create policy portal_driver on driver_payout_lines for select to authenticated using (driver_id = auth_driver_id());
create policy portal_driver on driver_payouts for select to authenticated using (exists (select 1 from driver_payout_lines l where l.payout_id = id and l.driver_id = auth_driver_id()));
create policy portal_driver on vehicles for select to authenticated using (
  exists (select 1 from drivers d where d.id = auth_driver_id() and d.assigned_vehicle_id = vehicles.id)
  or exists (select 1 from job_orders j where j.vehicle_id = vehicles.id and j.driver_id = auth_driver_id()));
create policy portal_driver on fuel_logs for select to authenticated using (driver_id = auth_driver_id());
create policy portal_driver on vehicle_issues for select to authenticated using (reported_by_driver_id = auth_driver_id());

create policy portal_employee on attendance_logs for select to authenticated using (employee_id = auth_employee_id());
create policy portal_employee on leave_requests for select to authenticated using (employee_id = auth_employee_id());
create policy portal_employee_insert on leave_requests for insert to authenticated with check (employee_id = auth_employee_id() and status = 'pending'
  and org_id = (select org_id from employees where id = auth_employee_id()) and branch_id = (select branch_id from employees where id = auth_employee_id()));
create policy portal_employee on employee_documents for select to authenticated using (employee_id = auth_employee_id());
create policy portal_employee on shifts for select to authenticated using (id = (select shift_id from employees where id = auth_employee_id()));
create policy portal_employee on holidays for select to authenticated using (org_id = auth_org_id());

-- ---------------------------------------------------------------- column-level secrets
revoke select on profiles from anon, authenticated;
grant select (id, org_id, full_name, email, phone, employee_id, default_branch_id, selected_branch_id, max_discount_pct, must_change_password,
              print_format, ui_prefs, is_active, last_login_at, created_at, created_by, updated_at, updated_by) on profiles to authenticated;
revoke select on employees from anon, authenticated;
grant select (id, org_id, branch_id, staff_id, first_name, last_name, other_names, full_name, photo_path, date_of_birth, gender, phone, email, address,
              ghana_card_no, ssnit_no, emergency_contact_name, emergency_contact_phone, next_of_kin_name, next_of_kin_phone, next_of_kin_relation,
              department, job_title, manager_id, employment_type, start_date, end_date, salary_basis, bank_name, bank_account_no, momo_number,
              shift_id, status, sms_opt_in, portal_enabled, created_at, created_by, updated_at, updated_by) on employees to authenticated;
revoke select on waybills from anon, authenticated;
grant select (id, org_id, branch_id, job_id, doc_no, token_expires_at, opened_at, driver_accepted_at, signed_pdf_path, created_at) on waybills to authenticated;

-- Ledger and balance tables are never written by API roles, whatever the policies say.
revoke insert, update, delete on stock_ledger, stock_balances, journal_lines, journals, receipt_allocations, audit_log,
  sales_invoices, sales_invoice_lines, sales_invoice_taxes, sales_invoice_line_serials, receipts, cheques, cheque_events, hubtel_transactions,
  credit_notes, credit_note_lines, proformas, proforma_lines, product_prices, price_history, cost_history, serial_register, driver_payouts,
  driver_payout_lines, transfer_receipts, transfer_discrepancies, otp_requests, sms_queue, sms_log, approvals, approval_log
  from anon, authenticated;
grant insert, update, delete on journals, journal_lines to authenticated;   -- manual journal drafts only (policies require draft + finance.edit)
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------- self-check: every public table has RLS
do $$
declare v text;
begin
  select string_agg(c.relname, ', ') into v from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if v is not null then raise exception 'RLS is not enabled on: %', v; end if;
end $$;
