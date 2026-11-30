-- 0024_table_grants.sql
-- Grants table access to the API roles explicitly instead of relying on Supabase's "automatically expose new tables"
-- default privileges (new projects can be created with it switched off). Row-level security still decides which rows
-- each user sees; these grants only let the API roles reach the tables at all. TRUNCATE is never granted.
-- The column-level and ledger restrictions from 0018 are re-applied afterwards, so this file is safe to run on any
-- project, with or without the default privileges.
set search_path to public, extensions;

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- column-level secrets (as in 0018)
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

-- ledger and balance tables are never written by API roles (as in 0018)
revoke insert, update, delete on stock_ledger, stock_balances, journal_lines, journals, receipt_allocations, audit_log,
  sales_invoices, sales_invoice_lines, sales_invoice_taxes, sales_invoice_line_serials, receipts, cheques, cheque_events, hubtel_transactions,
  credit_notes, credit_note_lines, proformas, proforma_lines, product_prices, price_history, cost_history, serial_register, driver_payouts,
  driver_payout_lines, transfer_receipts, transfer_discrepancies, otp_requests, sms_queue, sms_log, approvals, approval_log
  from anon, authenticated;
grant insert, update, delete on journals, journal_lines to authenticated;   -- manual journal drafts only (policies require draft + finance.edit)
revoke all on all tables in schema public from anon;

-- tables added later get the same treatment without depending on project defaults
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
