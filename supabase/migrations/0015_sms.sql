-- 0015_sms.sql
-- Templated SMS queue and log, campaigns, opt-outs, OTP storage, and the scheduled alert jobs.
set search_path to public, extensions;

create table sms_templates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),       -- null = company default; a branch row overrides it
  event text not null,
  name text not null,
  body text not null,
  is_marketing boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create unique index sms_templates_org_event on sms_templates(org_id, event) where branch_id is null;
create unique index sms_templates_branch_event on sms_templates(org_id, branch_id, event) where branch_id is not null;

create table sms_campaigns (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  name text not null,
  body text not null,
  segment jsonb not null default '{}'::jsonb,
  scheduled_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sending', 'completed', 'cancelled')),
  recipients_count integer not null default 0,
  estimated_segments integer not null default 0,
  estimated_cost numeric(18,2) not null default 0,
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  delivered_count integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table sms_queue (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  event text not null,
  to_phone text not null,
  message text not null,
  segments integer not null,
  encoding text not null,
  is_marketing boolean not null default false,
  status sms_status not null default 'queued',
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  related_type text,
  related_id uuid,
  customer_id uuid references customers(id),
  campaign_id uuid references sms_campaigns(id),
  provider_id text,
  error text,
  created_at timestamptz not null default now(),
  created_by uuid,
  sent_at timestamptz
);
create index sms_queue_due on sms_queue(next_attempt_at) where status = 'queued';
create index sms_queue_related on sms_queue(related_type, related_id);
create index sms_queue_customer on sms_queue(customer_id);
create index sms_queue_campaign on sms_queue(campaign_id);

create table sms_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  queue_id uuid references sms_queue(id),
  event text not null,
  recipient text not null,
  message text not null,
  segments integer not null,
  cost numeric(18,4) not null default 0,
  provider text not null default 'hubtel',
  provider_id text,
  status sms_status not null,
  delivery_report jsonb,
  retries integer not null default 0,
  error text,
  related_type text,
  related_id uuid,
  customer_id uuid references customers(id),
  campaign_id uuid references sms_campaigns(id),
  sent_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index sms_log_org_sent on sms_log(org_id, sent_at desc);
create index sms_log_related on sms_log(related_type, related_id);
create index sms_log_customer on sms_log(customer_id);
create index sms_log_provider on sms_log(provider_id);
create index sms_log_recipient on sms_log(recipient);

create table sms_optouts (
  phone text primary key,
  org_id uuid not null references organizations(id),
  opted_out_at timestamptz not null default now(),
  source text not null default 'STOP'
);

create table otp_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references organizations(id),
  phone text not null,
  purpose text not null default 'portal_login',
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  locked boolean not null default false,
  consumed_at timestamptz,
  ip text,
  created_at timestamptz not null default now()
);
create index otp_requests_phone on otp_requests(phone, created_at desc);
create index otp_requests_ip on otp_requests(ip, created_at desc);

-- ---------------------------------------------------------------- rendering
create or replace function sms_segments(p_text text) returns jsonb
language plpgsql immutable as $$
declare v_gsm boolean; v_len integer; v_ext integer;
begin
  -- GSM 03.38 basic set + extension characters (^{}\[~]|€ count double)
  v_gsm := p_text ~ '^[A-Za-z0-9 @£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&''()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\\[~\]|€]*$';
  v_len := char_length(p_text);
  if v_gsm then
    v_ext := char_length(p_text) - char_length(regexp_replace(p_text, '[\^{}\\\[~\]|€]', '', 'g'));
    v_len := v_len + v_ext;
    return jsonb_build_object('encoding', 'GSM-7', 'length', v_len, 'segments', case when v_len <= 160 then 1 else ceil(v_len / 153.0)::int end);
  end if;
  return jsonb_build_object('encoding', 'UCS-2', 'length', v_len, 'segments', case when v_len <= 70 then 1 else ceil(v_len / 67.0)::int end);
end $$;

create or replace function render_template(p_body text, p_vars jsonb) returns text
language plpgsql immutable as $$
declare k text; v_out text := p_body;
begin
  for k in select jsonb_object_keys(coalesce(p_vars, '{}'::jsonb)) loop
    v_out := replace(v_out, '{{' || k || '}}', coalesce(p_vars ->> k, ''));
  end loop;
  return regexp_replace(v_out, '\{\{[a-z_]+\}\}', '', 'g');
end $$;

-- Queue an SMS from a template. Returns the queue id, or null when skipped (no phone, toggle off, opted out).
create or replace function enqueue_sms(p_org uuid, p_branch uuid, p_event text, p_phone text, p_vars jsonb,
                                       p_related_type text default null, p_related_id uuid default null, p_customer uuid default null,
                                       p_campaign uuid default null, p_body_override text default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare t sms_templates%rowtype; v_phone text := normalize_gh_phone(p_phone); v_body text; v_seg jsonb; v_id uuid; v_when timestamptz := now();
        v_qs time; v_qe time; v_local time; v_vars jsonb; v_marketing boolean;
begin
  if v_phone is null then return null; end if;
  if not setting_bool(p_org, 'sms_event_' || p_event, true, p_branch) then return null; end if;
  if p_body_override is null then
    select * into t from sms_templates where org_id = p_org and event = p_event and branch_id = p_branch and is_active;
    if not found then select * into t from sms_templates where org_id = p_org and event = p_event and branch_id is null and is_active; end if;
    if not found then return null; end if;
  end if;
  v_marketing := coalesce(t.is_marketing, p_campaign is not null);
  if p_customer is not null and p_event <> 'otp' and exists (select 1 from customers where id = p_customer and not sms_opt_in) then return null; end if;
  if v_marketing and exists (select 1 from sms_optouts where phone = v_phone and org_id = p_org) then return null; end if;
  v_vars := jsonb_build_object('company', (select coalesce(trading_name, legal_name) from organizations where id = p_org),
                               'branch', (select name from branches where id = p_branch),
                               'branch_phone', (select phone from branches where id = p_branch)) || coalesce(p_vars, '{}'::jsonb);
  v_body := render_template(coalesce(p_body_override, t.body), v_vars);
  v_seg := sms_segments(v_body);
  if v_marketing then
    v_qs := setting_text(p_org, 'sms_quiet_start', '20:00')::time;
    v_qe := setting_text(p_org, 'sms_quiet_end', '08:00')::time;
    v_local := (now() at time zone (select timezone from organizations where id = p_org))::time;
    if (v_qs > v_qe and (v_local >= v_qs or v_local < v_qe)) or (v_qs < v_qe and v_local >= v_qs and v_local < v_qe) then
      v_when := ((now() at time zone (select timezone from organizations where id = p_org))::date
                 + case when v_local >= v_qe then 1 else 0 end + v_qe) at time zone (select timezone from organizations where id = p_org);
    end if;
  end if;
  insert into sms_queue(org_id, branch_id, event, to_phone, message, segments, encoding, is_marketing, next_attempt_at, related_type, related_id,
                        customer_id, campaign_id, created_by)
  values (p_org, p_branch, p_event, v_phone, v_body, (v_seg ->> 'segments')::int, v_seg ->> 'encoding', v_marketing, v_when, p_related_type, p_related_id,
          p_customer, p_campaign, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Direct SMS from a customer / employee / driver card (logged against that record).
create or replace function send_direct_sms(p_phone text, p_message text, p_related_type text, p_related_id uuid, p_branch uuid default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_customer uuid;
begin
  perform require_permission('sms.send');
  if coalesce(trim(p_message), '') = '' then raise exception 'Message is empty'; end if;
  if normalize_gh_phone(p_phone) is null then raise exception 'Enter a valid Ghana mobile number'; end if;
  if p_related_type = 'customer' then v_customer := p_related_id; end if;
  return enqueue_sms(auth_org_id(), p_branch, 'direct', p_phone, '{}'::jsonb, p_related_type, p_related_id, v_customer, null, p_message);
end $$;

-- ---------------------------------------------------------------- worker API (service role only)
create or replace function sms_claim_batch(p_limit integer default 50) returns setof sms_queue
language sql security definer set search_path = public, extensions as $$
  update sms_queue set status = 'sending', locked_at = now(), attempts = attempts + 1
  where id in (select id from sms_queue where status = 'queued' and next_attempt_at <= now()
               order by next_attempt_at limit p_limit for update skip locked)
  returning *;
$$;

create or replace function sms_mark_result(p_id uuid, p_ok boolean, p_provider_id text, p_cost numeric, p_error text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare q sms_queue%rowtype; v_status sms_status;
begin
  select * into q from sms_queue where id = p_id for update;
  if not found then return; end if;
  if p_ok then v_status := 'sent';
  elsif q.attempts >= 5 then v_status := 'dead';
  else v_status := 'queued'; end if;
  update sms_queue set status = v_status, provider_id = p_provider_id, error = p_error, locked_at = null,
         sent_at = case when p_ok then now() else sent_at end,
         next_attempt_at = case when v_status = 'queued' then now() + make_interval(mins => power(2, q.attempts)::int) else next_attempt_at end
   where id = p_id;
  insert into sms_log(org_id, branch_id, queue_id, event, recipient, message, segments, cost, provider_id, status, retries, error, related_type, related_id,
                      customer_id, campaign_id)
  values (q.org_id, q.branch_id, q.id, q.event, q.to_phone, q.message, q.segments, coalesce(p_cost, 0), p_provider_id,
          case when p_ok then 'sent'::sms_status when v_status = 'dead' then 'dead'::sms_status else 'failed'::sms_status end,
          q.attempts - 1, p_error, q.related_type, q.related_id, q.customer_id, q.campaign_id);
  if q.campaign_id is not null then
    update sms_campaigns set sent_count = sent_count + case when p_ok then 1 else 0 end,
                             failed_count = failed_count + case when v_status = 'dead' then 1 else 0 end
     where id = q.campaign_id;
    update sms_campaigns set status = 'completed' where id = q.campaign_id and status = 'sending'
       and not exists (select 1 from sms_queue where campaign_id = q.campaign_id and status in ('queued', 'sending'));
  end if;
end $$;

create or replace function sms_delivery_report(p_provider_id text, p_delivered boolean, p_payload jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_campaign uuid;
begin
  update sms_log set status = case when p_delivered then 'delivered'::sms_status else 'failed'::sms_status end, delivery_report = p_payload,
         delivered_at = case when p_delivered then now() end
   where provider_id = p_provider_id returning campaign_id into v_campaign;
  update sms_queue set status = case when p_delivered then 'delivered'::sms_status else status end where provider_id = p_provider_id;
  if v_campaign is not null and p_delivered then update sms_campaigns set delivered_count = delivered_count + 1 where id = v_campaign; end if;
end $$;

-- Inbound "STOP" (from the provider webhook)
create or replace function sms_opt_out(p_phone text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_phone text := normalize_gh_phone(p_phone); r record;
begin
  for r in select distinct org_id from customers where normalize_gh_phone(phone) = v_phone loop
    insert into sms_optouts(phone, org_id) values (v_phone, r.org_id) on conflict do nothing;
    update customers set sms_opt_in = false, sms_opted_out_at = now() where org_id = r.org_id and normalize_gh_phone(phone) = v_phone;
  end loop;
end $$;

-- ---------------------------------------------------------------- campaigns
create or replace function campaign_recipients(p_org uuid, p_segment jsonb)
returns table (customer_id uuid, phone text, display_name text, branch_id uuid)
language sql stable security definer set search_path = public, extensions as $$
  select c.id, normalize_gh_phone(c.phone), c.display_name, c.home_branch_id
  from customers c join price_tiers t on t.id = c.price_tier_id
  where c.org_id = p_org and c.is_active and not c.is_walk_in and c.sms_opt_in and normalize_gh_phone(c.phone) is not null
    and not exists (select 1 from sms_optouts o where o.phone = normalize_gh_phone(c.phone) and o.org_id = p_org)
    and (p_segment -> 'branch_ids' is null or jsonb_array_length(p_segment -> 'branch_ids') = 0
         or c.home_branch_id::text in (select jsonb_array_elements_text(p_segment -> 'branch_ids')))
    and (p_segment -> 'tier_codes' is null or jsonb_array_length(p_segment -> 'tier_codes') = 0
         or t.code in (select jsonb_array_elements_text(p_segment -> 'tier_codes')))
    and (p_segment -> 'tags' is null or jsonb_array_length(p_segment -> 'tags') = 0
         or c.tags && array(select jsonb_array_elements_text(p_segment -> 'tags')))
    and (p_segment ->> 'balance_min' is null or customer_ar_balance(c.id) >= (p_segment ->> 'balance_min')::numeric)
    and (p_segment ->> 'balance_max' is null or customer_ar_balance(c.id) <= (p_segment ->> 'balance_max')::numeric)
    and (p_segment ->> 'birthday_month' is null or extract(month from c.date_of_birth) = (p_segment ->> 'birthday_month')::int)
    and (p_segment ->> 'last_purchase_before' is null or coalesce((select max(doc_date) from sales_invoices i where i.customer_id = c.id and i.status = 'posted'), '1900-01-01') < (p_segment ->> 'last_purchase_before')::date)
    and (p_segment ->> 'last_purchase_after' is null or (select max(doc_date) from sales_invoices i where i.customer_id = c.id and i.status = 'posted') >= (p_segment ->> 'last_purchase_after')::date);
$$;

create or replace function preview_campaign(p_segment jsonb, p_body text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare n integer; v_seg integer; v_price numeric;
begin
  perform require_permission('sms.campaigns');
  select count(*) into n from campaign_recipients(auth_org_id(), p_segment);
  v_seg := (sms_segments(render_template(p_body, jsonb_build_object('customer', 'Customer Name', 'company', 'Company'))) ->> 'segments')::int;
  v_price := setting_num(auth_org_id(), 'sms_cost_per_segment', 0.035);
  return jsonb_build_object('recipients', n, 'segments_per_message', v_seg, 'total_segments', n * v_seg, 'estimated_cost', round(n * v_seg * v_price, 2));
end $$;

create or replace function launch_campaign(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c sms_campaigns%rowtype; r record; n integer := 0; v_prev jsonb;
begin
  perform require_permission('sms.campaigns');
  select * into c from sms_campaigns where id = p_id and org_id = auth_org_id() for update;
  if not found then raise exception 'Campaign not found'; end if;
  if c.status not in ('draft', 'scheduled') then raise exception 'Campaign is %', c.status; end if;
  if c.scheduled_at is not null and c.scheduled_at > now() and c.status = 'draft' then
    v_prev := preview_campaign(c.segment, c.body);
    update sms_campaigns set status = 'scheduled', recipients_count = (v_prev ->> 'recipients')::int,
           estimated_segments = (v_prev ->> 'total_segments')::int, estimated_cost = (v_prev ->> 'estimated_cost')::numeric where id = p_id;
    return jsonb_build_object('status', 'scheduled', 'at', c.scheduled_at) || v_prev;
  end if;
  for r in select * from campaign_recipients(c.org_id, c.segment) loop
    if enqueue_sms(c.org_id, r.branch_id, 'campaign', r.phone, jsonb_build_object('customer', r.display_name), 'sms_campaign', c.id, r.customer_id, c.id, c.body) is not null then
      n := n + 1;
    end if;
  end loop;
  v_prev := preview_campaign(c.segment, c.body);
  update sms_campaigns set status = case when n = 0 then 'completed' else 'sending' end, recipients_count = n,
         estimated_segments = (v_prev ->> 'segments_per_message')::int * n,
         estimated_cost = round((v_prev ->> 'segments_per_message')::int * n * setting_num(c.org_id, 'sms_cost_per_segment', 0.035), 2)
   where id = p_id;
  return jsonb_build_object('status', 'sending', 'queued', n);
end $$;

-- ---------------------------------------------------------------- OTP (service role only; called by otp-request / otp-verify)
create or replace function otp_create(p_phone text, p_purpose text, p_ip text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_phone text := normalize_gh_phone(p_phone); v_last otp_requests%rowtype; v_code text; v_ttl integer; v_len integer; v_org uuid;
        v_hour_phone integer; v_hour_ip integer;
begin
  if v_phone is null then return jsonb_build_object('ok', false, 'error', 'Enter a valid Ghana mobile number'); end if;
  select org_id into v_org from (
    select c.org_id from customer_contacts cc join customers c on c.id = cc.customer_id where normalize_gh_phone(cc.phone) = v_phone and cc.portal_enabled
    union all select org_id from customers where normalize_gh_phone(phone) = v_phone and not is_walk_in and is_active
    union all select org_id from drivers where normalize_gh_phone(phone) = v_phone and status = 'active' and portal_enabled
    union all select org_id from employees where normalize_gh_phone(phone) = v_phone and status = 'active' and portal_enabled
  ) x limit 1;
  -- Same response whether or not the number is known, so the endpoint cannot be used to discover customers.
  select * into v_last from otp_requests where phone = v_phone and purpose = p_purpose order by created_at desc limit 1;
  if v_last.id is not null and v_last.created_at > now() - interval '60 seconds' then
    return jsonb_build_object('ok', false, 'error', 'Please wait a minute before requesting another code', 'retry_after', 60 - extract(epoch from now() - v_last.created_at)::int);
  end if;
  select count(*) into v_hour_phone from otp_requests where phone = v_phone and created_at > now() - interval '1 hour';
  select count(*) into v_hour_ip from otp_requests where ip = p_ip and created_at > now() - interval '1 hour';
  if v_hour_phone >= 5 or v_hour_ip >= 20 then
    return jsonb_build_object('ok', false, 'error', 'Too many code requests. Try again later.');
  end if;
  v_ttl := coalesce(setting_num(v_org, 'otp_ttl_seconds', 300), 300)::int;
  v_len := coalesce(setting_num(v_org, 'otp_length', 6), 6)::int;
  v_code := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % (10 ^ v_len)::bigint)::text, v_len, '0');
  update otp_requests set locked = true where phone = v_phone and purpose = p_purpose and consumed_at is null and not locked;
  insert into otp_requests(org_id, phone, purpose, code_hash, expires_at, ip) values (v_org, v_phone, p_purpose, crypt(v_code, gen_salt('bf')), now() + make_interval(secs => v_ttl), p_ip);
  if v_org is not null then
    perform enqueue_sms(v_org, null, 'otp', v_phone, jsonb_build_object('code', v_code, 'minutes', (v_ttl / 60)::text));
  end if;
  return jsonb_build_object('ok', true, 'phone', v_phone, 'expires_in', v_ttl, 'known', v_org is not null,
                            'code', case when setting_text(v_org, 'otp_debug_echo', 'false') = 'true' then v_code end);
end $$;

create or replace function otp_check(p_phone text, p_purpose text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_phone text := normalize_gh_phone(p_phone); r otp_requests%rowtype;
begin
  select * into r from otp_requests where phone = v_phone and purpose = p_purpose and consumed_at is null order by created_at desc limit 1 for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'Request a new code'); end if;
  if r.locked then return jsonb_build_object('ok', false, 'error', 'Too many wrong attempts. Request a new code.', 'locked', true); end if;
  if r.expires_at < now() then return jsonb_build_object('ok', false, 'error', 'This code has expired. Request a new one.', 'expired', true); end if;
  if crypt(coalesce(p_code, ''), r.code_hash) <> r.code_hash then
    update otp_requests set attempts = attempts + 1, locked = attempts + 1 >= max_attempts where id = r.id;
    return jsonb_build_object('ok', false, 'error', case when r.attempts + 1 >= r.max_attempts then 'Too many wrong attempts. Request a new code.' else 'Incorrect code' end,
                              'attempts_left', greatest(r.max_attempts - r.attempts - 1, 0), 'locked', r.attempts + 1 >= r.max_attempts);
  end if;
  if r.org_id is null then return jsonb_build_object('ok', false, 'error', 'This number is not registered for portal access'); end if;
  update otp_requests set consumed_at = now() where id = r.id;
  return jsonb_build_object('ok', true, 'phone', v_phone, 'org_id', r.org_id);
end $$;

-- Which portal identities does a verified phone have? (service role)
create or replace function portal_identities_for_phone(p_phone text) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'customers', coalesce((select jsonb_agg(jsonb_build_object('customer_id', c.id, 'contact_id', cc.id, 'name', coalesce(cc.name, c.display_name), 'org_id', c.org_id))
      from customers c left join customer_contacts cc on cc.customer_id = c.id and normalize_gh_phone(cc.phone) = normalize_gh_phone(p_phone) and cc.portal_enabled
      where c.is_active and not c.is_walk_in and (normalize_gh_phone(c.phone) = normalize_gh_phone(p_phone) or cc.id is not null)), '[]'::jsonb),
    'drivers', coalesce((select jsonb_agg(jsonb_build_object('driver_id', id, 'name', full_name, 'org_id', org_id)) from drivers
      where normalize_gh_phone(phone) = normalize_gh_phone(p_phone) and status = 'active' and portal_enabled), '[]'::jsonb),
    'employees', coalesce((select jsonb_agg(jsonb_build_object('employee_id', id, 'name', full_name, 'org_id', org_id)) from employees
      where normalize_gh_phone(phone) = normalize_gh_phone(p_phone) and status = 'active' and portal_enabled), '[]'::jsonb));
$$;

-- ---------------------------------------------------------------- scheduled alert jobs (run by pg_cron)
create or replace function run_birthday_sms() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare r record; n integer := 0;
begin
  for r in select c.id, c.org_id, c.home_branch_id, c.phone, c.display_name from customers c
           where c.is_active and c.sms_opt_in and c.date_of_birth is not null
             and to_char(c.date_of_birth, 'MM-DD') = to_char(local_today(c.org_id), 'MM-DD')
             and not exists (select 1 from sms_queue q where q.related_type = 'birthday' and q.related_id = c.id and q.created_at > now() - interval '300 days') loop
    if enqueue_sms(r.org_id, r.home_branch_id, 'birthday', r.phone, jsonb_build_object('customer', r.display_name), 'birthday', r.id, r.id) is not null then n := n + 1; end if;
  end loop;
  for r in select e.id, e.org_id, e.branch_id, e.phone, e.first_name from employees e
           where e.status = 'active' and e.sms_opt_in and e.date_of_birth is not null
             and to_char(e.date_of_birth, 'MM-DD') = to_char(local_today(e.org_id), 'MM-DD')
             and not exists (select 1 from sms_queue q where q.related_type = 'birthday' and q.related_id = e.id and q.created_at > now() - interval '300 days') loop
    if enqueue_sms(r.org_id, r.branch_id, 'birthday_staff', r.phone, jsonb_build_object('name', r.first_name), 'birthday', r.id) is not null then n := n + 1; end if;
  end loop;
  return n;
end $$;

create or replace function run_payment_reminders() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare r record; n integer := 0; v_before integer; v_event text; v_days integer;
begin
  for r in select b.*, c.phone, c.display_name, i.public_token from v_invoice_balances b join customers c on c.id = b.customer_id
             join sales_invoices i on i.id = b.invoice_id
           where b.balance_due > 0 and not c.is_walk_in and b.voided_at is null loop
    v_before := setting_num(r.org_id, 'reminder_days_before', 3)::int;
    v_days := local_today(r.org_id) - r.due_date;
    v_event := case when v_days = -v_before then 'payment_reminder'
                    when v_days in (1, 7, 30) then 'payment_overdue' end;
    if v_event is null then continue; end if;
    if exists (select 1 from sms_queue where related_type = 'sales_invoice' and related_id = r.invoice_id and event = v_event and created_at::date = local_today(r.org_id)) then continue; end if;
    if enqueue_sms(r.org_id, r.branch_id, v_event, r.phone,
         jsonb_build_object('customer', r.display_name, 'doc_no', r.doc_no, 'amount', to_char(r.balance_due, 'FM999,999,990.00'),
                            'due_date', to_char(r.due_date, 'DD/MM/YYYY'), 'days', abs(v_days)::text,
                            'link', setting_text(r.org_id, 'app_base_url', '') || '/portal/pay/' || r.public_token),
         'sales_invoice', r.invoice_id, r.customer_id) is not null then n := n + 1; end if;
  end loop;
  return n;
end $$;

create or replace function run_cheque_due_alerts() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare r record; n integer := 0; v_phone text;
begin
  for r in select ch.*, c.display_name from cheques ch join customers c on c.id = ch.customer_id
           where ch.status in ('received', 'deposited') and ch.clearing_due_on <= local_today(ch.org_id)
             and ch.last_alerted_on is distinct from local_today(ch.org_id) for update of ch skip locked loop
    perform notify_permission(r.org_id, r.branch_id, 'cheques.manage', 'cheque.due',
      'Cheque ' || r.cheque_no || ' due for clearing', r.display_name || ' – GHS ' || to_char(r.amount, 'FM999,999,990.00') || ' (' || r.drawer_bank || ')',
      '/app/cheques/' || r.id);
    if setting_bool(r.org_id, 'cheque_alert_sms', false) then
      for v_phone in select distinct p.phone from profiles p join user_branches ub on ub.user_id = p.id
                     join user_roles ur on ur.user_id = p.id join role_permissions rp on rp.role_id = ur.role_id
                     where ub.branch_id = r.branch_id and p.is_active and p.phone is not null
                       and (ub.is_manager or rp.permission_code = 'cheques.manage') loop
        perform enqueue_sms(r.org_id, r.branch_id, 'cheque_due_staff', v_phone,
          jsonb_build_object('cheque_no', r.cheque_no, 'customer', r.display_name, 'amount', to_char(r.amount, 'FM999,999,990.00')), 'cheque', r.id);
      end loop;
    end if;
    update cheques set last_alerted_on = local_today(r.org_id) where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function run_expiry_alerts() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare r record; n integer := 0; v_phone text;
begin
  for r in
    select org_id, branch_id, 'Driver licence' as what, full_name as subject, licence_expiry as expires_on, '/app/fleet/drivers/' || id as link from drivers where status = 'active'
    union all select org_id, branch_id, 'Vehicle insurance', registration_no, insurance_expiry, '/app/fleet/vehicles/' || id from vehicles where is_active
    union all select org_id, branch_id, 'Roadworthy certificate', registration_no, roadworthy_expiry, '/app/fleet/vehicles/' || id from vehicles where is_active
    union all select vd.org_id, vd.branch_id, vd.doc_type, v.registration_no, vd.expires_on, '/app/fleet/vehicles/' || v.id from vehicle_documents vd join vehicles v on v.id = vd.vehicle_id
    union all select ed.org_id, ed.branch_id, ed.doc_type, e.full_name, ed.expires_on, '/app/hr/employees/' || e.id from employee_documents ed join employees e on e.id = ed.employee_id
    union all select ms.org_id, ms.branch_id, 'Service: ' || ms.name, v.registration_no, ms.next_due_on, '/app/fleet/vehicles/' || v.id
      from maintenance_schedules ms join vehicles v on v.id = ms.vehicle_id where ms.is_active
  loop
    if r.expires_on is null or (r.expires_on - local_today(r.org_id)) not in (30, 14, 7, 0) then continue; end if;
    perform notify_permission(r.org_id, r.branch_id, 'fleet.edit', 'document.expiring',
      r.what || ' – ' || r.subject || case when r.expires_on = local_today(r.org_id) then ' expires today' else ' expires in ' || (r.expires_on - local_today(r.org_id)) || ' days' end,
      'Expiry date ' || to_char(r.expires_on, 'DD/MM/YYYY'), r.link);
    for v_phone in select distinct p.phone from profiles p join user_roles ur on ur.user_id = p.id join roles ro on ro.id = ur.role_id
                   where p.org_id = r.org_id and p.is_active and p.phone is not null and ro.code = 'FLEET_MANAGER' loop
      perform enqueue_sms(r.org_id, r.branch_id, 'document_expiry', v_phone,
        jsonb_build_object('what', r.what, 'subject', r.subject, 'date', to_char(r.expires_on, 'DD/MM/YYYY'), 'days', (r.expires_on - local_today(r.org_id))::text));
    end loop;
    n := n + 1;
  end loop;
  -- km-based service due
  for r in select ms.*, v.registration_no, v.odometer_km from maintenance_schedules ms join vehicles v on v.id = ms.vehicle_id
           where ms.is_active and ms.next_due_km is not null and v.odometer_km >= ms.next_due_km - 500
             and ms.last_alerted_on is distinct from local_today(ms.org_id) loop
    perform notify_permission(r.org_id, r.branch_id, 'fleet.edit', 'service.due', 'Service due: ' || r.registration_no,
      r.name || ' at ' || r.next_due_km || ' km (now ' || r.odometer_km || ' km)', '/app/fleet/vehicles/' || r.vehicle_id);
    update maintenance_schedules set last_alerted_on = local_today(r.org_id) where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function run_crm_reminders() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare r record; n integer := 0;
begin
  for r in select a.*, l.name as lead_name from crm_activities a left join crm_leads l on l.id = a.lead_id
           where a.done_at is null and a.reminded_at is null and a.reminder_at <= now() for update of a skip locked loop
    perform notify_user(coalesce(r.assigned_to, r.created_by), 'crm.reminder', 'Follow-up: ' || r.subject, coalesce(r.lead_name, ''),
                        case when r.lead_id is not null then '/app/crm/leads/' || r.lead_id else '/app/customers/' || r.customer_id end, r.branch_id);
    update crm_activities set reminded_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Hubtel transactions that never got a callback (the Edge Function checks their status with Hubtel).
create or replace function hubtel_pending_for_check(p_minutes integer default 5, p_limit integer default 50) returns setof hubtel_transactions
language sql security definer set search_path = public, extensions as $$
  update hubtel_transactions set status_checks = status_checks + 1, last_checked_at = now(),
         status = case when created_at < now() - interval '24 hours' then 'expired' else status end
  where id in (select id from hubtel_transactions where status = 'pending' and created_at < now() - make_interval(mins => p_minutes)
               and (last_checked_at is null or last_checked_at < now() - make_interval(mins => p_minutes))
               order by created_at limit p_limit for update skip locked)
  returning *;
$$;
