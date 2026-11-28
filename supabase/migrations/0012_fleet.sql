-- 0012_fleet.sql
-- Vehicles, drivers, rate cards, job orders, tokenised waybills, proof of delivery, payouts, fuel, maintenance.
set search_path to public, extensions;

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  registration_no text not null,
  make text,
  model text,
  vehicle_type text not null check (vehicle_type in ('truck', 'van', 'pickup', 'motorbike', 'car', 'other')),
  capacity_kg numeric(18,3),
  capacity_m3 numeric(18,3),
  chassis_no text,
  odometer_km numeric(18,1) not null default 0,
  fuel_norm_km_per_l numeric(9,4),
  insurance_expiry date,
  roadworthy_expiry date,
  status vehicle_status not null default 'available',
  current_issue_id uuid,
  photo_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, registration_no)
);
create index vehicles_branch on vehicles(branch_id);

create table vehicle_documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  doc_type text not null,
  doc_no text,
  issued_on date,
  expires_on date,
  file_path text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index vehicle_documents_vehicle on vehicle_documents(vehicle_id);

create table drivers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  employee_id uuid,                                  -- FK added in 0013
  full_name text not null,
  phone text not null,
  licence_no text not null,
  licence_class text,
  licence_issued_on date,
  licence_expiry date not null,
  licence_scan_path text,
  emergency_contact_name text,
  emergency_contact_phone text,
  assigned_vehicle_id uuid references vehicles(id),
  status text not null default 'active' check (status in ('active', 'suspended', 'inactive')),
  portal_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, licence_no)
);
create index drivers_branch on drivers(branch_id);
create index drivers_phone on drivers(phone);
create index drivers_vehicle on drivers(assigned_vehicle_id);

create table rate_cards (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),           -- null = all branches
  name text not null,
  job_type job_type,
  origin_zone text,
  dest_zone text,
  min_km numeric(9,1),
  max_km numeric(9,1),
  vehicle_type text,
  driver_amount numeric(18,2) not null check (driver_amount >= 0),
  customer_charge numeric(18,2) not null default 0,
  effective_from date not null default current_date,
  effective_to date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index rate_cards_lookup on rate_cards(org_id, job_type, effective_from);

create table job_orders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  job_type job_type not null,
  requested_by uuid references profiles(id),
  driver_id uuid references drivers(id),
  vehicle_id uuid references vehicles(id),
  origin text,
  destination text,
  origin_zone text,
  dest_zone text,
  distance_km numeric(9,1),
  customer_id uuid references customers(id),
  contact_name text,
  contact_phone text,
  scheduled_at timestamptz,
  invoice_id uuid references sales_invoices(id),
  transfer_id uuid references stock_documents(id),
  po_id uuid references purchase_orders(id),
  grn_id uuid references grns(id),
  online_order_id uuid references online_orders(id),
  rate_card_id uuid references rate_cards(id),
  driver_amount numeric(18,2),
  amount_overridden boolean not null default false,
  override_reason text,
  customer_charge numeric(18,2) not null default 0,
  fuel_allocated_l numeric(9,2),
  instructions text,
  status job_status not null default 'draft',
  assigned_at timestamptz,
  accepted_at timestamptz,
  started_at timestamptz,
  delivered_at timestamptz,
  verified_at timestamptz,
  verified_by uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index job_orders_branch_date on job_orders(branch_id, scheduled_at);
create index job_orders_driver on job_orders(driver_id, status);
create index job_orders_vehicle on job_orders(vehicle_id);
create index job_orders_status on job_orders(status);
create index job_orders_invoice on job_orders(invoice_id);
create index job_orders_transfer on job_orders(transfer_id);
alter table stock_documents add constraint stock_documents_job_fk foreign key (job_order_id) references job_orders(id);
alter table online_orders add constraint online_orders_job_fk foreign key (job_order_id) references job_orders(id);
alter table delivery_notes add constraint delivery_notes_job_fk foreign key (job_order_id) references job_orders(id);

create table job_order_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  job_id uuid not null references job_orders(id) on delete cascade,
  product_id uuid references products(id),
  description text not null,
  qty numeric(18,3) not null default 1
);
create index job_order_items_job on job_order_items(job_id);

create table waybills (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  job_id uuid not null references job_orders(id) on delete cascade,
  doc_no text not null,
  token_hash text not null,
  token_expires_at timestamptz not null,
  opened_at timestamptz,
  driver_accepted_at timestamptz,
  signed_pdf_path text,
  created_at timestamptz not null default now()
);
create unique index waybills_token on waybills(token_hash);
create index waybills_job on waybills(job_id);

create table proof_of_delivery (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  job_id uuid not null references job_orders(id) on delete cascade,
  recipient_name text not null,
  recipient_phone text,
  signature_path text,
  photo_paths text[] not null default '{}',
  gps_lat numeric(10,7),
  gps_lng numeric(10,7),
  captured_at timestamptz not null default now(),
  notes text
);
create index proof_of_delivery_job on proof_of_delivery(job_id);

create table driver_payouts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  period_start date not null,
  period_end date not null,
  status doc_status not null default 'draft',
  gross_total numeric(18,2) not null default 0,
  deductions_total numeric(18,2) not null default 0,
  net_total numeric(18,2) not null default 0,
  journal_id uuid references journals(id),
  paid_at timestamptz,
  paid_method payment_method,
  paid_account_id uuid references bank_accounts(id),
  pay_journal_id uuid references journals(id),
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index driver_payouts_branch on driver_payouts(branch_id, period_end);
create trigger driver_payouts_immutable before update or delete on driver_payouts
  for each row execute function trg_block_posted_header('paid_at', 'paid_method', 'paid_account_id', 'pay_journal_id');

create table driver_payout_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  payout_id uuid not null references driver_payouts(id) on delete cascade,
  driver_id uuid not null references drivers(id),
  jobs_count integer not null,
  gross numeric(18,2) not null,
  deductions numeric(18,2) not null default 0,
  net numeric(18,2) not null,
  jobs jsonb not null default '[]'::jsonb
);
create index driver_payout_lines_payout on driver_payout_lines(payout_id);
create index driver_payout_lines_driver on driver_payout_lines(driver_id);

create table driver_earnings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  driver_id uuid not null references drivers(id),
  job_id uuid references job_orders(id),
  kind text not null check (kind in ('earning', 'advance', 'penalty', 'adjustment')),
  amount numeric(18,2) not null,          -- earnings positive, deductions negative
  earned_on date not null,
  description text,
  payout_id uuid references driver_payouts(id),
  created_at timestamptz not null default now(),
  created_by uuid
);
create unique index driver_earnings_one_per_job on driver_earnings(job_id) where kind = 'earning';
create index driver_earnings_driver on driver_earnings(driver_id, earned_on);
create index driver_earnings_payout on driver_earnings(payout_id);

create table fuel_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  vehicle_id uuid not null references vehicles(id),
  driver_id uuid references drivers(id),
  job_id uuid references job_orders(id),
  status text not null default 'requested' check (status in ('requested', 'issued', 'rejected')),
  litres numeric(9,2) not null check (litres > 0),
  unit_price numeric(18,4) not null check (unit_price >= 0),
  amount numeric(18,2) generated always as (round(litres * unit_price, 2)) stored,
  station text,
  odometer_km numeric(18,1),
  receipt_path text,
  paid_from_id uuid references bank_accounts(id),
  approved_by uuid,
  expense_id uuid references expenses(id),
  filled_on date not null default current_date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index fuel_logs_vehicle on fuel_logs(vehicle_id, filled_on);
create index fuel_logs_driver on fuel_logs(driver_id);

create table vehicle_issues (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  vehicle_id uuid not null references vehicles(id),
  reported_by_driver_id uuid references drivers(id),
  reported_by_user uuid,
  description text not null,
  category text not null check (category in ('engine', 'tyres', 'brakes', 'electrical', 'body', 'other')),
  severity issue_severity not null default 'medium',
  photo_paths text[] not null default '{}',
  status text not null default 'open' check (status in ('open', 'in_repair', 'resolved')),
  work_order_id uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index vehicle_issues_vehicle on vehicle_issues(vehicle_id, status);
alter table vehicles add constraint vehicles_issue_fk foreign key (current_issue_id) references vehicle_issues(id);

create table work_orders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  vehicle_id uuid not null references vehicles(id),
  vendor_id uuid references vendors(id),
  issue_ids uuid[] not null default '{}',
  description text,
  start_date date,
  end_date date,
  downtime_days integer generated always as (case when end_date is not null and start_date is not null then end_date - start_date + 1 end) stored,
  odometer_km numeric(18,1),
  status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'cancelled')),
  total_cost numeric(18,2) not null default 0,
  vendor_bill_id uuid references vendor_bills(id),
  schedule_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index work_orders_vehicle on work_orders(vehicle_id);
alter table vehicle_issues add constraint vehicle_issues_wo_fk foreign key (work_order_id) references work_orders(id);

create table work_order_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  work_order_id uuid not null references work_orders(id) on delete cascade,
  kind text not null check (kind in ('part', 'labour')),
  description text not null,
  qty numeric(18,3) not null default 1,
  unit_cost numeric(18,2) not null,
  line_total numeric(18,2) generated always as (round(qty * unit_cost, 2)) stored
);
create index work_order_lines_wo on work_order_lines(work_order_id);

create table maintenance_schedules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  name text not null,
  interval_km numeric(18,1),
  interval_months integer,
  last_service_km numeric(18,1),
  last_service_on date,
  next_due_km numeric(18,1) generated always as (last_service_km + interval_km) stored,
  next_due_on date,
  last_alerted_on date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (interval_km is not null or interval_months is not null)
);
create index maintenance_schedules_vehicle on maintenance_schedules(vehicle_id);
alter table work_orders add constraint work_orders_schedule_fk foreign key (schedule_id) references maintenance_schedules(id);

create or replace function trg_schedule_next_due() returns trigger
language plpgsql as $$
begin
  if new.interval_months is not null and new.last_service_on is not null then
    new.next_due_on := (new.last_service_on + (new.interval_months || ' months')::interval)::date;
  end if;
  return new;
end $$;
create trigger maintenance_schedules_next before insert or update on maintenance_schedules for each row execute function trg_schedule_next_due();

-- ---------------------------------------------------------------- rate matching and job rules
create or replace function match_rate_card(p_org uuid, p_branch uuid, p_type job_type, p_origin text, p_dest text, p_km numeric, p_vehicle_type text, p_date date)
returns rate_cards
language sql stable security definer set search_path = public, extensions as $$
  select * from rate_cards
  where org_id = p_org and is_active and (branch_id is null or branch_id = p_branch)
    and (job_type is null or job_type = p_type)
    and (origin_zone is null or origin_zone = p_origin)
    and (dest_zone is null or dest_zone = p_dest)
    and (vehicle_type is null or vehicle_type = p_vehicle_type)
    and (min_km is null or coalesce(p_km, 0) >= min_km) and (max_km is null or coalesce(p_km, 0) <= max_km)
    and p_date >= effective_from and (effective_to is null or p_date <= effective_to)
  order by (origin_zone is not null)::int + (dest_zone is not null)::int + (vehicle_type is not null)::int
           + (job_type is not null)::int + (min_km is not null)::int + (branch_id is not null)::int desc, effective_from desc
  limit 1;
$$;

create or replace function trg_job_defaults() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare rc rate_cards%rowtype; v_type text;
begin
  if tg_op = 'UPDATE' and old.status in ('verified', 'cancelled') and current_setting('inventorypro.posting', true) is distinct from 'on' then
    raise exception 'Job % is % and cannot be changed', old.doc_no, old.status using errcode = '55000';
  end if;
  if new.doc_no is null then new.doc_no := next_doc_number(new.org_id, new.branch_id, 'JOB'); end if;
  select vehicle_type into v_type from vehicles where id = new.vehicle_id;
  rc := match_rate_card(new.org_id, new.branch_id, new.job_type, new.origin_zone, new.dest_zone, new.distance_km, v_type,
                        coalesce(new.scheduled_at::date, local_today(new.org_id)));
  if not coalesce(new.amount_overridden, false) then
    -- the rate is fixed once the driver has accepted the job
    if tg_op = 'UPDATE' and new.status not in ('draft', 'assigned') then return new; end if;
    new.rate_card_id := rc.id;
    new.driver_amount := coalesce(rc.driver_amount, new.driver_amount, 0);
    if coalesce(new.customer_charge, 0) = 0 then new.customer_charge := coalesce(rc.customer_charge, 0); end if;
  elsif tg_op = 'INSERT' or new.driver_amount is distinct from old.driver_amount or not old.amount_overridden then
    if not has_permission('fleet.rate_override') and auth.uid() is not null then
      raise exception 'You may not override the driver amount' using errcode = '42501';
    end if;
    if coalesce(trim(new.override_reason), '') = '' then raise exception 'Give a reason for overriding the driver amount'; end if;
    insert into audit_log(org_id, table_name, record_id, action, actor, new_values)
    values (new.org_id, 'job_orders', new.id, 'RATE_OVERRIDE', auth.uid(),
            jsonb_build_object('amount', new.driver_amount, 'rate_card_amount', rc.driver_amount, 'reason', new.override_reason));
  end if;
  return new;
end $$;
create trigger job_orders_defaults before insert or update on job_orders for each row execute function trg_job_defaults();

create or replace function create_job_for_transfer(p_transfer uuid, p_driver uuid, p_vehicle uuid) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare d stock_documents%rowtype; v_id uuid; v_src branches%rowtype; v_dst branches%rowtype;
begin
  select * into d from stock_documents where id = p_transfer;
  select * into v_src from branches where id = d.branch_id;
  select * into v_dst from branches where id = d.dest_branch_id;
  insert into job_orders(org_id, branch_id, job_type, requested_by, origin, destination, origin_zone, dest_zone, transfer_id, scheduled_at, created_by)
  values (d.org_id, d.branch_id, 'transfer', auth.uid(), v_src.name || coalesce(', ' || v_src.address, ''), v_dst.name || coalesce(', ' || v_dst.address, ''),
          v_src.code, v_dst.code, d.id, now(), auth.uid())
  returning id into v_id;
  insert into job_order_items(org_id, job_id, product_id, description, qty)
  select d.org_id, v_id, l.product_id, p.sku || ' ' || p.name, l.qty from stock_document_lines l join products p on p.id = l.product_id where l.doc_id = d.id;
  if p_driver is not null then perform assign_job(v_id, p_driver, p_vehicle); end if;
  return v_id;
end $$;

-- Returns the raw waybill token (only shown once; stored hashed).
create or replace function issue_waybill(p_job uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare j job_orders%rowtype; v_token text := encode(gen_random_bytes(24), 'hex'); v_no text;
begin
  select * into j from job_orders where id = p_job;
  select doc_no into v_no from waybills where job_id = p_job order by created_at limit 1;
  if v_no is null then
    v_no := coalesce((select waybill_no from stock_documents where id = j.transfer_id), next_doc_number(j.org_id, j.branch_id, 'WB'));
  end if;
  insert into waybills(org_id, branch_id, job_id, doc_no, token_hash, token_expires_at)
  values (j.org_id, j.branch_id, p_job, v_no, encode(digest(v_token, 'sha256'), 'hex'),
          now() + make_interval(hours => setting_num(j.org_id, 'waybill_link_hours', 72)::integer));
  return v_token;
end $$;

create or replace function assign_job(p_job uuid, p_driver uuid, p_vehicle uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare j job_orders%rowtype; dr drivers%rowtype; v vehicles%rowtype; v_token text; v_link text;
begin
  select * into j from job_orders where id = p_job for update;
  if not found or j.org_id <> auth_org_id() then raise exception 'Job not found'; end if;
  perform require_permission('fleet.edit');
  perform require_branch(j.branch_id);
  if j.status not in ('draft', 'assigned') then raise exception 'Job is %', j.status; end if;
  select * into dr from drivers where id = p_driver and org_id = j.org_id;
  if not found or dr.status <> 'active' then raise exception 'Driver is not active'; end if;
  if dr.licence_expiry < local_today(j.org_id) then
    raise exception 'Driver %''s licence expired on %; they cannot be assigned jobs', dr.full_name, to_char(dr.licence_expiry, 'DD/MM/YYYY');
  end if;
  select * into v from vehicles where id = coalesce(p_vehicle, dr.assigned_vehicle_id);
  if v.id is null then raise exception 'Choose a vehicle'; end if;
  if v.status in ('off_road', 'in_maintenance') then raise exception 'Vehicle % is %', v.registration_no, replace(v.status::text, '_', ' '); end if;
  if v.insurance_expiry < local_today(j.org_id) or v.roadworthy_expiry < local_today(j.org_id) then
    raise exception 'Vehicle % has expired insurance or roadworthy certificate', v.registration_no;
  end if;
  update job_orders set driver_id = dr.id, vehicle_id = v.id, status = 'assigned', assigned_at = now() where id = p_job returning * into j;
  v_token := issue_waybill(p_job);
  v_link := setting_text(j.org_id, 'app_base_url', '') || '/driver/w/' || v_token;
  perform enqueue_sms(j.org_id, j.branch_id, 'waybill_link', dr.phone,
    jsonb_build_object('driver', dr.full_name, 'doc_no', j.doc_no, 'destination', coalesce(j.destination, ''), 'link', v_link,
                       'scheduled', coalesce(to_char(j.scheduled_at at time zone 'Africa/Accra', 'DD/MM HH24:MI'), 'today')),
    'job_order', j.id, null);
  return jsonb_build_object('status', 'assigned', 'doc_no', j.doc_no, 'waybill_link', v_link);
end $$;

-- Driver-facing actions: callable by a logged-in driver (portal) or with the waybill token (before login).
create or replace function job_for_driver(p_job uuid, p_token text) returns job_orders
language plpgsql security definer set search_path = public, extensions as $$
declare j job_orders%rowtype; w waybills%rowtype;
begin
  if p_token is not null then
    select * into w from waybills where token_hash = encode(digest(p_token, 'sha256'), 'hex');
    if not found or w.token_expires_at < now() then raise exception 'This waybill link is invalid or has expired' using errcode = '28000'; end if;
    select * into j from job_orders where id = w.job_id for update;
  else
    select * into j from job_orders where id = p_job for update;
    if not found or j.driver_id is distinct from auth_driver_id() then raise exception 'Job not found'; end if;
  end if;
  return j;
end $$;

create or replace function waybill_view(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare j job_orders%rowtype;
begin
  j := job_for_driver(null, p_token);
  update waybills set opened_at = coalesce(opened_at, now()) where token_hash = encode(digest(p_token, 'sha256'), 'hex');
  return job_detail_json(j.id);
end $$;

create or replace function job_detail_json(p_job uuid) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'job', to_jsonb(j) - 'driver_amount' - 'override_reason',
    'driver_amount', j.driver_amount,
    'driver', (select jsonb_build_object('name', full_name, 'phone', phone) from drivers where id = j.driver_id),
    'vehicle', (select jsonb_build_object('registration_no', registration_no, 'type', vehicle_type) from vehicles where id = j.vehicle_id),
    'items', coalesce((select jsonb_agg(jsonb_build_object('description', description, 'qty', qty)) from job_order_items where job_id = j.id), '[]'::jsonb),
    'waybill_no', (select doc_no from waybills where job_id = j.id order by created_at limit 1),
    'branch', (select jsonb_build_object('name', name, 'phone', phone, 'address', address) from branches where id = j.branch_id),
    'company', (select jsonb_build_object('name', coalesce(trading_name, legal_name), 'tin', tin) from organizations where id = j.org_id),
    'pod', (select to_jsonb(p) from proof_of_delivery p where p.job_id = j.id order by captured_at desc limit 1))
  from job_orders j where j.id = p_job;
$$;

create or replace function driver_job_action(p_job uuid, p_token text, p_action text, p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare j job_orders%rowtype; v_pod uuid;
begin
  j := job_for_driver(p_job, p_token);
  if p_action = 'accept' then
    if j.status <> 'assigned' then raise exception 'Job is %', j.status; end if;
    update job_orders set status = 'accepted', accepted_at = now() where id = j.id;
    update waybills set driver_accepted_at = now() where job_id = j.id and driver_accepted_at is null;
  elsif p_action = 'start' then
    if j.status not in ('accepted', 'assigned') then raise exception 'Job is %', j.status; end if;
    update job_orders set status = 'in_transit', started_at = now(), accepted_at = coalesce(accepted_at, now()) where id = j.id;
    update vehicles set status = 'on_job' where id = j.vehicle_id and status in ('available', 'on_road');
  elsif p_action = 'deliver' then
    if j.status not in ('in_transit', 'accepted') then raise exception 'Start the trip before confirming delivery'; end if;
    if coalesce(trim(p_data ->> 'recipient_name'), '') = '' then raise exception 'Recipient name is required'; end if;
    if coalesce(p_data ->> 'signature_path', '') = '' then raise exception 'A signature is required for proof of delivery'; end if;
    insert into proof_of_delivery(org_id, branch_id, job_id, recipient_name, recipient_phone, signature_path, photo_paths, gps_lat, gps_lng, notes)
    values (j.org_id, j.branch_id, j.id, p_data ->> 'recipient_name', p_data ->> 'recipient_phone', p_data ->> 'signature_path',
            coalesce((select array_agg(x) from jsonb_array_elements_text(p_data -> 'photo_paths') x), '{}'),
            (p_data ->> 'gps_lat')::numeric, (p_data ->> 'gps_lng')::numeric, p_data ->> 'notes')
    returning id into v_pod;
    update job_orders set status = 'delivered', delivered_at = now() where id = j.id;
    update vehicles set status = 'available' where id = j.vehicle_id and status = 'on_job';
    update delivery_notes set status = 'delivered', delivered_at = now(), signature_path = p_data ->> 'signature_path'
     where job_order_id = j.id;
    perform notify_permission(j.org_id, j.branch_id, 'fleet.jobs.verify', 'job.delivered', 'Job ' || j.doc_no || ' delivered',
      'Received by ' || (p_data ->> 'recipient_name'), '/app/fleet/jobs/' || j.id);
  elsif p_action = 'signed_pdf' then
    update waybills set signed_pdf_path = p_data ->> 'path' where job_id = j.id;
    insert into attachments(org_id, branch_id, entity_type, entity_id, bucket, path, file_name, mime_type)
    values (j.org_id, j.branch_id, 'job_order', j.id, 'signatures', p_data ->> 'path', 'signed-waybill.pdf', 'application/pdf');
    if j.invoice_id is not null then
      insert into attachments(org_id, branch_id, entity_type, entity_id, bucket, path, file_name, mime_type)
      values (j.org_id, j.branch_id, 'sales_invoice', j.invoice_id, 'signatures', p_data ->> 'path', 'signed-waybill.pdf', 'application/pdf');
    end if;
    if j.transfer_id is not null then
      insert into attachments(org_id, branch_id, entity_type, entity_id, bucket, path, file_name, mime_type)
      values (j.org_id, j.branch_id, 'stock_document', j.transfer_id, 'signatures', p_data ->> 'path', 'signed-waybill.pdf', 'application/pdf');
    end if;
  else
    raise exception 'Unknown action %', p_action;
  end if;
  return job_detail_json(j.id);
end $$;

create or replace function verify_job(p_job uuid) returns job_orders
language plpgsql security definer set search_path = public, extensions as $$
declare j job_orders%rowtype;
begin
  select * into j from job_orders where id = p_job for update;
  if not found or j.org_id <> auth_org_id() then raise exception 'Job not found'; end if;
  perform require_permission('fleet.jobs.verify');
  perform require_branch(j.branch_id);
  if j.status <> 'delivered' then raise exception 'Only delivered jobs can be verified (now %)', j.status; end if;
  perform begin_posting();
  update job_orders set status = 'verified', verified_at = now(), verified_by = auth.uid() where id = p_job returning * into j;
  if coalesce(j.driver_amount, 0) > 0 then
    insert into driver_earnings(org_id, branch_id, driver_id, job_id, kind, amount, earned_on, description, created_by)
    values (j.org_id, j.branch_id, j.driver_id, j.id, 'earning', j.driver_amount, local_today(j.org_id), 'Job ' || j.doc_no, auth.uid());
  end if;
  return j;
end $$;

-- ---------------------------------------------------------------- payouts
create or replace function run_driver_payout(p_branch uuid, p_from date, p_to date) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_org uuid := auth_org_id(); r record;
begin
  perform require_permission('fleet.payout.run');
  perform require_branch(p_branch);
  if exists (select 1 from driver_payouts where branch_id = p_branch and status in ('draft', 'validated')) then
    raise exception 'Finish or cancel the open payout run for this branch first';
  end if;
  insert into driver_payouts(org_id, branch_id, period_start, period_end, doc_no, created_by)
  values (v_org, p_branch, p_from, p_to, next_doc_number(v_org, p_branch, 'DPO', p_to), auth.uid()) returning id into v_id;
  for r in
    select e.driver_id,
           count(*) filter (where e.kind = 'earning') as jobs,
           coalesce(sum(e.amount) filter (where e.amount > 0), 0) as gross,
           coalesce(-sum(e.amount) filter (where e.amount < 0), 0) as deductions,
           jsonb_agg(jsonb_build_object('earning_id', e.id, 'job_id', e.job_id, 'doc_no', j.doc_no, 'amount', e.amount, 'kind', e.kind, 'on', e.earned_on)) as jobs_json
    from driver_earnings e left join job_orders j on j.id = e.job_id
    where e.branch_id = p_branch and e.payout_id is null and e.earned_on <= p_to
      and (e.kind <> 'earning' or (j.status = 'verified' and e.earned_on >= p_from))
    group by e.driver_id
  loop
    insert into driver_payout_lines(org_id, payout_id, driver_id, jobs_count, gross, deductions, net, jobs)
    values (v_org, v_id, r.driver_id, r.jobs, r.gross, least(r.deductions, r.gross), r.gross - least(r.deductions, r.gross), r.jobs_json);
  end loop;
  update driver_payouts set gross_total = (select coalesce(sum(gross), 0) from driver_payout_lines where payout_id = v_id),
         deductions_total = (select coalesce(sum(deductions), 0) from driver_payout_lines where payout_id = v_id),
         net_total = (select coalesce(sum(net), 0) from driver_payout_lines where payout_id = v_id)
   where id = v_id;
  return v_id;
end $$;

-- Approve and post: Dr Driver Allowances (gross) / Cr Driver Payable (net) / Cr Driver Advances (deductions)
create or replace function approve_driver_payout(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p driver_payouts%rowtype; v_appr jsonb; v_j uuid; l record; e jsonb;
begin
  select * into p from driver_payouts where id = p_id for update;
  if not found or p.org_id <> auth_org_id() then raise exception 'Payout not found'; end if;
  perform require_permission('fleet.payout.run');
  perform require_branch(p.branch_id);
  if p.status not in ('draft', 'validated') then raise exception 'Payout is %', p.status; end if;
  v_appr := approval_check(p.org_id, p.branch_id, 'DRIVER_PAYOUT', 'driver_payout', p.id, p.net_total, p.doc_no);
  if (v_appr ->> 'required')::boolean then return jsonb_build_object('status', 'approval_required') || v_appr; end if;
  v_j := gl_post(p.org_id, p.branch_id, p.period_end, 'driver_payout', p.id, p.doc_no, 'Driver payout ' || p.doc_no, jsonb_build_array(
    jsonb_build_object('account_id', account_for(p.org_id, 'DRIVER_ALLOWANCES'), 'debit', p.gross_total),
    jsonb_build_object('account_id', account_for(p.org_id, 'DRIVER_PAYABLE'), 'credit', p.net_total),
    jsonb_build_object('account_id', account_for(p.org_id, 'DRIVER_ADVANCES'), 'credit', p.deductions_total)));
  for l in select * from driver_payout_lines where payout_id = p_id loop
    for e in select * from jsonb_array_elements(l.jobs) loop
      update driver_earnings set payout_id = p_id where id = (e ->> 'earning_id')::uuid;
    end loop;
  end loop;
  update driver_payouts set status = 'posted', journal_id = v_j, posted_at = now(), posted_by = auth.uid() where id = p_id;
  return jsonb_build_object('status', 'posted', 'doc_no', p.doc_no, 'net', p.net_total);
end $$;

create or replace function pay_driver_payout(p_id uuid, p_method payment_method, p_account uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p driver_payouts%rowtype; v_acc uuid; v_j uuid; l record;
begin
  select * into p from driver_payouts where id = p_id for update;
  if not found or p.org_id <> auth_org_id() then raise exception 'Payout not found'; end if;
  perform require_permission('fleet.payout.run');
  if p.status <> 'posted' then raise exception 'Approve the payout first'; end if;
  if p.paid_at is not null then raise exception 'Payout already paid'; end if;
  v_acc := coalesce((select gl_account_id from bank_accounts where id = p_account), deposit_account_for(p.org_id, p.branch_id, p_method));
  v_j := gl_post(p.org_id, p.branch_id, local_today(p.org_id), 'driver_payout_payment', p.id, p.doc_no, 'Driver payout paid ' || p.doc_no, jsonb_build_array(
    jsonb_build_object('account_id', account_for(p.org_id, 'DRIVER_PAYABLE'), 'debit', p.net_total),
    jsonb_build_object('account_id', v_acc, 'credit', p.net_total)));
  update driver_payouts set paid_at = now(), paid_method = p_method, paid_account_id = p_account, pay_journal_id = v_j where id = p_id;
  for l in select pl.*, d.phone, d.full_name from driver_payout_lines pl join drivers d on d.id = pl.driver_id where pl.payout_id = p_id loop
    perform enqueue_sms(p.org_id, p.branch_id, 'driver_payout', l.phone,
      jsonb_build_object('driver', l.full_name, 'jobs', l.jobs_count, 'gross', to_char(l.gross, 'FM999,990.00'),
                         'deductions', to_char(l.deductions, 'FM999,990.00'), 'net', to_char(l.net, 'FM999,990.00'),
                         'period', to_char(p.period_start, 'DD/MM') || '–' || to_char(p.period_end, 'DD/MM/YYYY')),
      'driver_payout', p.id, null);
  end loop;
  return jsonb_build_object('status', 'paid');
end $$;

-- ---------------------------------------------------------------- fuel and maintenance
create or replace function issue_fuel(p_id uuid, p_approve boolean) returns fuel_logs
language plpgsql security definer set search_path = public, extensions as $$
declare f fuel_logs%rowtype; v_exp uuid; v_res jsonb;
begin
  select * into f from fuel_logs where id = p_id for update;
  if not found or f.org_id <> auth_org_id() then raise exception 'Fuel request not found'; end if;
  perform require_permission('fleet.edit');
  perform require_branch(f.branch_id);
  if f.status <> 'requested' then raise exception 'Fuel request is %', f.status; end if;
  if not p_approve then
    update fuel_logs set status = 'rejected', approved_by = auth.uid() where id = p_id returning * into f;
    return f;
  end if;
  if f.paid_from_id is null then raise exception 'Choose the account the fuel is paid from'; end if;
  insert into expenses(org_id, branch_id, doc_date, account_id, description, amount, tax_class, paid_from_id, receipt_path, vehicle_id, job_order_id,
                       is_petty_cash, created_by)
  values (f.org_id, f.branch_id, f.filled_on, account_for(f.org_id, 'FUEL'),
          'Fuel ' || f.litres || ' L – ' || (select registration_no from vehicles where id = f.vehicle_id) || coalesce(' @ ' || f.station, ''),
          f.amount, 'exempt', f.paid_from_id, f.receipt_path, f.vehicle_id, f.job_id,
          (select kind = 'petty_cash' from bank_accounts where id = f.paid_from_id), auth.uid())
  returning id into v_exp;
  v_res := post_expense(v_exp);
  if v_res ->> 'status' <> 'posted' then raise exception 'Fuel expense needs approval: %', v_res ->> 'message'; end if;
  update fuel_logs set status = 'issued', approved_by = auth.uid(), expense_id = v_exp where id = p_id returning * into f;
  if f.odometer_km is not null then update vehicles set odometer_km = greatest(odometer_km, f.odometer_km) where id = f.vehicle_id; end if;
  return f;
end $$;

create or replace function trg_vehicle_issue_resolved_at() returns trigger
language plpgsql as $$
begin
  if new.status = 'resolved' and old.status <> 'resolved' then new.resolved_at := now(); end if;
  return new;
end $$;
create trigger vehicle_issues_resolved_at before update on vehicle_issues for each row execute function trg_vehicle_issue_resolved_at();

-- Blocking issue → vehicle Off Road; resolving the last blocking issue puts it back On Road.
create or replace function trg_vehicle_issue_status() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.severity = 'blocking' and new.status <> 'resolved' then
    update vehicles set status = 'off_road', current_issue_id = new.id where id = new.vehicle_id and status <> 'in_maintenance';
    update vehicles set current_issue_id = new.id where id = new.vehicle_id and status = 'in_maintenance';
    if tg_op = 'INSERT' then
      perform notify_permission(new.org_id, new.branch_id, 'fleet.edit', 'vehicle.off_road',
        (select registration_no from vehicles where id = new.vehicle_id) || ' is off road', new.description, '/app/fleet/vehicles/' || new.vehicle_id);
    end if;
  end if;
  if tg_op = 'UPDATE' and new.status = 'resolved' and old.status <> 'resolved' then
    if not exists (select 1 from vehicle_issues where vehicle_id = new.vehicle_id and id <> new.id and severity = 'blocking' and status <> 'resolved') then
      update vehicles set status = 'on_road', current_issue_id = null where id = new.vehicle_id and status in ('off_road', 'in_maintenance');
    end if;
  end if;
  return null;
end $$;
create trigger vehicle_issues_status after insert or update on vehicle_issues for each row execute function trg_vehicle_issue_status();

create or replace function report_vehicle_issue(p_vehicle uuid, p_description text, p_category text, p_severity issue_severity, p_photos text[] default '{}')
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v vehicles%rowtype; v_id uuid; v_driver uuid := auth_driver_id();
begin
  select * into v from vehicles where id = p_vehicle;
  if not found then raise exception 'Vehicle not found'; end if;
  if v_driver is not null then
    if not exists (select 1 from drivers where id = v_driver and (assigned_vehicle_id = p_vehicle
                   or exists (select 1 from job_orders where driver_id = v_driver and vehicle_id = p_vehicle and status in ('assigned', 'accepted', 'in_transit')))) then
      raise exception 'You can only report issues on your own vehicle';
    end if;
  else
    if v.org_id <> auth_org_id() then raise exception 'Vehicle not found'; end if;
    perform require_permission('fleet.edit');
  end if;
  insert into vehicle_issues(org_id, branch_id, vehicle_id, reported_by_driver_id, reported_by_user, description, category, severity, photo_paths)
  values (v.org_id, v.branch_id, p_vehicle, v_driver, case when v_driver is null then auth.uid() end, p_description, p_category, p_severity, coalesce(p_photos, '{}'))
  returning id into v_id;
  return v_id;
end $$;

create or replace function start_work_order(p_id uuid) returns work_orders
language plpgsql security definer set search_path = public, extensions as $$
declare w work_orders%rowtype;
begin
  select * into w from work_orders where id = p_id and org_id = auth_org_id() for update;
  if not found then raise exception 'Work order not found'; end if;
  perform require_permission('fleet.maintenance');
  update work_orders set status = 'in_progress', start_date = coalesce(start_date, local_today(org_id)),
         doc_no = coalesce(doc_no, next_doc_number(org_id, branch_id, 'WO')) where id = p_id returning * into w;
  update vehicles set status = 'in_maintenance' where id = w.vehicle_id;
  update vehicle_issues set status = 'in_repair', work_order_id = w.id where id = any(w.issue_ids);
  return w;
end $$;

-- Completion posts the workshop bill (Dr Vehicle Maintenance / Cr AP) and returns the vehicle to the road.
create or replace function complete_work_order(p_id uuid, p_end date, p_odometer numeric default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare w work_orders%rowtype; v_total numeric; v_bill uuid; v_res jsonb; v_exp uuid;
begin
  select * into w from work_orders where id = p_id and org_id = auth_org_id() for update;
  if not found then raise exception 'Work order not found'; end if;
  perform require_permission('fleet.maintenance');
  perform require_branch(w.branch_id);
  if w.status not in ('open', 'in_progress') then raise exception 'Work order is %', w.status; end if;
  select coalesce(sum(line_total), 0) into v_total from work_order_lines where work_order_id = p_id;
  if v_total > 0 then
    if w.vendor_id is null then raise exception 'Choose the workshop (vendor) to bill'; end if;
    insert into vendor_bills(org_id, branch_id, vendor_id, vendor_bill_no, doc_date, notes, created_by)
    values (w.org_id, w.branch_id, w.vendor_id, coalesce(w.doc_no, 'WO'), p_end, 'Work order ' || coalesce(w.doc_no, '') || ' – ' ||
            (select registration_no from vehicles where id = w.vehicle_id), auth.uid())
    returning id into v_bill;
    insert into vendor_bill_lines(org_id, bill_id, line_no, account_id, description, qty, unit_cost, tax_class)
    select w.org_id, v_bill, row_number() over (), account_for(w.org_id, 'VEHICLE_MAINTENANCE'), kind || ': ' || description, qty, unit_cost, 'exempt'
      from work_order_lines where work_order_id = p_id;
    v_res := post_vendor_bill(v_bill);
  end if;
  update work_orders set status = 'completed', end_date = p_end, total_cost = v_total, vendor_bill_id = v_bill,
         odometer_km = coalesce(p_odometer, odometer_km), start_date = coalesce(start_date, p_end) where id = p_id returning * into w;
  update vehicle_issues set status = 'resolved' where id = any(w.issue_ids) and status <> 'resolved';
  update vehicle_issues set status = 'resolved' where work_order_id = w.id and status <> 'resolved';
  if not exists (select 1 from vehicle_issues where vehicle_id = w.vehicle_id and severity = 'blocking' and status <> 'resolved') then
    update vehicles set status = 'on_road', current_issue_id = null, odometer_km = greatest(odometer_km, coalesce(p_odometer, 0)) where id = w.vehicle_id;
  end if;
  if w.schedule_id is not null then
    update maintenance_schedules set last_service_on = p_end, last_service_km = coalesce(p_odometer, last_service_km) where id = w.schedule_id;
  end if;
  return jsonb_build_object('status', 'completed', 'cost', v_total, 'vendor_bill_id', v_bill);
end $$;
