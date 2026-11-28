-- 0003_helpers.sql
-- Identity/RLS helpers, settings, numbering, trigger functions and the generic approval engine.
set search_path to public, extensions;

-- ---------------------------------------------------------------- identity helpers
create or replace function auth_org_id() returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(
    (select org_id from profiles where id = auth.uid()),
    (select org_id from portal_identities where user_id = auth.uid())
  );
$$;

create or replace function has_permission(p_code text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (
    select 1
    from user_roles ur
    join role_permissions rp on rp.role_id = ur.role_id
    join profiles p on p.id = ur.user_id and p.is_active
    where ur.user_id = auth.uid()
      and (rp.permission_code = p_code or rp.permission_code = 'admin.all')
  );
$$;

create or replace function has_all_branches() returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select has_permission('branches.all');
$$;

create or replace function user_branch_ids() returns uuid[]
language sql stable security definer set search_path = public, extensions as $$
  select case
    when has_all_branches() then
      coalesce((select array_agg(id) from branches where org_id = auth_org_id()), '{}')
    else
      coalesce((select array_agg(branch_id) from user_branches where user_id = auth.uid()), '{}')
  end;
$$;

create or replace function can_access_branch(p_branch uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select p_branch is null or p_branch = any(user_branch_ids());
$$;

-- Standard staff row check used by every RLS policy.
create or replace function staff_row_ok(p_org uuid, p_branch uuid, p_perm text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select p_org = auth_org_id()
     and exists (select 1 from profiles where id = auth.uid() and is_active)
     and (p_branch is null or p_branch = any(user_branch_ids()))
     and (p_perm is null or has_permission(p_perm));
$$;

create or replace function auth_customer_id() returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select customer_id from portal_identities where user_id = auth.uid() and kind = 'customer';
$$;
create or replace function auth_driver_id() returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select driver_id from portal_identities where user_id = auth.uid() and kind = 'driver';
$$;
create or replace function auth_employee_id() returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(
    (select employee_id from portal_identities where user_id = auth.uid() and kind = 'employee'),
    (select employee_id from profiles where id = auth.uid())
  );
$$;

create or replace function require_permission(p_code text) returns void
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not has_permission(p_code) then
    raise exception 'Permission denied: % is required', p_code using errcode = '42501';
  end if;
end $$;

create or replace function require_branch(p_branch uuid) returns void
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not can_access_branch(p_branch) then
    raise exception 'Branch access denied' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------- settings
create or replace function get_setting(p_org uuid, p_key text, p_branch uuid default null) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(
    (select value from settings where org_id = p_org and branch_id = p_branch and key = p_key and p_branch is not null),
    (select value from settings where org_id = p_org and branch_id is null and key = p_key)
  );
$$;

create or replace function setting_num(p_org uuid, p_key text, p_default numeric, p_branch uuid default null) returns numeric
language sql stable as $$
  select coalesce((get_setting(p_org, p_key, p_branch) #>> '{}')::numeric, p_default);
$$;
create or replace function setting_bool(p_org uuid, p_key text, p_default boolean, p_branch uuid default null) returns boolean
language sql stable as $$
  select coalesce((get_setting(p_org, p_key, p_branch) #>> '{}')::boolean, p_default);
$$;
create or replace function setting_text(p_org uuid, p_key text, p_default text, p_branch uuid default null) returns text
language sql stable as $$
  select coalesce(get_setting(p_org, p_key, p_branch) #>> '{}', p_default);
$$;

create or replace function set_setting(p_key text, p_value jsonb, p_branch uuid default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_org uuid := auth_org_id();
begin
  perform require_permission('settings.edit');
  if p_branch is null then
    insert into settings(org_id, key, value, updated_by) values (v_org, p_key, p_value, auth.uid())
    on conflict (org_id, key) where branch_id is null do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  else
    insert into settings(org_id, branch_id, key, value, updated_by) values (v_org, p_branch, p_key, p_value, auth.uid())
    on conflict (org_id, branch_id, key) where branch_id is not null do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  end if;
  insert into audit_log(org_id, table_name, action, actor, new_values)
  values (v_org, 'settings', 'SET', auth.uid(), jsonb_build_object('key', p_key, 'value', p_value, 'branch_id', p_branch));
end $$;

create or replace function local_today(p_org uuid default null) returns date
language sql stable as $$
  select (now() at time zone coalesce((select timezone from organizations where id = p_org), 'Africa/Accra'))::date;
$$;

-- ---------------------------------------------------------------- numbering
create or replace function next_doc_number(p_org uuid, p_branch uuid, p_doc_type text, p_date date default null) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  s number_sequences%rowtype;
  v_year integer := extract(year from coalesce(p_date, local_today(p_org)))::integer;
  v_no bigint;
  v_code text;
begin
  select * into s from number_sequences
   where org_id = p_org and coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(p_branch, '00000000-0000-0000-0000-000000000000'::uuid)
     and doc_type = p_doc_type
   for update;
  if not found then
    select code into v_code from branches where id = p_branch;
    insert into number_sequences(org_id, branch_id, doc_type, prefix, year)
    values (p_org, p_branch, p_doc_type, coalesce(v_code || '-', '') || p_doc_type, v_year)
    returning * into s;
    -- lock the new row
    perform 1 from number_sequences where id = s.id for update;
  end if;
  if s.reset_yearly and s.include_year and coalesce(s.year, v_year) <> v_year then
    update number_sequences set year = v_year, next_no = 1 where id = s.id;
    s.next_no := 1;
  end if;
  v_no := s.next_no;
  update number_sequences set next_no = v_no + 1, year = v_year, updated_at = now() where id = s.id;
  return s.prefix || case when s.include_year then '-' || v_year::text else '' end || '-' || lpad(v_no::text, s.padding, '0');
end $$;

-- ---------------------------------------------------------------- trigger functions
create or replace function trg_set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  begin
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  exception when undefined_column then null;
  end;
  return new;
end $$;

create or replace function trg_audit() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_old jsonb; v_new jsonb; v_changed text[]; v_id uuid; v_org uuid;
begin
  if tg_op = 'DELETE' then v_old := to_jsonb(old); else v_new := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    select array_agg(k) into v_changed from jsonb_object_keys(v_new) k
      where k not in ('updated_at', 'updated_by') and (v_new -> k) is distinct from (v_old -> k);
    if v_changed is null then return new; end if;
  end if;
  v_id := nullif(coalesce(v_new ->> 'id', v_old ->> 'id'), '')::uuid;
  v_org := nullif(coalesce(v_new ->> 'org_id', v_old ->> 'org_id'), '')::uuid;
  insert into audit_log(org_id, table_name, record_id, action, actor, old_values, new_values, changed_fields)
  values (v_org, tg_table_name, v_id, tg_op, auth.uid(), v_old, v_new, v_changed);
  return coalesce(new, old);
exception when invalid_text_representation then
  return coalesce(new, old);
end $$;

-- Header immutability: posted rows may only change the columns listed in TG_ARGV.
create or replace function trg_block_posted_header() returns trigger
language plpgsql as $$
declare
  v_allowed text[] := coalesce(tg_argv::text[], '{}');
  v_old jsonb; v_new jsonb; k text;
begin
  if tg_op = 'DELETE' then
    if old.status::text <> 'draft' then
      raise exception '% %: only drafts can be deleted', tg_table_name, coalesce(to_jsonb(old) ->> 'doc_no', old.id::text) using errcode = '55000';
    end if;
    return old;
  end if;
  if old.status::text = 'posted' then
    v_old := to_jsonb(old); v_new := to_jsonb(new);
    foreach k in array v_allowed || array['updated_at', 'updated_by'] loop
      v_old := v_old - k; v_new := v_new - k;
    end loop;
    if v_old <> v_new then
      raise exception 'Posted document % is immutable; create a reversing document instead', coalesce(old.doc_no, old.id::text) using errcode = '55000';
    end if;
  elsif old.status::text = 'cancelled' and new.status::text <> 'cancelled' then
    raise exception 'Cancelled documents cannot be reopened' using errcode = '55000';
  end if;
  return new;
end $$;

-- Line immutability: TG_ARGV[0] = parent table, TG_ARGV[1] = fk column.
create or replace function trg_block_posted_lines() returns trigger
language plpgsql as $$
declare v_status text; v_parent uuid;
begin
  v_parent := (to_jsonb(coalesce(new, old)) ->> tg_argv[1])::uuid;
  execute format('select status::text from %I where id = $1', tg_argv[0]) into v_status using v_parent;
  if v_status in ('posted', 'cancelled') and current_setting('inventorypro.posting', true) is distinct from 'on' then
    raise exception 'Lines of a % document cannot be changed', v_status using errcode = '55000';
  end if;
  if v_status = 'validated' and current_setting('inventorypro.posting', true) is distinct from 'on' then
    raise exception 'Validated documents are locked for editing; cancel or post them' using errcode = '55000';
  end if;
  return coalesce(new, old);
end $$;

create or replace function trg_block_all_changes() returns trigger
language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '55000';
end $$;

-- Posting functions carry "SET inventorypro.posting = on" (applied in 0099_privileges.sql), so the flag is on only while
-- such a function runs and is restored when it returns. begin_posting() asserts that the flag is set.
create or replace function begin_posting() returns void
language plpgsql as $$
begin
  if current_setting('inventorypro.posting', true) is distinct from 'on' then
    raise exception 'Internal error: posting function is missing SET inventorypro.posting = on';
  end if;
end $$;

-- ---------------------------------------------------------------- notifications
create or replace function notify_user(p_user uuid, p_event text, p_title text, p_body text, p_link text, p_branch uuid default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_org uuid;
begin
  select org_id into v_org from profiles where id = p_user;
  if v_org is null then return; end if;
  if exists (select 1 from notification_prefs where user_id = p_user and event = p_event and not in_app) then return; end if;
  insert into notifications(org_id, branch_id, user_id, event, title, body, link)
  values (v_org, p_branch, p_user, p_event, p_title, p_body, p_link);
end $$;

-- Notify every active user who holds p_perm and can see p_branch.
create or replace function notify_permission(p_org uuid, p_branch uuid, p_perm text, p_event text, p_title text, p_body text, p_link text) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare r record; n integer := 0;
begin
  for r in
    select distinct p.id
    from profiles p
    join user_roles ur on ur.user_id = p.id
    join role_permissions rp on rp.role_id = ur.role_id
    where p.org_id = p_org and p.is_active
      and rp.permission_code in (p_perm, 'admin.all')
      and (p_branch is null
           or exists (select 1 from user_branches ub where ub.user_id = p.id and ub.branch_id = p_branch)
           or exists (select 1 from user_roles ur2 join role_permissions rp2 on rp2.role_id = ur2.role_id
                      where ur2.user_id = p.id and rp2.permission_code = 'branches.all'))
  loop
    perform notify_user(r.id, p_event, p_title, p_body, p_link, p_branch);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function mark_notifications_read(p_ids uuid[] default null) returns void
language sql security definer set search_path = public, extensions as $$
  update notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any(p_ids));
$$;

-- ---------------------------------------------------------------- approval engine
-- Returns {"required": false} when posting may proceed, or {"required": true, "approval_id": ...}.
create or replace function approval_check(
  p_org uuid, p_branch uuid, p_rule text, p_doc_type text, p_doc_id uuid, p_amount numeric,
  p_doc_no text default null, p_details jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  r approval_rules%rowtype;
  a approvals%rowtype;
begin
  select * into r from approval_rules where org_id = p_org and code = p_rule;
  if not found or not r.is_active or coalesce(p_amount, 0) < r.threshold then
    return jsonb_build_object('required', false);
  end if;

  select * into a from approvals
   where doc_type = p_doc_type and doc_id = p_doc_id and rule_code = p_rule and status = 'approved'
     and coalesce(amount, 0) >= coalesce(p_amount, 0)
   order by decided_at desc limit 1;
  if found then return jsonb_build_object('required', false, 'approval_id', a.id); end if;

  -- An authorised approver acting directly satisfies the rule; the self-approval is still logged.
  if has_permission(r.approver_permission) then
    insert into approvals(org_id, branch_id, rule_code, doc_type, doc_id, doc_no, amount, details, status,
                          requested_by, decided_by, decided_at, decision_comment)
    values (p_org, p_branch, p_rule, p_doc_type, p_doc_id, p_doc_no, p_amount, p_details, 'approved',
            auth.uid(), auth.uid(), now(), 'Authorised by approver acting directly')
    returning * into a;
    insert into approval_log(approval_id, org_id, action, actor, comment) values (a.id, p_org, 'self_approved', auth.uid(), null);
    return jsonb_build_object('required', false, 'approval_id', a.id);
  end if;

  select * into a from approvals
   where doc_type = p_doc_type and doc_id = p_doc_id and rule_code = p_rule and status = 'pending' limit 1;
  if not found then
    insert into approvals(org_id, branch_id, rule_code, doc_type, doc_id, doc_no, amount, details, requested_by)
    values (p_org, p_branch, p_rule, p_doc_type, p_doc_id, p_doc_no, p_amount, p_details, auth.uid())
    returning * into a;
    insert into approval_log(approval_id, org_id, action, actor) values (a.id, p_org, 'requested', auth.uid());
    perform notify_permission(p_org, p_branch, r.approver_permission, 'approval.requested',
      'Approval needed: ' || r.description,
      coalesce(p_doc_no, p_doc_type) || ' – GHS ' || to_char(coalesce(p_amount, 0), 'FM999,999,999,990.00'),
      '/app/approvals/' || a.id);
  end if;
  return jsonb_build_object('required', true, 'approval_id', a.id, 'rule', p_rule, 'message', r.description || ' requires approval');
end $$;

create or replace function decide_approval(p_id uuid, p_approve boolean, p_comment text default null) returns approvals
language plpgsql security definer set search_path = public, extensions as $$
declare a approvals%rowtype; r approval_rules%rowtype;
begin
  select * into a from approvals where id = p_id for update;
  if not found or a.org_id <> auth_org_id() then raise exception 'Approval not found'; end if;
  if a.status <> 'pending' then raise exception 'Approval already %', a.status; end if;
  select * into r from approval_rules where org_id = a.org_id and code = a.rule_code;
  perform require_permission(r.approver_permission);
  perform require_branch(a.branch_id);
  if a.requested_by = auth.uid() then
    raise exception 'You cannot approve your own request' using errcode = '42501';
  end if;
  if not p_approve and coalesce(trim(p_comment), '') = '' then
    raise exception 'A comment is required when rejecting';
  end if;
  update approvals set status = case when p_approve then 'approved'::approval_status else 'rejected'::approval_status end,
         decided_by = auth.uid(), decided_at = now(), decision_comment = p_comment
   where id = p_id returning * into a;
  insert into approval_log(approval_id, org_id, action, actor, comment)
  values (a.id, a.org_id, case when p_approve then 'approved' else 'rejected' end, auth.uid(), p_comment);
  if a.requested_by is not null then
    perform notify_user(a.requested_by, 'approval.decided',
      'Request ' || case when p_approve then 'approved' else 'rejected' end || ': ' || coalesce(a.doc_no, a.doc_type),
      p_comment, '/app/approvals/' || a.id, a.branch_id);
  end if;
  return a;
end $$;

-- Haversine distance in metres (geofence checks).
create or replace function distance_m(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric) returns numeric
language sql immutable as $$
  select (6371000 * 2 * asin(sqrt(
    power(sin(radians((lat2 - lat1)::float8) / 2), 2) +
    cos(radians(lat1::float8)) * cos(radians(lat2::float8)) * power(sin(radians((lng2 - lng1)::float8) / 2), 2)
  )))::numeric(12,1);
$$;

-- Normalise Ghana phone numbers to 233XXXXXXXXX. Returns null when not a valid mobile number.
create or replace function normalize_gh_phone(p text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if d like '00233%' then d := substr(d, 3); end if;
  if length(d) = 10 and d like '0%' then d := '233' || substr(d, 2); end if;
  if length(d) = 9 then d := '233' || d; end if;
  if d ~ '^233[0-9]{9}$' then return d; end if;
  return null;
end $$;
