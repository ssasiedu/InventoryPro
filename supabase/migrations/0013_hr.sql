-- 0013_hr.sql
-- Employee records (separate from users), shifts, geofenced check-in/out, kiosk mode, leave, holidays, monthly attendance.
set search_path to public, extensions;

create table shifts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  name text not null,
  start_time time not null,
  end_time time not null,
  grace_minutes integer not null default 10,
  work_days integer[] not null default '{1,2,3,4,5,6}',   -- ISO weekday 1 = Monday
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table employees (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  staff_id text not null,
  first_name text not null,
  last_name text not null,
  other_names text,
  full_name text generated always as (first_name || ' ' || coalesce(other_names || ' ', '') || last_name) stored,
  photo_path text,
  date_of_birth date,
  gender text check (gender in ('male', 'female', 'other')),
  phone text,
  email text,
  address text,
  ghana_card_no text,
  ssnit_no text,
  emergency_contact_name text,
  emergency_contact_phone text,
  next_of_kin_name text,
  next_of_kin_phone text,
  next_of_kin_relation text,
  department text,
  job_title text,
  manager_id uuid references employees(id),
  employment_type text not null default 'permanent' check (employment_type in ('permanent', 'contract', 'casual', 'intern', 'national_service')),
  start_date date,
  end_date date,
  salary_basis text check (salary_basis in ('monthly', 'daily', 'hourly')),
  bank_name text,
  bank_account_no text,
  momo_number text,
  shift_id uuid references shifts(id),
  kiosk_pin_hash text,
  status employment_status not null default 'active',
  sms_opt_in boolean not null default true,
  portal_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, staff_id)
);
create index employees_branch on employees(branch_id);
create index employees_phone on employees(phone);
create index employees_manager on employees(manager_id);
create index employees_name_trgm on employees using gin (full_name gin_trgm_ops);
alter table profiles add constraint profiles_employee_fk foreign key (employee_id) references employees(id);
alter table drivers add constraint drivers_employee_fk foreign key (employee_id) references employees(id);

create table employee_documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  employee_id uuid not null references employees(id) on delete cascade,
  doc_type text not null,
  file_path text not null,
  expires_on date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index employee_documents_employee on employee_documents(employee_id);

create table attendance_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  employee_id uuid not null references employees(id),
  work_date date not null,
  check_in_at timestamptz not null,
  check_out_at timestamptz,
  in_lat numeric(10,7),
  in_lng numeric(10,7),
  out_lat numeric(10,7),
  out_lng numeric(10,7),
  in_distance_m numeric(12,1),
  out_distance_m numeric(12,1),
  selfie_in_path text,
  selfie_out_path text,
  via_kiosk boolean not null default false,
  expected_start timestamptz,
  expected_end timestamptz,
  late_minutes integer not null default 0,
  early_leave_minutes integer not null default 0,
  is_late boolean not null default false,
  is_early_leave boolean not null default false,
  out_of_geofence boolean not null default false,
  missed_checkout boolean not null default false,
  auto_closed boolean not null default false,
  corrected boolean not null default false,
  worked_minutes integer generated always as (
    case when check_out_at is null then null else (extract(epoch from (check_out_at - check_in_at)) / 60)::integer end) stored,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (employee_id, work_date)
);
create index attendance_logs_branch_date on attendance_logs(branch_id, work_date);

create table attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  log_id uuid not null references attendance_logs(id),
  old_values jsonb not null,
  new_values jsonb not null,
  reason text not null,
  corrected_by uuid not null,
  corrected_at timestamptz not null default now()
);
create index attendance_corrections_log on attendance_corrections(log_id);

create table attendance_months (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  year integer not null,
  month integer not null check (month between 1 and 12),
  status text not null default 'locked' check (status in ('locked', 'reopened')),
  snapshot jsonb not null,
  approved_by uuid not null,
  approved_at timestamptz not null default now(),
  unique (branch_id, year, month)
);

create table leave_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  employee_id uuid not null references employees(id),
  leave_type text not null check (leave_type in ('annual', 'sick', 'maternity', 'paternity', 'compassionate', 'study', 'unpaid', 'other')),
  from_date date not null,
  to_date date not null,
  days numeric(5,1) not null,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (to_date >= from_date)
);
create index leave_requests_employee on leave_requests(employee_id, from_date);

create table holidays (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  holiday_date date not null,
  name text not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, holiday_date)
);

create table employee_history (
  id bigserial primary key,
  org_id uuid not null references organizations(id),
  employee_id uuid not null references employees(id) on delete cascade,
  event text not null,
  details jsonb,
  at timestamptz not null default now(),
  actor uuid
);
create index employee_history_employee on employee_history(employee_id, at desc);

create or replace function trg_employee_history() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare k text; v_changes jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then
    insert into employee_history(org_id, employee_id, event, details, actor) values (new.org_id, new.id, 'created', jsonb_build_object('branch_id', new.branch_id, 'job_title', new.job_title), auth.uid());
  else
    foreach k in array array['branch_id', 'department', 'job_title', 'manager_id', 'employment_type', 'status', 'shift_id', 'salary_basis'] loop
      if (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('from', to_jsonb(old) -> k, 'to', to_jsonb(new) -> k));
      end if;
    end loop;
    if v_changes <> '{}'::jsonb then
      insert into employee_history(org_id, employee_id, event, details, actor) values (new.org_id, new.id, 'changed', v_changes, auth.uid());
    end if;
  end if;
  return new;
end $$;
create trigger employees_history after insert or update on employees for each row execute function trg_employee_history();

-- ---------------------------------------------------------------- attendance
create or replace function set_kiosk_pin(p_employee uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform require_permission('hr.edit');
  if p_pin !~ '^[0-9]{4,6}$' then raise exception 'PIN must be 4 to 6 digits'; end if;
  update employees set kiosk_pin_hash = crypt(p_pin, gen_salt('bf')) where id = p_employee and org_id = auth_org_id();
end $$;

-- p_kiosk_staff_id / p_pin: shared branch tablet (caller holds hr.kiosk). Otherwise the logged-in employee.
create or replace function attendance_punch(p_action text, p_lat numeric, p_lng numeric, p_selfie text default null,
                                            p_kiosk_staff_id text default null, p_pin text default null) returns attendance_logs
language plpgsql security definer set search_path = public, extensions as $$
declare e employees%rowtype; b branches%rowtype; s shifts%rowtype; a attendance_logs%rowtype; v_now timestamptz := now();
        v_date date; v_dist numeric; v_kiosk boolean := p_kiosk_staff_id is not null; v_start timestamptz; v_end timestamptz;
        v_tz text;
begin
  if v_kiosk then
    perform require_permission('hr.kiosk');
    select * into e from employees where org_id = auth_org_id() and staff_id = p_kiosk_staff_id and status = 'active';
    if not found or e.kiosk_pin_hash is null or crypt(coalesce(p_pin, ''), e.kiosk_pin_hash) <> e.kiosk_pin_hash then
      raise exception 'Unknown staff ID or wrong PIN' using errcode = '28000';
    end if;
    perform require_branch(e.branch_id);
  else
    select * into e from employees where id = auth_employee_id() and status = 'active';
    if not found then raise exception 'Your account is not linked to an active employee record'; end if;
  end if;
  select * into b from branches where id = e.branch_id;
  select * into s from shifts where id = e.shift_id;
  select timezone into v_tz from organizations where id = e.org_id;
  v_date := (v_now at time zone v_tz)::date;
  if p_lat is not null and b.gps_lat is not null then v_dist := distance_m(p_lat, p_lng, b.gps_lat, b.gps_lng); end if;
  if s.id is not null then
    v_start := (v_date + s.start_time) at time zone v_tz;
    v_end := (v_date + s.end_time) at time zone v_tz;
    if v_end <= v_start then v_end := v_end + interval '1 day'; end if;
  end if;

  if p_action = 'in' then
    if exists (select 1 from attendance_logs where employee_id = e.id and work_date = v_date) then
      raise exception 'Already checked in today';
    end if;
    insert into attendance_logs(org_id, branch_id, employee_id, work_date, check_in_at, in_lat, in_lng, in_distance_m, selfie_in_path, via_kiosk,
                                expected_start, expected_end, late_minutes, is_late, out_of_geofence, created_by)
    values (e.org_id, e.branch_id, e.id, v_date, v_now, p_lat, p_lng, v_dist, p_selfie, v_kiosk, v_start, v_end,
            greatest(0, coalesce((extract(epoch from (v_now - v_start)) / 60)::integer, 0)),
            v_start is not null and v_now > v_start + make_interval(mins => s.grace_minutes),
            p_lat is null or (v_dist is not null and v_dist > b.geofence_radius_m), auth.uid())
    returning * into a;
  elsif p_action = 'out' then
    select * into a from attendance_logs where employee_id = e.id and work_date = v_date for update;
    if not found then raise exception 'You have not checked in today'; end if;
    if a.check_out_at is not null then raise exception 'Already checked out'; end if;
    update attendance_logs set check_out_at = v_now, out_lat = p_lat, out_lng = p_lng, out_distance_m = v_dist, selfie_out_path = p_selfie,
           early_leave_minutes = greatest(0, coalesce((extract(epoch from (a.expected_end - v_now)) / 60)::integer, 0)),
           is_early_leave = a.expected_end is not null and v_now < a.expected_end - make_interval(mins => coalesce(s.grace_minutes, 0)),
           out_of_geofence = a.out_of_geofence or p_lat is null or (v_dist is not null and v_dist > b.geofence_radius_m)
     where id = a.id returning * into a;
  else
    raise exception 'Action must be in or out';
  end if;
  return a;
end $$;

-- Cron 23:59 Africa/Accra: close open logs at the shift end (or now) and flag them.
create or replace function auto_close_attendance() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare n integer;
begin
  update attendance_logs set check_out_at = coalesce(least(expected_end, now()), now()), missed_checkout = true, auto_closed = true
   where check_out_at is null and (work_date < local_today(org_id) or now() >= coalesce(expected_end, now()));
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function correct_attendance(p_log uuid, p_in timestamptz, p_out timestamptz, p_reason text) returns attendance_logs
language plpgsql security definer set search_path = public, extensions as $$
declare a attendance_logs%rowtype;
begin
  perform require_permission('hr.attendance.correct');
  select * into a from attendance_logs where id = p_log and org_id = auth_org_id() for update;
  if not found then raise exception 'Log not found'; end if;
  perform require_branch(a.branch_id);
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required for corrections'; end if;
  if exists (select 1 from attendance_months where branch_id = a.branch_id and year = extract(year from a.work_date) and month = extract(month from a.work_date) and status = 'locked') then
    raise exception 'Attendance for this month is locked';
  end if;
  if p_out is not null and p_out <= p_in then raise exception 'Check-out must be after check-in'; end if;
  insert into attendance_corrections(org_id, log_id, old_values, new_values, reason, corrected_by)
  values (a.org_id, a.id, jsonb_build_object('in', a.check_in_at, 'out', a.check_out_at), jsonb_build_object('in', p_in, 'out', p_out), p_reason, auth.uid());
  update attendance_logs set check_in_at = p_in, check_out_at = p_out, corrected = true,
         late_minutes = greatest(0, coalesce((extract(epoch from (p_in - expected_start)) / 60)::integer, 0)),
         is_late = expected_start is not null and p_in > expected_start + make_interval(mins => coalesce((select grace_minutes from shifts s join employees e on e.shift_id = s.id where e.id = a.employee_id), 0)),
         missed_checkout = false
   where id = p_log returning * into a;
  return a;
end $$;

-- Monthly attendance summary per employee.
create or replace function rpt_attendance_month(p_branch uuid, p_year integer, p_month integer)
returns table (employee_id uuid, staff_id text, full_name text, department text, days_scheduled integer, days_present integer, days_absent integer,
               late_count integer, late_minutes integer, hours_worked numeric, overtime_hours numeric, leave_days numeric, missed_checkouts integer,
               out_of_geofence integer)
language sql stable security definer set search_path = public, extensions as $$
  with bounds as (
    select make_date(p_year, p_month, 1) as d1, (make_date(p_year, p_month, 1) + interval '1 month' - interval '1 day')::date as d2
  ),
  emp as (
    select e.* from employees e where e.branch_id = p_branch and e.org_id = auth_org_id() and can_access_branch(p_branch)
      and (has_permission('hr.view') or e.id = auth_employee_id())
      and (e.start_date is null or e.start_date <= (select d2 from bounds)) and (e.end_date is null or e.end_date >= (select d1 from bounds))
  ),
  days as (
    select e.id as employee_id, d::date as day
    from emp e cross join bounds b cross join generate_series(b.d1, b.d2, interval '1 day') d
    left join shifts s on s.id = e.shift_id
    where extract(isodow from d)::int = any(coalesce(s.work_days, '{1,2,3,4,5}'))
      and not exists (select 1 from holidays h where h.org_id = e.org_id and h.holiday_date = d::date)
      and (e.start_date is null or d::date >= e.start_date)
  ),
  leave as (
    select dd.employee_id, dd.day from days dd join leave_requests lr on lr.employee_id = dd.employee_id and lr.status = 'approved'
      and dd.day between lr.from_date and lr.to_date
  ),
  logs as (select * from attendance_logs where branch_id = p_branch and work_date between (select d1 from bounds) and (select d2 from bounds))
  select e.id, e.staff_id, e.full_name, e.department,
    (select count(*) from days where days.employee_id = e.id)::int,
    (select count(*) from logs where logs.employee_id = e.id)::int,
    greatest(0, (select count(*) from days where days.employee_id = e.id)
                - (select count(*) from logs where logs.employee_id = e.id and logs.work_date in (select day from days where days.employee_id = e.id))
                - (select count(*) from leave where leave.employee_id = e.id))::int,
    (select count(*) from logs where logs.employee_id = e.id and is_late)::int,
    coalesce((select sum(late_minutes) from logs where logs.employee_id = e.id and is_late), 0)::int,
    round(coalesce((select sum(worked_minutes) from logs where logs.employee_id = e.id), 0) / 60.0, 2),
    round(coalesce((select sum(greatest(0, extract(epoch from (check_out_at - expected_end)) / 60)) from logs
                    where logs.employee_id = e.id and expected_end is not null and check_out_at is not null and not auto_closed), 0) / 60.0, 2),
    (select count(*) from leave where leave.employee_id = e.id)::numeric,
    (select count(*) from logs where logs.employee_id = e.id and missed_checkout)::int,
    (select count(*) from logs where logs.employee_id = e.id and out_of_geofence)::int
  from emp e order by e.full_name;
$$;

create or replace function close_attendance_month(p_branch uuid, p_year integer, p_month integer) returns attendance_months
language plpgsql security definer set search_path = public, extensions as $$
declare m attendance_months%rowtype;
begin
  perform require_permission('hr.attendance.lock');
  perform require_branch(p_branch);
  if make_date(p_year, p_month, 1) > local_today(auth_org_id()) then raise exception 'That month has not started'; end if;
  insert into attendance_months(org_id, branch_id, year, month, status, snapshot, approved_by)
  values (auth_org_id(), p_branch, p_year, p_month, 'locked',
          (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from rpt_attendance_month(p_branch, p_year, p_month) r), auth.uid())
  on conflict (branch_id, year, month) do update set status = 'locked', snapshot = excluded.snapshot, approved_by = auth.uid(), approved_at = now()
  returning * into m;
  perform notify_permission(m.org_id, p_branch, 'reports.hr', 'attendance.locked', 'Attendance locked: ' || to_char(make_date(p_year, p_month, 1), 'Mon YYYY'),
    'Monthly attendance is approved and ready for salary processing', '/app/hr/attendance/monthly?year=' || p_year || '&month=' || p_month);
  return m;
end $$;

create or replace function decide_leave(p_id uuid, p_approve boolean, p_note text default null) returns leave_requests
language plpgsql security definer set search_path = public, extensions as $$
declare l leave_requests%rowtype;
begin
  perform require_permission('hr.leave.approve');
  select * into l from leave_requests where id = p_id and org_id = auth_org_id() for update;
  if not found then raise exception 'Leave request not found'; end if;
  perform require_branch(l.branch_id);
  if l.status <> 'pending' then raise exception 'Request is %', l.status; end if;
  update leave_requests set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(), decision_note = p_note
   where id = p_id returning * into l;
  return l;
end $$;
