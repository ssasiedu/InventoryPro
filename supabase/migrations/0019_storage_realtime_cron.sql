-- 0019_storage_realtime_cron.sql
-- Storage buckets and policies, Realtime publication, pg_cron schedules (all times Africa/Accra = UTC, no DST).
set search_path to public, extensions;

-- ---------------------------------------------------------------- storage
-- Private object paths are "<org_id>/<branch_id|org>/<entity>/<file>"; portal uploads use "<org_id>/portal/<customer_id>/<file>".
insert into storage.buckets (id, name, public) values
  ('product-images', 'product-images', true),
  ('branding', 'branding', true),
  ('attachments', 'attachments', false),
  ('signatures', 'signatures', false),
  ('employee-docs', 'employee-docs', false),
  ('cheque-scans', 'cheque-scans', false)
on conflict (id) do nothing;

create or replace function storage_path_ok(p_name text, p_perm text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select (string_to_array(p_name, '/'))[1] = auth_org_id()::text
     and exists (select 1 from profiles where id = auth.uid() and is_active)
     and ((string_to_array(p_name, '/'))[2] = 'org'
          or ((string_to_array(p_name, '/'))[2] ~ '^[0-9a-f-]{36}$' and can_access_branch(((string_to_array(p_name, '/'))[2])::uuid)))
     and (p_perm is null or has_permission(p_perm));
$$;
grant execute on function storage_path_ok(text, text) to authenticated;

create policy "public buckets readable" on storage.objects for select to anon, authenticated
  using (bucket_id in ('product-images', 'branding'));
create policy "product images managed by product editors" on storage.objects for all to authenticated
  using (bucket_id = 'product-images' and has_permission('products.edit'))
  with check (bucket_id = 'product-images' and has_permission('products.edit'));
create policy "branding managed by admins" on storage.objects for all to authenticated
  using (bucket_id = 'branding' and has_permission('branding.edit'))
  with check (bucket_id = 'branding' and has_permission('branding.edit'));

create policy "attachments staff" on storage.objects for all to authenticated
  using (bucket_id = 'attachments' and storage_path_ok(name, null))
  with check (bucket_id = 'attachments' and storage_path_ok(name, null));
create policy "attachments portal customer" on storage.objects for all to authenticated
  using (bucket_id = 'attachments' and (string_to_array(name, '/'))[2] = 'portal' and (string_to_array(name, '/'))[3] = auth_customer_id()::text)
  with check (bucket_id = 'attachments' and (string_to_array(name, '/'))[2] = 'portal' and (string_to_array(name, '/'))[3] = auth_customer_id()::text);
create policy "signatures staff" on storage.objects for all to authenticated
  using (bucket_id = 'signatures' and storage_path_ok(name, null))
  with check (bucket_id = 'signatures' and storage_path_ok(name, null));
create policy "signatures driver" on storage.objects for all to authenticated
  using (bucket_id = 'signatures' and (string_to_array(name, '/'))[3] = 'pod'
         and exists (select 1 from job_orders j where j.id::text = (string_to_array(name, '/'))[4] and j.driver_id = auth_driver_id()))
  with check (bucket_id = 'signatures' and (string_to_array(name, '/'))[3] = 'pod'
         and exists (select 1 from job_orders j where j.id::text = (string_to_array(name, '/'))[4] and j.driver_id = auth_driver_id()));
create policy "employee docs HR" on storage.objects for all to authenticated
  using (bucket_id = 'employee-docs' and storage_path_ok(name, 'hr.view'))
  with check (bucket_id = 'employee-docs' and storage_path_ok(name, 'hr.edit'));
create policy "employee docs self" on storage.objects for select to authenticated
  using (bucket_id = 'employee-docs' and (string_to_array(name, '/'))[4] = auth_employee_id()::text);
create policy "cheque scans" on storage.objects for all to authenticated
  using (bucket_id = 'cheque-scans' and storage_path_ok(name, 'payments.view'))
  with check (bucket_id = 'cheque-scans' and storage_path_ok(name, 'cheques.manage'));

-- ---------------------------------------------------------------- realtime
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    execute 'create publication supabase_realtime';
  end if;
  foreach t in array array['notifications', 'stock_balances', 'stock_documents', 'online_orders', 'job_orders', 'tickets', 'ticket_messages',
                           'cheques', 'hubtel_transactions'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- scheduled jobs
-- Campaigns scheduled for later are launched as the user who created them.
create or replace function run_scheduled_campaigns() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare c record; n integer := 0;
begin
  for c in select * from sms_campaigns where status = 'scheduled' and scheduled_at <= now() for update skip locked loop
    perform impersonate(c.created_by);
    update sms_campaigns set scheduled_at = null where id = c.id;
    update sms_campaigns set status = 'draft' where id = c.id;
    perform launch_campaign(c.id);
    n := n + 1;
  end loop;
  perform impersonate(null);
  return n;
end $$;
revoke execute on function run_scheduled_campaigns() from authenticated;

-- Calls an Edge Function through pg_net. URL and key come from Supabase Vault (see README → "Cron and Vault").
create or replace function invoke_edge_function(p_name text, p_body jsonb default '{}'::jsonb) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_key text; v_id bigint;
begin
  if not exists (select 1 from pg_namespace where nspname = 'net') then return null; end if;
  if exists (select 1 from pg_namespace where nspname = 'vault') then
    execute 'select decrypted_secret from vault.decrypted_secrets where name = ''project_url''' into v_url;
    execute 'select decrypted_secret from vault.decrypted_secrets where name = ''service_role_key''' into v_key;
  end if;
  if v_url is null or v_key is null then
    raise warning 'invoke_edge_function(%): project_url / service_role_key missing from Vault', p_name;
    return null;
  end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 25000)'
    into v_id using v_url || '/functions/v1/' || p_name,
                    jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
                    p_body;
  return v_id;
end $$;
revoke execute on function invoke_edge_function(text, jsonb) from authenticated;

do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'cron') then
    raise notice 'pg_cron not installed: skipping schedules (enable pg_cron and re-run this migration block)';
    return;
  end if;
  perform cron.unschedule(jobname) from cron.job where jobname like 'inventorypro-%';
  -- Africa/Accra is UTC+0 all year, so these UTC schedules are local times.
  perform cron.schedule('inventorypro-sms-queue',        '* * * * *',    $c$select invoke_edge_function('send-sms', '{"batch":100}')$c$);
  perform cron.schedule('inventorypro-hubtel-status',    '*/5 * * * *',  $c$select invoke_edge_function('hubtel-status-check')$c$);
  perform cron.schedule('inventorypro-cheque-due',       '0 7 * * *',    $c$select run_cheque_due_alerts()$c$);
  perform cron.schedule('inventorypro-birthdays',        '0 8 * * *',    $c$select run_birthday_sms()$c$);
  perform cron.schedule('inventorypro-payment-reminders','0 9 * * *',    $c$select run_payment_reminders()$c$);
  perform cron.schedule('inventorypro-expiry-alerts',    '30 6 * * *',   $c$select run_expiry_alerts()$c$);
  perform cron.schedule('inventorypro-attendance-close', '59 23 * * *',  $c$select auto_close_attendance()$c$);
  perform cron.schedule('inventorypro-recurring-jv',     '30 0 * * *',   $c$select run_recurring_journals(); select run_auto_reversals()$c$);
  perform cron.schedule('inventorypro-crm-tickets',      '*/15 * * * *', $c$select run_crm_reminders(); select escalate_overdue_tickets()$c$);
  perform cron.schedule('inventorypro-campaigns',        '*/5 * * * *',  $c$select run_scheduled_campaigns()$c$);
end $$;
