-- 0014_crm_tickets.sql
-- CRM pipeline (configurable stages, activities, conversion), support tickets with SLA, surveys, portal change requests.
set search_path to public, extensions;

create table crm_stages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  name text not null,
  sort_order integer not null,
  probability numeric(9,4),
  is_won boolean not null default false,
  is_lost boolean not null default false,
  color text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (not (is_won and is_lost))
);
create index crm_stages_org on crm_stages(org_id, sort_order);

create table crm_leads (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  name text not null,
  company text,
  phone text,
  email text,
  source text not null default 'walk_in' check (source in ('walk_in', 'referral', 'social_media', 'website', 'call', 'event', 'other')),
  interest text,
  product_ids uuid[] not null default '{}',
  estimated_value numeric(18,2) not null default 0,
  probability numeric(9,4),
  expected_close_date date,
  owner_id uuid references profiles(id),
  tags text[] not null default '{}',
  next_follow_up date,
  stage_id uuid not null references crm_stages(id),
  sort_order integer not null default 0,
  lost_reason text,
  won_at timestamptz,
  lost_at timestamptz,
  customer_id uuid references customers(id),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index crm_leads_branch on crm_leads(branch_id, stage_id);
create index crm_leads_owner on crm_leads(owner_id);
create index crm_leads_stage on crm_leads(stage_id);
create index crm_leads_customer on crm_leads(customer_id);
create index crm_leads_phone on crm_leads(phone);
alter table proformas add constraint proformas_lead_fk foreign key (crm_lead_id) references crm_leads(id);

create table crm_stage_history (
  id bigserial primary key,
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  lead_id uuid not null references crm_leads(id) on delete cascade,
  from_stage_id uuid references crm_stages(id),
  to_stage_id uuid not null references crm_stages(id),
  reason text,
  at timestamptz not null default now(),
  actor uuid
);
create index crm_stage_history_lead on crm_stage_history(lead_id);

create table crm_activities (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  lead_id uuid references crm_leads(id) on delete cascade,
  customer_id uuid references customers(id),
  kind text not null check (kind in ('call', 'meeting', 'note', 'sms', 'task', 'email', 'stage_change')),
  subject text not null,
  body text,
  due_at timestamptz,
  reminder_at timestamptz,
  done_at timestamptz,
  assigned_to uuid references profiles(id),
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (lead_id is not null or customer_id is not null)
);
create index crm_activities_lead on crm_activities(lead_id, created_at);
create index crm_activities_customer on crm_activities(customer_id, created_at);
create index crm_activities_due on crm_activities(reminder_at) where done_at is null;

create or replace function move_lead(p_lead uuid, p_stage uuid, p_sort integer default 0, p_reason text default null) returns crm_leads
language plpgsql security definer set search_path = public, extensions as $$
declare l crm_leads%rowtype; s crm_stages%rowtype;
begin
  select * into l from crm_leads where id = p_lead and org_id = auth_org_id() for update;
  if not found then raise exception 'Lead not found'; end if;
  perform require_permission('crm.edit');
  perform require_branch(l.branch_id);
  select * into s from crm_stages where id = p_stage and org_id = l.org_id;
  if not found then raise exception 'Stage not found'; end if;
  if s.is_lost and coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required when marking a lead Lost'; end if;
  if l.stage_id <> p_stage then
    insert into crm_stage_history(org_id, branch_id, lead_id, from_stage_id, to_stage_id, reason, actor)
    values (l.org_id, l.branch_id, l.id, l.stage_id, p_stage, p_reason, auth.uid());
    insert into crm_activities(org_id, branch_id, lead_id, kind, subject, body, done_at, created_by)
    values (l.org_id, l.branch_id, l.id, 'stage_change', 'Moved to ' || s.name, p_reason, now(), auth.uid());
  end if;
  update crm_leads set stage_id = p_stage, sort_order = coalesce(p_sort, 0),
         probability = coalesce(s.probability, probability),
         lost_reason = case when s.is_lost then p_reason else null end,
         lost_at = case when s.is_lost then now() else null end,
         won_at = case when s.is_won then coalesce(won_at, now()) else null end
   where id = p_lead returning * into l;
  return l;
end $$;

-- Won lead → customer record (no re-typing). Returns the customer id.
create or replace function convert_lead(p_lead uuid, p_tier uuid default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare l crm_leads%rowtype; v_cust uuid; v_tier uuid; v_won uuid;
begin
  select * into l from crm_leads where id = p_lead and org_id = auth_org_id() for update;
  if not found then raise exception 'Lead not found'; end if;
  perform require_permission('customers.edit');
  if l.customer_id is not null then return l.customer_id; end if;
  v_tier := coalesce(p_tier, (select id from price_tiers where org_id = l.org_id and code = 'GENERAL'));
  insert into customers(org_id, code, customer_type, first_name, last_name, trading_name, phone, email, price_tier_id, home_branch_id,
                        sales_rep_id, tags, payment_terms_id, created_by)
  values (l.org_id, next_doc_number(l.org_id, null, 'CUS'), (case when coalesce(l.company, '') <> '' then 'business' else 'individual' end)::customer_type,
          split_part(l.name, ' ', 1), nullif(substr(l.name, length(split_part(l.name, ' ', 1)) + 2), ''), nullif(l.company, ''),
          l.phone, l.email, v_tier, l.branch_id, l.owner_id, l.tags,
          (select id from payment_terms where org_id = l.org_id and code = 'CASH'), auth.uid())
  returning id into v_cust;
  if coalesce(l.company, '') <> '' then
    insert into customer_contacts(org_id, customer_id, name, phone, email, is_primary) values (l.org_id, v_cust, l.name, l.phone, l.email, true);
  end if;
  select id into v_won from crm_stages where org_id = l.org_id and is_won order by sort_order limit 1;
  update crm_leads set customer_id = v_cust where id = p_lead;
  if v_won is not null and l.stage_id <> v_won then perform move_lead(p_lead, v_won, 0, 'Converted to customer'); end if;
  update crm_activities set customer_id = v_cust where lead_id = p_lead;
  return v_cust;
end $$;

-- ---------------------------------------------------------------- tickets
create table ticket_sla_policies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  priority ticket_priority not null,
  first_response_hours numeric(9,2) not null,
  resolution_hours numeric(9,2) not null,
  unique (org_id, priority)
);

create table tickets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  customer_id uuid not null references customers(id),
  contact_id uuid references customer_contacts(id),
  category text not null check (category in ('billing', 'delivery', 'product_issue', 'warranty', 'other')),
  priority ticket_priority not null default 'normal',
  subject text not null,
  description text not null,
  invoice_id uuid references sales_invoices(id),
  serial_no text,
  job_id uuid references job_orders(id),
  assignee_id uuid references profiles(id),
  status ticket_status not null default 'open',
  source text not null default 'staff' check (source in ('portal', 'staff', 'sms')),
  first_response_due timestamptz,
  resolution_due timestamptz,
  first_response_at timestamptz,
  resolved_at timestamptz,
  closed_at timestamptz,
  escalated_at timestamptz,
  rating integer check (rating between 1 and 5),
  rating_comment text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index tickets_branch_status on tickets(branch_id, status);
create index tickets_customer on tickets(customer_id);
create index tickets_assignee on tickets(assignee_id);

create table ticket_messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  ticket_id uuid not null references tickets(id) on delete cascade,
  author_user uuid,
  author_customer uuid references customers(id),
  body text not null,
  is_internal boolean not null default false,
  attachment_paths text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index ticket_messages_ticket on ticket_messages(ticket_id, created_at);

create or replace function create_ticket(p jsonb) returns tickets
language plpgsql security definer set search_path = public, extensions as $$
declare t tickets%rowtype; v_cust uuid; v_org uuid; v_branch uuid; v_sla ticket_sla_policies%rowtype; v_assignee uuid; v_prio ticket_priority;
begin
  if auth_customer_id() is not null then
    v_cust := auth_customer_id();
    select org_id, coalesce(home_branch_id, (select id from branches b where b.org_id = c.org_id order by code limit 1)) into v_org, v_branch
      from customers c where id = v_cust;
    if nullif(p ->> 'invoice_id', '') is not null and not exists (select 1 from sales_invoices where id = (p ->> 'invoice_id')::uuid and customer_id = v_cust) then
      raise exception 'Invoice not found';
    end if;
    v_branch := coalesce((select branch_id from sales_invoices where id = nullif(p ->> 'invoice_id', '')::uuid), v_branch);
    v_prio := 'normal';
  else
    perform require_permission('tickets.edit');
    v_org := auth_org_id(); v_cust := (p ->> 'customer_id')::uuid; v_branch := (p ->> 'branch_id')::uuid;
    perform require_branch(v_branch);
    v_prio := coalesce((p ->> 'priority')::ticket_priority, 'normal');
  end if;
  select * into v_sla from ticket_sla_policies where org_id = v_org and priority = v_prio;
  -- default assignee: a manager of the branch
  select ub.user_id into v_assignee from user_branches ub join profiles pr on pr.id = ub.user_id and pr.is_active
   where ub.branch_id = v_branch and ub.is_manager order by ub.user_id limit 1;
  insert into tickets(org_id, branch_id, doc_no, customer_id, contact_id, category, priority, subject, description, invoice_id, serial_no, job_id,
                      assignee_id, source, first_response_due, resolution_due, created_by)
  values (v_org, v_branch, next_doc_number(v_org, v_branch, 'TKT'), v_cust, nullif(p ->> 'contact_id', '')::uuid, p ->> 'category', v_prio,
          p ->> 'subject', p ->> 'description', nullif(p ->> 'invoice_id', '')::uuid, nullif(p ->> 'serial_no', ''), nullif(p ->> 'job_id', '')::uuid,
          coalesce(nullif(p ->> 'assignee_id', '')::uuid, v_assignee),
          case when auth_customer_id() is not null then 'portal' else coalesce(p ->> 'source', 'staff') end,
          now() + make_interval(mins => (coalesce(v_sla.first_response_hours, 8) * 60)::integer),
          now() + make_interval(mins => (coalesce(v_sla.resolution_hours, 72) * 60)::integer), auth.uid())
  returning * into t;
  insert into ticket_messages(org_id, branch_id, ticket_id, author_user, author_customer, body, attachment_paths)
  values (v_org, v_branch, t.id, case when auth_customer_id() is null then auth.uid() end, case when auth_customer_id() is not null then v_cust end,
          t.description, coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'attachment_paths') x), '{}'));
  perform notify_permission(v_org, v_branch, 'tickets.respond', 'ticket.created', 'New ticket ' || t.doc_no || ': ' || t.subject,
    (select display_name from customers where id = v_cust), '/app/tickets/' || t.id);
  return t;
end $$;

create or replace function reply_ticket(p_ticket uuid, p_body text, p_internal boolean default false, p_attachments text[] default '{}') returns ticket_messages
language plpgsql security definer set search_path = public, extensions as $$
declare t tickets%rowtype; m ticket_messages%rowtype; c customers%rowtype; v_is_customer boolean := auth_customer_id() is not null;
begin
  select * into t from tickets where id = p_ticket for update;
  if not found then raise exception 'Ticket not found'; end if;
  if v_is_customer then
    if t.customer_id <> auth_customer_id() then raise exception 'Ticket not found'; end if;
    if p_internal then raise exception 'Not allowed'; end if;
  else
    if t.org_id <> auth_org_id() then raise exception 'Ticket not found'; end if;
    perform require_permission('tickets.respond');
    perform require_branch(t.branch_id);
  end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Message is empty'; end if;
  insert into ticket_messages(org_id, branch_id, ticket_id, author_user, author_customer, body, is_internal, attachment_paths)
  values (t.org_id, t.branch_id, t.id, case when not v_is_customer then auth.uid() end, case when v_is_customer then t.customer_id end,
          p_body, coalesce(p_internal, false), coalesce(p_attachments, '{}'))
  returning * into m;
  if not v_is_customer and not p_internal then
    update tickets set first_response_at = coalesce(first_response_at, now()),
           status = case when status in ('open', 'in_progress') then 'awaiting_customer'::ticket_status else status end where id = t.id;
    select * into c from customers where id = t.customer_id;
    perform enqueue_sms(t.org_id, t.branch_id, 'ticket_reply', coalesce((select phone from customer_contacts where id = t.contact_id), c.phone),
      jsonb_build_object('customer', c.display_name, 'doc_no', t.doc_no, 'link', setting_text(t.org_id, 'app_base_url', '') || '/portal/tickets/' || t.id),
      'ticket', t.id, c.id);
  elsif v_is_customer then
    update tickets set status = case when status in ('awaiting_customer', 'resolved') then 'in_progress'::ticket_status else status end where id = t.id;
    if t.assignee_id is not null then
      perform notify_user(t.assignee_id, 'ticket.customer_reply', 'Customer replied on ' || t.doc_no, left(p_body, 140), '/app/tickets/' || t.id, t.branch_id);
    end if;
  end if;
  return m;
end $$;

create or replace function set_ticket_status(p_ticket uuid, p_status ticket_status) returns tickets
language plpgsql security definer set search_path = public, extensions as $$
declare t tickets%rowtype;
begin
  select * into t from tickets where id = p_ticket and org_id = auth_org_id() for update;
  if not found then raise exception 'Ticket not found'; end if;
  perform require_permission('tickets.respond');
  perform require_branch(t.branch_id);
  update tickets set status = p_status,
         resolved_at = case when p_status = 'resolved' then coalesce(resolved_at, now()) when p_status in ('open', 'in_progress') then null else resolved_at end,
         closed_at = case when p_status = 'closed' then now() else null end
   where id = p_ticket returning * into t;
  return t;
end $$;

create or replace function rate_ticket(p_ticket uuid, p_rating integer, p_comment text) returns tickets
language plpgsql security definer set search_path = public, extensions as $$
declare t tickets%rowtype;
begin
  select * into t from tickets where id = p_ticket and customer_id = auth_customer_id() for update;
  if not found then raise exception 'Ticket not found'; end if;
  if t.status not in ('resolved', 'closed') then raise exception 'You can rate a ticket once it is resolved'; end if;
  update tickets set rating = p_rating, rating_comment = p_comment, status = 'closed', closed_at = coalesce(closed_at, now()) where id = p_ticket returning * into t;
  return t;
end $$;

create or replace function escalate_overdue_tickets() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare t record; n integer := 0;
begin
  for t in select * from tickets where escalated_at is null and status not in ('resolved', 'closed')
            and ((first_response_at is null and first_response_due < now()) or resolution_due < now()) for update skip locked loop
    update tickets set escalated_at = now() where id = t.id;
    perform notify_permission(t.org_id, null, 'reports.director', 'ticket.sla_breached', 'SLA breached: ' || t.doc_no, t.subject, '/app/tickets/' || t.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- surveys
create table surveys (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  name text not null,
  intro text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table survey_questions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  survey_id uuid not null references surveys(id) on delete cascade,
  sort_order integer not null,
  question text not null,
  kind text not null check (kind in ('scale_5', 'yes_no', 'text', 'choice')),
  options text[] not null default '{}'
);
create index survey_questions_survey on survey_questions(survey_id, sort_order);

create or replace function trg_survey_question_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from survey_questions where survey_id = new.survey_id) > 5 then
    raise exception 'A survey can have at most 5 questions besides the NPS score';
  end if;
  return new;
end $$;
create trigger survey_questions_limit after insert on survey_questions for each row execute function trg_survey_question_limit();

create table survey_invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  survey_id uuid not null references surveys(id),
  customer_id uuid not null references customers(id),
  token text not null unique default encode(gen_random_bytes(16), 'hex'),
  sent_at timestamptz,
  responded_at timestamptz,
  expires_at timestamptz not null default now() + interval '30 days'
);
create index survey_invitations_customer on survey_invitations(customer_id);

create table survey_responses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  survey_id uuid not null references surveys(id),
  customer_id uuid not null references customers(id),
  invitation_id uuid references survey_invitations(id),
  nps integer not null check (nps between 0 and 10),
  answers jsonb not null default '{}'::jsonb,
  comment text,
  created_at timestamptz not null default now()
);
create index survey_responses_survey on survey_responses(survey_id, created_at);
create index survey_responses_customer on survey_responses(customer_id);

create or replace function send_survey(p_survey uuid, p_customers uuid[]) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare c customers%rowtype; i survey_invitations%rowtype; n integer := 0; s surveys%rowtype;
begin
  perform require_permission('sms.campaigns');
  select * into s from surveys where id = p_survey and org_id = auth_org_id();
  if not found then raise exception 'Survey not found'; end if;
  for c in select * from customers where id = any(p_customers) and org_id = s.org_id and sms_opt_in and not is_walk_in and phone is not null loop
    insert into survey_invitations(org_id, branch_id, survey_id, customer_id, sent_at) values (s.org_id, c.home_branch_id, s.id, c.id, now()) returning * into i;
    perform enqueue_sms(s.org_id, c.home_branch_id, 'survey', c.phone,
      jsonb_build_object('customer', c.display_name, 'link', setting_text(s.org_id, 'app_base_url', '') || '/s/' || i.token), 'survey', s.id, c.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Public (anon) survey endpoints — protected by the unguessable invitation token.
create or replace function survey_by_token(p_token text) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('survey', jsonb_build_object('name', s.name, 'intro', s.intro),
           'company', (select coalesce(trading_name, legal_name) from organizations where id = s.org_id),
           'customer', (select display_name from customers where id = i.customer_id),
           'responded', i.responded_at is not null,
           'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'kind', q.kind, 'options', q.options) order by q.sort_order)
                                  from survey_questions q where q.survey_id = s.id), '[]'::jsonb))
  from survey_invitations i join surveys s on s.id = i.survey_id
  where i.token = p_token and i.expires_at > now();
$$;

create or replace function submit_survey(p_token text, p_nps integer, p_answers jsonb, p_comment text default null) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare i survey_invitations%rowtype;
begin
  select * into i from survey_invitations where token = p_token for update;
  if not found or i.expires_at < now() then raise exception 'This survey link has expired'; end if;
  if i.responded_at is not null then raise exception 'You have already answered this survey. Thank you!'; end if;
  if p_nps is null or p_nps < 0 or p_nps > 10 then raise exception 'Choose a score from 0 to 10'; end if;
  insert into survey_responses(org_id, branch_id, survey_id, customer_id, invitation_id, nps, answers, comment)
  values (i.org_id, i.branch_id, i.survey_id, i.customer_id, i.id, p_nps, coalesce(p_answers, '{}'::jsonb), p_comment);
  update survey_invitations set responded_at = now() where id = i.id;
  return true;
end $$;

-- ---------------------------------------------------------------- portal profile change requests
create table profile_change_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  customer_id uuid not null references customers(id),
  contact_id uuid references customer_contacts(id),
  changes jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid,
  decided_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);
create index profile_change_requests_customer on profile_change_requests(customer_id, status);

create or replace function request_profile_change(p_changes jsonb) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_cust uuid := auth_customer_id(); k text;
begin
  if v_cust is null then raise exception 'Portal customers only'; end if;
  for k in select jsonb_object_keys(p_changes) loop
    if k not in ('phone', 'phone2', 'email', 'address', 'digital_address', 'delivery_address', 'billing_address', 'sms_opt_in') then
      raise exception 'Field % cannot be changed from the portal', k;
    end if;
  end loop;
  insert into profile_change_requests(org_id, customer_id, contact_id, changes)
  values ((select org_id from customers where id = v_cust), v_cust, (select contact_id from portal_identities where user_id = auth.uid()), p_changes)
  returning id into v_id;
  return v_id;
end $$;

create or replace function decide_profile_change(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare r profile_change_requests%rowtype;
begin
  perform require_permission('customers.edit');
  select * into r from profile_change_requests where id = p_id and org_id = auth_org_id() for update;
  if not found or r.status <> 'pending' then raise exception 'Request not found or already decided'; end if;
  if p_approve then
    update customers set
      phone = coalesce(r.changes ->> 'phone', phone), phone2 = coalesce(r.changes ->> 'phone2', phone2), email = coalesce(r.changes ->> 'email', email),
      address = coalesce(r.changes ->> 'address', address), digital_address = coalesce(r.changes ->> 'digital_address', digital_address),
      delivery_address = coalesce(r.changes ->> 'delivery_address', delivery_address), billing_address = coalesce(r.changes ->> 'billing_address', billing_address),
      sms_opt_in = coalesce((r.changes ->> 'sms_opt_in')::boolean, sms_opt_in)
    where id = r.customer_id;
  end if;
  update profile_change_requests set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(), note = p_note where id = p_id;
end $$;
