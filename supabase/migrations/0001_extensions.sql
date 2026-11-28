-- 0001_extensions.sql
-- Extensions and shared enum types.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- pg_cron and pg_net exist on Supabase. Guarded so the migration also runs on plain Postgres (CI).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron';
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    execute 'create extension if not exists pg_net with schema extensions';
  end if;
end $$;

-- Supabase roles already have "extensions" on their search_path; this covers the migration session.
set search_path to public, extensions;

create type doc_status as enum ('draft', 'validated', 'posted', 'cancelled');
create type customer_type as enum ('individual', 'business');
create type tax_class as enum ('standard', 'zero_rated', 'exempt');
create type price_method as enum ('markup', 'margin', 'addon', 'manual');
create type rounding_rule as enum ('none', 'nearest_0_10', 'nearest_0_50', 'nearest_1_00', 'up_0_10', 'up_0_50', 'up_1_00');
create type bin_type as enum ('storage', 'sales_floor', 'receiving', 'damaged', 'quarantine', 'in_transit');
create type account_type as enum ('asset', 'liability', 'equity', 'income', 'cost_of_sales', 'expense');
create type payment_method as enum ('cash', 'momo', 'card', 'bank_transfer', 'cheque', 'advance', 'credit');
create type cheque_status as enum ('received', 'deposited', 'cleared', 'bounced', 'replaced', 'cancelled');
create type issued_cheque_status as enum ('issued', 'presented', 'cleared', 'returned', 'cancelled');
create type approval_status as enum ('pending', 'approved', 'rejected', 'cancelled');
create type credit_mode as enum ('block', 'warn');
create type stock_doc_type as enum ('adjustment', 'bin_transfer', 'branch_transfer', 'count', 'sale', 'grn', 'customer_return', 'vendor_return');
create type ledger_move as enum ('sale', 'grn', 'transfer_out', 'transfer_in', 'in_transit', 'positive_adj', 'negative_adj', 'return', 'count', 'vendor_return');
create type transfer_stage as enum ('draft', 'validated', 'dispatched', 'partially_received', 'received', 'cancelled');
create type online_order_status as enum ('new', 'accepted', 'picking', 'ready', 'out_for_delivery', 'completed', 'cancelled');
create type po_status as enum ('draft', 'approved', 'sent', 'partially_received', 'received', 'closed', 'cancelled');
create type job_status as enum ('draft', 'assigned', 'accepted', 'in_transit', 'delivered', 'verified', 'cancelled');
create type job_type as enum ('pickup', 'delivery', 'transfer', 'other');
create type vehicle_status as enum ('on_road', 'off_road', 'in_maintenance', 'available', 'on_job');
create type issue_severity as enum ('low', 'medium', 'high', 'blocking');
create type ticket_status as enum ('open', 'in_progress', 'awaiting_customer', 'resolved', 'closed');
create type ticket_priority as enum ('low', 'normal', 'high', 'urgent');
create type sms_status as enum ('queued', 'sending', 'sent', 'delivered', 'failed', 'dead', 'skipped');
create type portal_kind as enum ('customer', 'driver', 'employee');
create type till_status as enum ('open', 'closed');
create type employment_status as enum ('active', 'on_leave', 'terminated');
