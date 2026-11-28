-- 0004_masters.sql
-- Company-wide masters: tax setup, price tiers, customers, vendors, products, prices.
set search_path to public, extensions;

-- ---------------------------------------------------------------- taxes (rates are configurable, never hard-coded)
create table tax_rates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,                        -- VAT, NHIL, GETFUND
  name text not null,
  rate numeric(9,4) not null check (rate >= 0 and rate < 1),   -- 0.1500 = 15%
  effective_from date not null,
  effective_to date,
  output_account_id uuid,                    -- FK added in 0005
  input_account_id uuid,
  is_recoverable boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (effective_to is null or effective_to >= effective_from)
);
create index tax_rates_lookup on tax_rates(org_id, code, effective_from);

create table tax_groups (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,                        -- STANDARD, ZERO, EXEMPT
  name text not null,
  tax_class tax_class not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, tax_class)
);

create table tax_group_rates (
  tax_group_id uuid not null references tax_groups(id) on delete cascade,
  tax_code text not null,
  org_id uuid not null references organizations(id),
  primary key (tax_group_id, tax_code)
);

-- ---------------------------------------------------------------- price tiers
create table price_tiers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,                        -- GENERAL, DEALER, PLATINUM, SPECIAL
  name text not null,
  method price_method not null default 'markup',
  value numeric(18,4) not null default 0,    -- % for markup/margin (e.g. 15 = 15%), GHS for add-on
  rounding rounding_rule not null default 'none',
  tax_inclusive boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, code),
  check (method <> 'margin' or value < 100)
);

-- ---------------------------------------------------------------- customers
create table customers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,
  customer_type customer_type not null default 'individual',
  first_name text,
  last_name text,
  trading_name text,
  display_name text generated always as (
    coalesce(nullif(trading_name, ''), trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')))
  ) stored,
  registration_no text,
  tin text,
  phone text,
  phone2 text,
  email text,
  date_of_birth date,
  ghana_card_no text,
  address text,
  digital_address text,
  gps_lat numeric(10,7),
  gps_lng numeric(10,7),
  billing_address text,
  delivery_address text,
  price_tier_id uuid not null references price_tiers(id),
  credit_limit numeric(18,2) not null default 0 check (credit_limit >= 0),
  payment_terms_id uuid references payment_terms(id),
  credit_mode credit_mode not null default 'block',
  block_when_overdue_days integer,           -- null = do not block on overdue
  is_tax_exempt boolean not null default false,
  exemption_cert_no text,
  exemption_expiry date,
  exemption_cert_path text,
  wht_applicable boolean not null default false,
  home_branch_id uuid references branches(id),
  sales_rep_id uuid references profiles(id),
  tags text[] not null default '{}',
  sms_opt_in boolean not null default true,
  sms_opted_out_at timestamptz,
  preferred_print_format text,
  is_walk_in boolean not null default false,
  walk_in_branch_id uuid references branches(id),
  bounced_cheque_count integer not null default 0,
  loyalty_points numeric(18,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, code),
  check (customer_type = 'business' or coalesce(first_name, '') <> '' or coalesce(trading_name, '') <> ''),
  check (not is_tax_exempt or coalesce(exemption_cert_no, '') <> '')
);
create unique index customers_one_walkin_per_branch on customers(walk_in_branch_id) where is_walk_in;
create index customers_name_trgm on customers using gin (display_name gin_trgm_ops);
create index customers_phone on customers(phone);
create index customers_tier on customers(price_tier_id);
create index customers_home_branch on customers(home_branch_id);
create index customers_rep on customers(sales_rep_id);

create table customer_contacts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  customer_id uuid not null references customers(id) on delete cascade,
  name text not null,
  role text,
  phone text,
  email text,
  portal_enabled boolean not null default false,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index customer_contacts_customer on customer_contacts(customer_id);
create index customer_contacts_phone on customer_contacts(phone);

-- ---------------------------------------------------------------- vendors
create table vendors (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,
  name text not null,
  tin text,
  phone text,
  email text,
  address text,
  payment_terms_id uuid references payment_terms(id),
  default_account_id uuid,                   -- FK added in 0005
  bank_name text,
  bank_account_name text,
  bank_account_no text,
  momo_number text,
  momo_network text,
  wht_applicable boolean not null default false,
  wht_rate numeric(9,4),                     -- null = org default
  tags text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, code)
);
create index vendors_name_trgm on vendors using gin (name gin_trgm_ops);

create table vendor_contacts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  vendor_id uuid not null references vendors(id) on delete cascade,
  name text not null,
  role text,
  phone text,
  email text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index vendor_contacts_vendor on vendor_contacts(vendor_id);

-- ---------------------------------------------------------------- products
create table product_categories (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,
  name text not null,
  parent_id uuid references product_categories(id),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, code)
);

create table units (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,
  name text not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, code)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  sku text not null,
  name text not null,
  description text,
  category_id uuid references product_categories(id),
  brand text,
  unit_id uuid references units(id),
  tax_class tax_class not null default 'standard',
  is_serial_tracked boolean not null default false,
  is_batch_tracked boolean not null default false,
  is_service boolean not null default false,
  avg_cost numeric(18,4) not null default 0 check (avg_cost >= 0),
  last_cost numeric(18,4),
  default_reorder_level numeric(18,3) not null default 0,
  default_reorder_qty numeric(18,3) not null default 0,
  primary_image_path text,
  thumb_path text,
  is_active boolean not null default true,
  show_in_store boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, sku)
);
create index products_name_trgm on products using gin (name gin_trgm_ops);
create index products_sku_trgm on products using gin (sku gin_trgm_ops);
create index products_category on products(category_id);
create index products_unit on products(unit_id);

create table product_barcodes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  product_id uuid not null references products(id) on delete cascade,
  barcode text not null,
  unit_id uuid references units(id),
  pack_qty numeric(18,3) not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, barcode)
);
create index product_barcodes_product on product_barcodes(product_id);

create table product_units (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  product_id uuid not null references products(id) on delete cascade,
  unit_id uuid not null references units(id),
  factor numeric(18,3) not null check (factor > 0),    -- carton = 12 pcs
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (product_id, unit_id)
);

create table product_images (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  product_id uuid not null references products(id) on delete cascade,
  path text not null,
  thumb_path text,
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index product_images_product on product_images(product_id);
create unique index product_images_one_primary on product_images(product_id) where is_primary;

create table product_reorder_levels (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  product_id uuid not null references products(id) on delete cascade,
  reorder_level numeric(18,3) not null default 0,
  reorder_qty numeric(18,3) not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (branch_id, product_id)
);

-- Price rules: tier default (category_id and product_id null), category override, product override.
create table price_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  price_tier_id uuid not null references price_tiers(id) on delete cascade,
  category_id uuid references product_categories(id),
  product_id uuid references products(id) on delete cascade,
  method price_method not null,
  value numeric(18,4) not null default 0,
  rounding rounding_rule,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (category_id is null or product_id is null),
  check (method <> 'margin' or value < 100)
);
create unique index price_rules_cat on price_rules(price_tier_id, category_id) where category_id is not null;
create unique index price_rules_prod on price_rules(price_tier_id, product_id) where product_id is not null;

create table product_prices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  product_id uuid not null references products(id) on delete cascade,
  price_tier_id uuid not null references price_tiers(id),
  price numeric(18,2) not null check (price >= 0),
  is_manual boolean not null default false,
  computed_from_cost numeric(18,4),
  effective_from timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (product_id, price_tier_id)
);
create index product_prices_tier on product_prices(price_tier_id);

create table price_history (
  id bigserial primary key,
  org_id uuid not null references organizations(id),
  product_id uuid not null references products(id) on delete cascade,
  price_tier_id uuid not null references price_tiers(id),
  old_price numeric(18,2),
  new_price numeric(18,2) not null,
  cost_basis numeric(18,4),
  reason text,
  effective_from timestamptz not null default now(),
  changed_by uuid
);
create index price_history_product on price_history(product_id, effective_from desc);

create table cost_history (
  id bigserial primary key,
  org_id uuid not null references organizations(id),
  product_id uuid not null references products(id) on delete cascade,
  old_cost numeric(18,4),
  new_cost numeric(18,4) not null,
  source_type text,
  source_id uuid,
  changed_at timestamptz not null default now(),
  changed_by uuid
);
create index cost_history_product on cost_history(product_id, changed_at desc);

create table price_recalc_queue (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  product_id uuid not null references products(id) on delete cascade,
  price_tier_id uuid not null references price_tiers(id),
  current_price numeric(18,2),
  proposed_price numeric(18,2) not null,
  cost_basis numeric(18,4) not null,
  status approval_status not null default 'pending',
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz
);
create unique index price_recalc_queue_pending on price_recalc_queue(product_id, price_tier_id) where status = 'pending';

-- Time-boxed promotions (optional module)
create table promotions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  name text not null,
  price_tier_id uuid references price_tiers(id),
  category_id uuid references product_categories(id),
  product_id uuid references products(id),
  discount_pct numeric(9,4),
  fixed_price numeric(18,2),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (ends_at > starts_at),
  check (discount_pct is not null or fixed_price is not null)
);
