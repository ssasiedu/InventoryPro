-- 0002_core.sql
-- Organisations, branches, locations, users, RBAC, settings, sequences, approvals, audit, attachments, notifications.
set search_path to public, extensions;

create table organizations (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null,
  trading_name text,
  tin text,
  vat_number text,
  registered_address text,
  phone text,
  email text,
  website text,
  logo_light_path text,
  logo_dark_path text,
  favicon_path text,
  base_currency text not null default 'GHS',
  timezone text not null default 'Africa/Accra',
  date_format text not null default 'DD/MM/YYYY',
  bank_details text,
  momo_details text,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,
  name text not null,
  address text,
  phone text,
  email text,
  gps_lat numeric(10,7),
  gps_lng numeric(10,7),
  geofence_radius_m integer not null default 150,
  default_warehouse_id uuid,
  default_sales_bin_id uuid,
  in_transit_bin_id uuid,
  allow_negative_stock boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, code)
);

create table warehouses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  code text not null,
  name text not null,
  is_in_transit boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, branch_id, code)
);

create table bins (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  warehouse_id uuid not null references warehouses(id),
  code text not null,
  description text,
  bin_type bin_type not null default 'storage',
  is_sellable boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, branch_id, code)
);

alter table branches add constraint branches_default_wh_fk foreign key (default_warehouse_id) references warehouses(id);
alter table branches add constraint branches_default_bin_fk foreign key (default_sales_bin_id) references bins(id);
alter table branches add constraint branches_transit_bin_fk foreign key (in_transit_bin_id) references bins(id);

create table profiles (
  id uuid primary key,                     -- = auth.users.id
  org_id uuid not null references organizations(id),
  full_name text not null,
  email text,
  phone text,
  employee_id uuid,                        -- FK added in 0013
  default_branch_id uuid references branches(id),
  selected_branch_id uuid references branches(id),  -- null = consolidated (all-branch users only)
  max_discount_pct numeric(9,4) not null default 0,
  pin_hash text,                           -- manager override PIN (crypt)
  must_change_password boolean not null default true,
  print_format text not null default 'a4',
  ui_prefs jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table permissions (
  code text primary key,
  module text not null,
  description text not null,
  is_sensitive boolean not null default false
);

create table roles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,
  name text not null,
  description text,
  is_system boolean not null default false,
  portal_only boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, code)
);

create table role_permissions (
  role_id uuid not null references roles(id) on delete cascade,
  permission_code text not null references permissions(code) on delete cascade,
  org_id uuid not null references organizations(id),
  primary key (role_id, permission_code)
);

create table user_roles (
  user_id uuid not null references profiles(id) on delete cascade,
  role_id uuid not null references roles(id) on delete cascade,
  org_id uuid not null references organizations(id),
  primary key (user_id, role_id)
);

create table user_branches (
  user_id uuid not null references profiles(id) on delete cascade,
  branch_id uuid not null references branches(id) on delete cascade,
  org_id uuid not null references organizations(id),
  is_default boolean not null default false,
  is_manager boolean not null default false,
  primary key (user_id, branch_id)
);
create unique index user_branches_one_default on user_branches(user_id) where is_default;

create table portal_identities (
  user_id uuid primary key,                -- auth.users.id
  org_id uuid not null references organizations(id),
  kind portal_kind not null,
  phone text not null,
  customer_id uuid,
  contact_id uuid,
  driver_id uuid,
  employee_id uuid,
  created_at timestamptz not null default now()
);

create table settings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create unique index settings_org_key on settings(org_id, key) where branch_id is null;
create unique index settings_branch_key on settings(org_id, branch_id, key) where branch_id is not null;

create table number_sequences (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  doc_type text not null,
  prefix text not null,
  include_year boolean not null default true,
  padding integer not null default 6,
  year integer,
  next_no bigint not null default 1,
  reset_yearly boolean not null default true,
  updated_at timestamptz not null default now()
);
create unique index number_sequences_key on number_sequences(org_id, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid), doc_type);

-- Approval engine
create table approval_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,                -- DISCOUNT_OVER_LIMIT, CREDIT_OVERRIDE, ADJUSTMENT_VALUE, MANUAL_JOURNAL, VOID, DRIVER_PAYOUT, VENDOR_PAYMENT, ADVANCE_REFUND, RECEIPT_REVERSAL, PRICE_CHANGE, PRICE_OVERRIDE
  description text not null,
  threshold numeric(18,2) not null default 0,
  approver_permission text not null references permissions(code),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, code)
);

create table approvals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  rule_code text not null,
  doc_type text not null,
  doc_id uuid not null,
  doc_no text,
  amount numeric(18,2),
  details jsonb not null default '{}'::jsonb,
  status approval_status not null default 'pending',
  requested_by uuid,
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  decision_comment text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index approvals_doc on approvals(doc_type, doc_id);
create index approvals_pending on approvals(org_id, status) where status = 'pending';

create table approval_log (
  id bigserial primary key,
  approval_id uuid not null references approvals(id),
  org_id uuid not null references organizations(id),
  action text not null,
  actor uuid,
  comment text,
  at timestamptz not null default now()
);

-- Audit
create table audit_log (
  id bigserial primary key,
  org_id uuid,
  table_name text not null,
  record_id uuid,
  action text not null,            -- INSERT/UPDATE/DELETE/POST/LOGIN/...
  actor uuid,
  at timestamptz not null default now(),
  old_values jsonb,
  new_values jsonb,
  changed_fields text[]
);
create index audit_log_table_rec on audit_log(table_name, record_id);
create index audit_log_org_at on audit_log(org_id, at desc);
create index audit_log_actor on audit_log(actor, at desc);

create table login_history (
  id bigserial primary key,
  org_id uuid,
  user_id uuid not null,
  at timestamptz not null default now(),
  ip text,
  user_agent text,
  success boolean not null default true,
  method text
);
create index login_history_user on login_history(user_id, at desc);

create table attachments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  entity_type text not null,
  entity_id uuid not null,
  bucket text not null default 'attachments',
  path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index attachments_entity on attachments(entity_type, entity_id);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  user_id uuid not null references profiles(id) on delete cascade,
  event text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_unread on notifications(user_id, created_at desc) where read_at is null;

create table notification_prefs (
  user_id uuid not null references profiles(id) on delete cascade,
  org_id uuid not null references organizations(id),
  event text not null,
  in_app boolean not null default true,
  email boolean not null default false,
  sms boolean not null default false,
  primary key (user_id, event)
);

create table comments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  entity_type text not null,
  entity_id uuid not null,
  body text not null,
  mentions uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index comments_entity on comments(entity_type, entity_id, created_at);

create table import_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  entity text not null,
  file_name text,
  dry_run boolean not null default false,
  total_rows integer not null default 0,
  inserted integer not null default 0,
  updated integer not null default 0,
  failed integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table changelog_entries (
  id uuid primary key default gen_random_uuid(),
  version text not null,
  released_on date not null,
  title text not null,
  body text not null
);

create table payment_terms (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,
  name text not null,
  days integer not null default 0,
  is_cash boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, code)
);

create index branches_org on branches(org_id);
create index warehouses_branch on warehouses(branch_id);
create index bins_warehouse on bins(warehouse_id);
create index bins_branch on bins(branch_id);
create index profiles_org on profiles(org_id);
create index user_branches_branch on user_branches(branch_id);
create index user_roles_role on user_roles(role_id);
create index role_permissions_perm on role_permissions(permission_code);
