-- 0099_privileges.sql
-- Runs last. Fixes search_path on every function, removes EXECUTE from anon/public, revokes internal helpers from
-- authenticated, grants the few token-protected endpoints to anon, stops future default grants to anon, and re-checks RLS.
set search_path to public, extensions;

-- ---------------------------------------------------------------- function privileges
-- Every function gets a fixed search_path.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f'
             and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%') loop
    execute format('alter function %s set search_path = public, extensions', f.sig);
  end loop;
end $$;

-- Posting functions run with the posting flag on (restored automatically when they return).
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosrc like '%begin_posting()%' and p.proname <> 'begin_posting' loop
    execute format('alter function %s set inventorypro.posting = ''on''', f.sig);
  end loop;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

-- Internal helpers: callable only from other functions (as their owner) or by the service role.
do $$
declare v text;
begin
  foreach v in array array[
    'gl_post', 'gl_reverse', 'stock_move', 'apply_receipt_cost', 'apply_value_to_cost', 'create_and_post_receipt', 'apply_advance_internal',
    'impersonate', 'begin_posting', 'hubtel_apply_callback', 'hubtel_record_request', 'hubtel_create_public', 'hubtel_pending_for_check', 'sms_claim_batch',
    'sms_mark_result', 'sms_delivery_report', 'sms_opt_out', 'otp_create', 'otp_check', 'portal_identities_for_phone', 'enqueue_sms',
    'notify_user', 'notify_permission', 'approval_check', 'release_order_reservations', 'recalc_invoice', 'recalc_po', 'issue_waybill',
    'create_job_for_transfer', 'job_for_driver', 'job_detail_json', 'run_birthday_sms', 'run_payment_reminders', 'run_cheque_due_alerts',
    'run_expiry_alerts', 'run_crm_reminders', 'run_recurring_journals', 'run_auto_reversals', 'auto_close_attendance',
    'escalate_overdue_tickets', 'next_doc_number', 'account_for', 'deposit_account_for', 'customer_ar_balance', 'vendor_ap_balance',
    'campaign_recipients', 'match_rate_card', 'assert_period_open', 'run_scheduled_campaigns', 'invoke_edge_function',
    'load_demo_transactions', 'load_demo_opening_stock', 'cancel_document_generic', 'seed_org_defaults', 'bootstrap_super_admin'
  ] loop
    execute (select string_agg(format('revoke execute on function %s from authenticated', p.oid::regprocedure), '; ')
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = v);
  end loop;
end $$;

-- Token-protected endpoints usable before login (waybill links, survey links).
grant execute on function waybill_view(text) to anon;
grant execute on function driver_job_action(uuid, text, text, jsonb) to anon;
grant execute on function survey_by_token(text) to anon;
grant execute on function submit_survey(text, integer, jsonb, text) to anon;
-- helpers referenced inside those functions' RLS-free bodies run as owner; nothing else is granted to anon.


grant execute on function shop_company() to anon;
grant execute on function shop_catalog(uuid, text, uuid, integer, integer) to anon;
grant execute on function shop_categories() to anon;
grant execute on function public_invoice(text) to anon;
grant execute on function shop_product(uuid, uuid) to anon;
-- functions used by RLS policies on storage.objects for anonymous reads of public buckets need nothing else.

-- Future functions and tables are not granted to anon automatically.
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public revoke all on tables from anon;

do $$
declare v text;
begin
  select string_agg(c.relname, ', ') into v from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if v is not null then raise exception 'RLS is not enabled on: %', v; end if;
end $$;
