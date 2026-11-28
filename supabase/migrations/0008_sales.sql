-- 0008_sales.sql
-- Proformas, sales invoices, credit control, cashier discount rule, POS, till sessions, returns, online orders.
set search_path to public, extensions;

-- ---------------------------------------------------------------- shared document calculator
-- p_lines: [{"qty":..,"unit_price":..,"line_discount":..,"tax_class":"standard","price_includes_tax":false}]
-- Returns subtotal (ex-tax, after line discounts), invoice discount spread pro rata, taxable per line,
-- taxes per code (Ghana: VAT, NHIL, GETFund all on the same taxable value) and the grand total.
create or replace function calc_document(p_org uuid, p_date date, p_exempt boolean, p_lines jsonb, p_invoice_discount numeric)
returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  l jsonb; i integer := 0; n integer; v_gross numeric; v_net numeric; v_rates numeric; v_class tax_class;
  v_sub numeric := 0; v_disc numeric := round(coalesce(p_invoice_discount, 0), 2); v_alloc numeric; v_alloc_sum numeric := 0;
  v_out jsonb := '[]'::jsonb; v_taxin jsonb := '[]'::jsonb; v_taxable_total numeric := 0; v_taxes jsonb; v_tax_total numeric;
  v_rounding text := setting_text(p_org, 'tax_rounding', 'invoice'); v_line_disc_total numeric := 0; v_tmp jsonb := '[]'::jsonb;
begin
  n := jsonb_array_length(coalesce(p_lines, '[]'::jsonb));
  if v_disc < 0 then raise exception 'Invoice discount cannot be negative'; end if;
  -- pass 1: net ex-tax per line
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    i := i + 1;
    if coalesce((l ->> 'qty')::numeric, 0) <= 0 then raise exception 'Line %: quantity must be greater than zero', i; end if;
    if coalesce((l ->> 'unit_price')::numeric, 0) < 0 then raise exception 'Line %: price cannot be negative', i; end if;
    v_gross := round((l ->> 'qty')::numeric * (l ->> 'unit_price')::numeric, 2) - round(coalesce((l ->> 'line_discount')::numeric, 0), 2);
    if v_gross < 0 then raise exception 'Line %: discount exceeds the line amount', i; end if;
    v_class := coalesce((l ->> 'tax_class')::tax_class, 'standard');
    if coalesce((l ->> 'price_includes_tax')::boolean, false) then
      v_rates := tax_rate_sum(p_org, v_class, p_date);
      v_net := round(v_gross / (1 + v_rates), 2);
    else
      v_net := v_gross;
    end if;
    v_sub := v_sub + v_net;
    v_line_disc_total := v_line_disc_total + round(coalesce((l ->> 'line_discount')::numeric, 0), 2);
    v_tmp := v_tmp || jsonb_build_object('idx', i, 'gross', v_gross, 'net', v_net,
               'tax_class', case when p_exempt then 'exempt' else v_class::text end);
  end loop;
  if v_disc > v_sub then raise exception 'Invoice discount (%) exceeds the subtotal (%)', v_disc, v_sub; end if;
  -- pass 2: spread the invoice discount (last line takes the rounding remainder)
  i := 0;
  for l in select * from jsonb_array_elements(v_tmp) loop
    i := i + 1;
    if i = n then v_alloc := v_disc - v_alloc_sum;
    elsif v_sub = 0 then v_alloc := 0;
    else v_alloc := round(v_disc * (l ->> 'net')::numeric / v_sub, 2); end if;
    v_alloc_sum := v_alloc_sum + v_alloc;
    v_out := v_out || (l || jsonb_build_object('discount_alloc', v_alloc, 'taxable', (l ->> 'net')::numeric - v_alloc));
    v_taxin := v_taxin || jsonb_build_object('tax_class', l ->> 'tax_class', 'taxable', (l ->> 'net')::numeric - v_alloc);
    v_taxable_total := v_taxable_total + (l ->> 'net')::numeric - v_alloc;
  end loop;
  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb), coalesce(sum(t.amount), 0) into v_taxes, v_tax_total
    from calc_tax_breakdown(p_org, p_date, v_taxin, v_rounding) t;
  -- per-line tax share (for reporting/credit notes), proportional to taxable
  return jsonb_build_object(
    'lines', v_out, 'subtotal', v_sub, 'line_discount_total', v_line_disc_total, 'invoice_discount', v_disc,
    'taxable_total', v_taxable_total, 'taxes', v_taxes, 'tax_total', v_tax_total,
    'grand_total', v_taxable_total + v_tax_total);
end $$;

-- Public preview (same maths as posting; used by the UI for live totals).
create or replace function preview_document_totals(p_date date, p_customer uuid, p_lines jsonb, p_invoice_discount numeric)
returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_exempt boolean;
begin
  select is_tax_exempt into v_exempt from customers where id = p_customer and org_id = auth_org_id();
  return calc_document(auth_org_id(), coalesce(p_date, local_today(auth_org_id())), coalesce(v_exempt, false), p_lines, p_invoice_discount);
end $$;

-- ---------------------------------------------------------------- proformas
create table proformas (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  valid_until date,
  customer_id uuid not null references customers(id),
  contact_id uuid references customer_contacts(id),
  price_tier_id uuid references price_tiers(id),
  sales_rep_id uuid references profiles(id),
  status doc_status not null default 'draft',
  response text not null default 'pending' check (response in ('pending', 'accepted', 'declined', 'expired')),
  responded_at timestamptz,
  response_note text,
  converted_invoice_id uuid,
  converted_at timestamptz,
  crm_lead_id uuid,
  notes text,
  terms text,
  subtotal numeric(18,2) not null default 0,
  line_discount_total numeric(18,2) not null default 0,
  invoice_discount numeric(18,2) not null default 0,
  taxable_total numeric(18,2) not null default 0,
  tax_total numeric(18,2) not null default 0,
  grand_total numeric(18,2) not null default 0,
  taxes jsonb not null default '[]'::jsonb,
  public_token text unique default encode(gen_random_bytes(18), 'hex'),
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index proformas_branch_date on proformas(branch_id, doc_date);
create index proformas_customer on proformas(customer_id);
create index proformas_status on proformas(status);

create table proforma_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  proforma_id uuid not null references proformas(id) on delete cascade,
  line_no integer not null,
  product_id uuid references products(id),
  description text,
  qty numeric(18,3) not null check (qty > 0),
  unit_price numeric(18,2) not null,
  price_includes_tax boolean not null default false,
  line_discount numeric(18,2) not null default 0,
  tax_class tax_class not null default 'standard',
  net_amount numeric(18,2) not null default 0,
  discount_alloc numeric(18,2) not null default 0,
  taxable numeric(18,2) not null default 0
);
create index proforma_lines_proforma on proforma_lines(proforma_id);
create index proforma_lines_product on proforma_lines(product_id);

-- ---------------------------------------------------------------- invoices
create table sales_invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  due_date date,
  customer_id uuid not null references customers(id),
  contact_id uuid references customer_contacts(id),
  price_tier_id uuid references price_tiers(id),
  payment_terms_id uuid references payment_terms(id),
  terms_days integer not null default 0,
  sales_rep_id uuid references profiles(id),
  is_tax_exempt boolean not null default false,
  exemption_cert_no text,
  seller_tin text,
  buyer_tin text,
  proforma_id uuid references proformas(id),
  online_order_id uuid,
  till_session_id uuid,
  is_pos boolean not null default false,
  offline_ref text unique,
  status doc_status not null default 'draft',
  subtotal numeric(18,2) not null default 0,
  line_discount_total numeric(18,2) not null default 0,
  invoice_discount numeric(18,2) not null default 0,
  taxable_total numeric(18,2) not null default 0,
  tax_total numeric(18,2) not null default 0,
  grand_total numeric(18,2) not null default 0,
  cogs_total numeric(18,2) not null default 0,
  notes text,
  terms text,
  journal_id uuid references journals(id),
  public_token text unique default encode(gen_random_bytes(18), 'hex'),
  voided_at timestamptz,
  void_reason text,
  reversal_of_id uuid references sales_invoices(id),
  reversed_by_id uuid,
  print_count integer not null default 0,
  sms_sent_at timestamptz,
  einvoice_status text,
  einvoice_ref text,
  validated_at timestamptz,
  validated_by uuid,
  posted_at timestamptz,
  posted_by uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index sales_invoices_branch_date on sales_invoices(branch_id, doc_date);
create index sales_invoices_customer on sales_invoices(customer_id);
create index sales_invoices_status on sales_invoices(status);
create index sales_invoices_due on sales_invoices(due_date) where status = 'posted';
create index sales_invoices_rep on sales_invoices(sales_rep_id);
create index sales_invoices_till on sales_invoices(till_session_id);
create unique index sales_invoices_doc_no on sales_invoices(org_id, doc_no) where doc_no is not null;
alter table proformas add constraint proformas_converted_fk foreign key (converted_invoice_id) references sales_invoices(id);

create table sales_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  invoice_id uuid not null references sales_invoices(id) on delete cascade,
  line_no integer not null,
  product_id uuid references products(id),
  description text,
  bin_id uuid references bins(id),
  qty numeric(18,3) not null check (qty > 0),
  unit_price numeric(18,2) not null check (unit_price >= 0),
  tier_price numeric(18,2),
  price_overridden boolean not null default false,
  price_includes_tax boolean not null default false,
  line_discount numeric(18,2) not null default 0 check (line_discount >= 0),
  tax_class tax_class not null default 'standard',
  net_amount numeric(18,2) not null default 0,
  discount_alloc numeric(18,2) not null default 0,
  taxable numeric(18,2) not null default 0,
  unit_cost numeric(18,4),
  serial_warning boolean not null default false
);
create index sales_invoice_lines_invoice on sales_invoice_lines(invoice_id);
create index sales_invoice_lines_product on sales_invoice_lines(product_id);
create index sales_invoice_lines_bin on sales_invoice_lines(bin_id);

create table sales_invoice_line_serials (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  line_id uuid not null references sales_invoice_lines(id) on delete cascade,
  serial_no text not null,
  unique (line_id, serial_no)
);
create index sales_invoice_line_serials_serial on sales_invoice_line_serials(serial_no);

create table sales_invoice_taxes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  invoice_id uuid not null references sales_invoices(id) on delete cascade,
  code text not null,
  name text not null,
  rate numeric(9,4) not null,
  taxable numeric(18,2) not null,
  amount numeric(18,2) not null,
  account_id uuid references accounts(id)
);
create index sales_invoice_taxes_invoice on sales_invoice_taxes(invoice_id);

create trigger sales_invoices_immutable before update or delete on sales_invoices
  for each row execute function trg_block_posted_header('reversed_by_id', 'voided_at', 'void_reason', 'print_count', 'sms_sent_at', 'einvoice_status', 'einvoice_ref');
create trigger sales_invoice_lines_immutable before update or delete on sales_invoice_lines
  for each row execute function trg_block_posted_lines('sales_invoices', 'invoice_id');
create trigger proformas_immutable before update or delete on proformas
  for each row execute function trg_block_posted_header('response', 'responded_at', 'response_note', 'converted_invoice_id', 'converted_at');

create table discount_overrides (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  invoice_id uuid not null references sales_invoices(id) on delete cascade,
  discount_amount numeric(18,2) not null,
  discount_pct numeric(9,4) not null,
  limit_pct numeric(9,4) not null,
  method text not null check (method in ('pin', 'approval')),
  approved_by uuid not null,
  requested_by uuid,
  approval_id uuid references approvals(id),
  created_at timestamptz not null default now()
);
create index discount_overrides_invoice on discount_overrides(invoice_id);

-- ---------------------------------------------------------------- till sessions
create table till_sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  user_id uuid not null references profiles(id),
  doc_no text,
  opened_at timestamptz not null default now(),
  opening_float numeric(18,2) not null default 0 check (opening_float >= 0),
  closed_at timestamptz,
  denominations jsonb,
  counted_cash numeric(18,2),
  expected_cash numeric(18,2),
  variance numeric(18,2),
  status till_status not null default 'open',
  z_report jsonb,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create unique index till_sessions_one_open on till_sessions(user_id, branch_id) where status = 'open';
create index till_sessions_branch on till_sessions(branch_id, opened_at);
alter table sales_invoices add constraint sales_invoices_till_fk foreign key (till_session_id) references till_sessions(id);

-- ---------------------------------------------------------------- credit notes and returns
create table credit_notes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  customer_id uuid not null references customers(id),
  invoice_id uuid references sales_invoices(id),
  reason text not null,
  restock boolean not null default true,
  refund_method payment_method,          -- null = credit the account
  refund_account_id uuid references bank_accounts(id),
  is_void boolean not null default false,
  status doc_status not null default 'draft',
  subtotal numeric(18,2) not null default 0,
  taxable_total numeric(18,2) not null default 0,
  tax_total numeric(18,2) not null default 0,
  grand_total numeric(18,2) not null default 0,
  cost_total numeric(18,2) not null default 0,
  taxes jsonb not null default '[]'::jsonb,
  journal_id uuid references journals(id),
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index credit_notes_branch_date on credit_notes(branch_id, doc_date);
create index credit_notes_customer on credit_notes(customer_id);
create index credit_notes_invoice on credit_notes(invoice_id);
create unique index credit_notes_doc_no on credit_notes(org_id, doc_no) where doc_no is not null;

create table credit_note_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  credit_note_id uuid not null references credit_notes(id) on delete cascade,
  line_no integer not null,
  invoice_line_id uuid references sales_invoice_lines(id),
  product_id uuid references products(id),
  description text,
  bin_id uuid references bins(id),
  qty numeric(18,3) not null check (qty > 0),
  unit_price numeric(18,2) not null,
  price_includes_tax boolean not null default false,
  tax_class tax_class not null default 'standard',
  taxable numeric(18,2) not null default 0,
  unit_cost numeric(18,4),
  serials text[] not null default '{}'
);
create index credit_note_lines_cn on credit_note_lines(credit_note_id);
create index credit_note_lines_product on credit_note_lines(product_id);

create trigger credit_notes_immutable before update or delete on credit_notes
  for each row execute function trg_block_posted_header();
create trigger credit_note_lines_immutable before update or delete on credit_note_lines
  for each row execute function trg_block_posted_lines('credit_notes', 'credit_note_id');

create table delivery_notes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  invoice_id uuid not null references sales_invoices(id),
  delivery_address text,
  recipient_name text,
  recipient_phone text,
  job_order_id uuid,
  status text not null default 'pending' check (status in ('pending', 'dispatched', 'delivered', 'cancelled')),
  delivered_at timestamptz,
  signature_path text,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index delivery_notes_invoice on delivery_notes(invoice_id);
create index delivery_notes_branch on delivery_notes(branch_id);

-- ---------------------------------------------------------------- online orders
create table online_orders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  customer_id uuid not null references customers(id),
  contact_name text,
  contact_phone text,
  fulfilment text not null default 'pickup' check (fulfilment in ('pickup', 'delivery')),
  delivery_address text,
  delivery_gps text,
  pay_method text not null default 'on_delivery' check (pay_method in ('online', 'on_delivery')),
  status online_order_status not null default 'new',
  subtotal numeric(18,2) not null default 0,
  tax_total numeric(18,2) not null default 0,
  delivery_charge numeric(18,2) not null default 0,
  grand_total numeric(18,2) not null default 0,
  paid_amount numeric(18,2) not null default 0,
  invoice_id uuid references sales_invoices(id),
  job_order_id uuid,
  notes text,
  cancel_reason text,
  status_history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index online_orders_branch on online_orders(branch_id, created_at);
create index online_orders_customer on online_orders(customer_id);
create index online_orders_status on online_orders(status);
alter table sales_invoices add constraint sales_invoices_order_fk foreign key (online_order_id) references online_orders(id);

create table online_order_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  order_id uuid not null references online_orders(id) on delete cascade,
  line_no integer not null,
  product_id uuid not null references products(id),
  qty numeric(18,3) not null check (qty > 0),
  unit_price numeric(18,2) not null,
  price_includes_tax boolean not null default false,
  reserved_bin_id uuid references bins(id),
  reserved_qty numeric(18,3) not null default 0
);
create index online_order_lines_order on online_order_lines(order_id);
create index online_order_lines_product on online_order_lines(product_id);

-- ---------------------------------------------------------------- invoice saving (server-computed)
create or replace function recalc_invoice(p_id uuid) returns sales_invoices
language plpgsql security definer set search_path = public, extensions as $$
declare inv sales_invoices%rowtype; v_calc jsonb; v_lines jsonb; r jsonb; v_ids uuid[];
begin
  select * into inv from sales_invoices where id = p_id;
  select coalesce(jsonb_agg(jsonb_build_object('qty', qty, 'unit_price', unit_price, 'line_discount', line_discount,
                    'tax_class', tax_class, 'price_includes_tax', price_includes_tax) order by line_no), '[]'::jsonb),
         array_agg(id order by line_no)
    into v_lines, v_ids from sales_invoice_lines where invoice_id = p_id;
  v_calc := calc_document(inv.org_id, inv.doc_date, inv.is_tax_exempt, v_lines, inv.invoice_discount);
  for r in select * from jsonb_array_elements(v_calc -> 'lines') loop
    update sales_invoice_lines set net_amount = (r ->> 'net')::numeric, discount_alloc = (r ->> 'discount_alloc')::numeric,
           taxable = (r ->> 'taxable')::numeric
     where id = v_ids[(r ->> 'idx')::integer];
  end loop;
  delete from sales_invoice_taxes where invoice_id = p_id;
  insert into sales_invoice_taxes(org_id, invoice_id, code, name, rate, taxable, amount, account_id)
  select inv.org_id, p_id, t ->> 'code', t ->> 'name', (t ->> 'rate')::numeric, (t ->> 'taxable')::numeric, (t ->> 'amount')::numeric,
         (t ->> 'output_account_id')::uuid
    from jsonb_array_elements(v_calc -> 'taxes') t where (t ->> 'amount')::numeric <> 0 or (t ->> 'rate')::numeric > 0;
  update sales_invoices set subtotal = (v_calc ->> 'subtotal')::numeric, line_discount_total = (v_calc ->> 'line_discount_total')::numeric,
         taxable_total = (v_calc ->> 'taxable_total')::numeric, tax_total = (v_calc ->> 'tax_total')::numeric,
         grand_total = (v_calc ->> 'grand_total')::numeric
   where id = p_id returning * into inv;
  return inv;
end $$;

-- The user's effective discount limit (% of subtotal) for a customer.
create or replace function discount_limit_pct(p_customer uuid) returns numeric
language plpgsql stable security definer set search_path = public, extensions as $$
declare c customers%rowtype; v_tier text; v_cashier numeric := 0; v_profile numeric;
begin
  if has_permission('sales.discount.unlimited') then return 100; end if;
  select * into c from customers where id = p_customer;
  select code into v_tier from price_tiers where id = c.price_tier_id;
  if has_permission('sales.discount.cashier') and (c.is_walk_in or v_tier = 'GENERAL') then
    v_cashier := setting_num(c.org_id, 'cashier_discount_pct', 3);
  end if;
  select max_discount_pct into v_profile from profiles where id = auth.uid();
  return greatest(v_cashier, coalesce(v_profile, 0));
end $$;

-- Validates the discounts on an invoice for the current user. Never trusts the client.
create or replace function validate_discount(p_invoice uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare inv sales_invoices%rowtype; v_base numeric; v_total_disc numeric; v_pct numeric; v_limit numeric; v_allowed numeric;
begin
  select * into inv from sales_invoices where id = p_invoice;
  v_total_disc := inv.invoice_discount + inv.line_discount_total;
  if v_total_disc = 0 then return jsonb_build_object('ok', true, 'pct', 0); end if;
  -- base = subtotal before any discount (ex-tax)
  v_base := inv.subtotal + inv.line_discount_total;
  v_pct := case when v_base = 0 then 0 else round(v_total_disc / v_base * 100, 4) end;
  v_limit := discount_limit_pct(inv.customer_id);
  v_allowed := round(v_base * v_limit / 100, 2);
  if v_total_disc <= v_allowed then
    return jsonb_build_object('ok', true, 'pct', v_pct, 'limit_pct', v_limit);
  end if;
  if exists (select 1 from discount_overrides where invoice_id = p_invoice and discount_amount >= v_total_disc) then
    return jsonb_build_object('ok', true, 'pct', v_pct, 'limit_pct', v_limit, 'override', true);
  end if;
  return jsonb_build_object('ok', false, 'pct', v_pct, 'limit_pct', v_limit, 'discount', v_total_disc, 'allowed', v_allowed,
    'requires_override', v_limit > 0 or has_permission('sales.discount.cashier') or has_permission('sales.discount.line'),
    'message', case when v_limit = 0 then 'You are not allowed to give a discount to this customer'
                    else format('Discount %s%% exceeds your limit of %s%%; a manager override is required', round(v_pct, 2), round(v_limit, 2)) end);
end $$;

-- Saves (creates or updates) a draft invoice. All prices, permissions and totals are checked here.
-- p: {"id"?, "branch_id", "customer_id", "doc_date", "payment_terms_id"?, "invoice_discount", "notes", "terms",
--     "sales_rep_id"?, "proforma_id"?, "online_order_id"?, "is_pos"?, "till_session_id"?, "offline_ref"?,
--     "lines":[{"product_id","description","bin_id","qty","unit_price"?,"line_discount","serials":[..]}]}
create or replace function save_sales_invoice(p jsonb) returns sales_invoices
language plpgsql security definer set search_path = public, extensions as $$
declare
  inv sales_invoices%rowtype; c customers%rowtype; v_org uuid := auth_org_id(); v_id uuid := nullif(p ->> 'id', '')::uuid;
  l jsonb; i integer := 0; pr products%rowtype; v_tier_price numeric; v_price numeric; v_tier price_tiers%rowtype;
  v_line uuid; v_bin uuid; s text; v_branch uuid := (p ->> 'branch_id')::uuid; v_terms payment_terms%rowtype;
  v_disc numeric := round(coalesce((p ->> 'invoice_discount')::numeric, 0), 2); v_ld numeric; v_check jsonb;
begin
  perform require_permission('sales.edit');
  if v_id is not null then
    select * into inv from sales_invoices where id = v_id for update;
    if not found or inv.org_id <> v_org then raise exception 'Invoice not found'; end if;
    if inv.status <> 'draft' then raise exception 'Only draft invoices can be edited'; end if;
    v_branch := inv.branch_id;
  end if;
  perform require_branch(v_branch);
  select * into c from customers where id = (p ->> 'customer_id')::uuid and org_id = v_org;
  if not found then raise exception 'Customer not found'; end if;
  if not c.is_active then raise exception 'Customer % is inactive', c.display_name; end if;
  if c.is_walk_in and c.walk_in_branch_id <> v_branch then raise exception 'Use the walk-in customer of this branch'; end if;
  select * into v_tier from price_tiers where id = c.price_tier_id;
  select * into v_terms from payment_terms where id = coalesce((p ->> 'payment_terms_id')::uuid, c.payment_terms_id);

  if v_disc > 0 and discount_limit_pct(c.id) = 0 and not has_permission('sales.discount.approve') then
    raise exception 'Discounts are not available to you for customer % (% tier)', c.display_name, v_tier.name using errcode = '42501';
  end if;

  if v_id is null then
    insert into sales_invoices(org_id, branch_id, customer_id, created_by) values (v_org, v_branch, c.id, auth.uid()) returning * into inv;
  end if;
  update sales_invoices set
    customer_id = c.id,
    contact_id = nullif(p ->> 'contact_id', '')::uuid,
    doc_date = coalesce((p ->> 'doc_date')::date, local_today(v_org)),
    price_tier_id = c.price_tier_id,
    payment_terms_id = v_terms.id,
    terms_days = case when c.is_walk_in then 0 else coalesce(v_terms.days, 0) end,
    sales_rep_id = coalesce(nullif(p ->> 'sales_rep_id', '')::uuid, c.sales_rep_id, auth.uid()),
    is_tax_exempt = c.is_tax_exempt and (c.exemption_expiry is null or c.exemption_expiry >= coalesce((p ->> 'doc_date')::date, local_today(v_org))),
    exemption_cert_no = case when c.is_tax_exempt then c.exemption_cert_no end,
    buyer_tin = c.tin,
    seller_tin = (select coalesce(tin, vat_number) from organizations where id = v_org),
    invoice_discount = v_disc,
    notes = p ->> 'notes',
    terms = p ->> 'terms',
    proforma_id = coalesce(nullif(p ->> 'proforma_id', '')::uuid, inv.proforma_id),
    online_order_id = coalesce(nullif(p ->> 'online_order_id', '')::uuid, inv.online_order_id),
    is_pos = coalesce((p ->> 'is_pos')::boolean, inv.is_pos),
    till_session_id = coalesce(nullif(p ->> 'till_session_id', '')::uuid, inv.till_session_id),
    offline_ref = coalesce(nullif(p ->> 'offline_ref', ''), inv.offline_ref)
  where id = inv.id;

  delete from sales_invoice_lines where invoice_id = inv.id;
  for l in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]'::jsonb)) loop
    i := i + 1;
    v_ld := round(coalesce((l ->> 'line_discount')::numeric, 0), 2);
    if v_ld > 0 and not has_permission('sales.discount.line') then
      raise exception 'Line %: you are not allowed to give line discounts', i using errcode = '42501';
    end if;
    if nullif(l ->> 'product_id', '') is not null then
      select * into pr from products where id = (l ->> 'product_id')::uuid and org_id = v_org;
      if not found then raise exception 'Line %: product not found', i; end if;
      if not pr.is_active then raise exception 'Line %: % is inactive', i, pr.sku; end if;
      v_tier_price := tier_price(pr.id, c.price_tier_id);
      if v_tier_price is null then raise exception 'Line %: % has no % price', i, pr.sku, v_tier.name; end if;
      v_price := coalesce((l ->> 'unit_price')::numeric, v_tier_price);
      if round(v_price, 2) <> v_tier_price and not has_permission('sales.price_override') then
        raise exception 'Line %: you may not change the price of % (tier price %)', i, pr.sku, v_tier_price using errcode = '42501';
      end if;
      v_bin := case when pr.is_service then null
                    else coalesce(nullif(l ->> 'bin_id', '')::uuid, (select default_sales_bin_id from branches where id = v_branch)) end;
      if v_bin is not null and (select branch_id from bins where id = v_bin) <> v_branch then
        raise exception 'Line %: bin is not in this branch', i;
      end if;
      insert into sales_invoice_lines(org_id, invoice_id, line_no, product_id, description, bin_id, qty, unit_price, tier_price,
                                      price_overridden, price_includes_tax, line_discount, tax_class)
      values (v_org, inv.id, i, pr.id, coalesce(nullif(l ->> 'description', ''), pr.name), v_bin, (l ->> 'qty')::numeric,
              round(v_price, 2), v_tier_price, round(v_price, 2) <> v_tier_price, v_tier.tax_inclusive, v_ld, pr.tax_class)
      returning id into v_line;
      for s in select distinct trim(x) from jsonb_array_elements_text(coalesce(l -> 'serials', '[]'::jsonb)) x where trim(x) <> '' loop
        insert into sales_invoice_line_serials(org_id, line_id, serial_no) values (v_org, v_line, s);
      end loop;
    else
      -- free-text service line (e.g. delivery or bank charges); requires price override right
      if not has_permission('sales.price_override') then raise exception 'Line %: choose a product', i; end if;
      insert into sales_invoice_lines(org_id, invoice_id, line_no, description, qty, unit_price, price_includes_tax, line_discount, tax_class)
      values (v_org, inv.id, i, coalesce(l ->> 'description', 'Service'), (l ->> 'qty')::numeric, round((l ->> 'unit_price')::numeric, 2),
              false, v_ld, coalesce((l ->> 'tax_class')::tax_class, 'standard'));
    end if;
  end loop;
  inv := recalc_invoice(inv.id);
  return inv;
end $$;

-- Credit position for a customer (company-wide). p_new: amount about to go on credit.
create or replace function check_credit(p_customer uuid, p_new numeric default 0, p_exclude_invoice uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare c customers%rowtype; v_balance numeric; v_pending numeric; v_overdue_days integer; v_available numeric;
begin
  select * into c from customers where id = p_customer;
  v_balance := customer_ar_balance(p_customer);
  select coalesce(sum(grand_total - paid_amount), 0) into v_pending from online_orders
   where customer_id = p_customer and status in ('accepted', 'picking', 'ready', 'out_for_delivery') and invoice_id is null;
  v_pending := v_pending + coalesce((select sum(grand_total) from sales_invoices
     where customer_id = p_customer and status = 'validated' and id is distinct from p_exclude_invoice), 0);
  select max(local_today(c.org_id) - due_date) into v_overdue_days from v_invoice_balances
   where customer_id = p_customer and balance_due > 0 and due_date < local_today(c.org_id);
  v_available := c.credit_limit - v_balance - v_pending;
  return jsonb_build_object(
    'credit_limit', c.credit_limit, 'balance', v_balance, 'pending', v_pending, 'available', v_available,
    'new_amount', p_new, 'exceeds', (v_balance + v_pending + p_new) > c.credit_limit and p_new > 0,
    'mode', c.credit_mode, 'max_overdue_days', coalesce(v_overdue_days, 0),
    'overdue_block', c.block_when_overdue_days is not null and coalesce(v_overdue_days, 0) > c.block_when_overdue_days and p_new > 0);
end $$;

-- Manager PIN override for an over-limit discount (the manager must hold sales.discount.approve in the branch).
create or replace function override_discount_with_pin(p_invoice uuid, p_manager uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare inv sales_invoices%rowtype; v jsonb; v_hash text; v_ok boolean;
begin
  select * into inv from sales_invoices where id = p_invoice for update;
  if not found or inv.org_id <> auth_org_id() then raise exception 'Invoice not found'; end if;
  perform require_branch(inv.branch_id);
  select pin_hash into v_hash from profiles where id = p_manager and org_id = inv.org_id and is_active;
  if v_hash is null or crypt(p_pin, v_hash) <> v_hash then
    insert into audit_log(org_id, table_name, record_id, action, actor, new_values)
    values (inv.org_id, 'sales_invoices', inv.id, 'PIN_FAILED', auth.uid(), jsonb_build_object('manager', p_manager));
    raise exception 'Invalid manager PIN' using errcode = '28000';
  end if;
  select exists (
    select 1 from user_roles ur join role_permissions rp on rp.role_id = ur.role_id
    where ur.user_id = p_manager and rp.permission_code in ('sales.discount.approve', 'admin.all')
  ) and (exists (select 1 from user_branches where user_id = p_manager and branch_id = inv.branch_id)
         or exists (select 1 from user_roles ur join role_permissions rp on rp.role_id = ur.role_id
                    where ur.user_id = p_manager and rp.permission_code in ('branches.all', 'admin.all')))
  into v_ok;
  if not v_ok then raise exception 'That manager cannot approve discounts in this branch' using errcode = '42501'; end if;
  v := validate_discount(p_invoice);
  insert into discount_overrides(org_id, branch_id, invoice_id, discount_amount, discount_pct, limit_pct, method, approved_by, requested_by)
  values (inv.org_id, inv.branch_id, inv.id, inv.invoice_discount + inv.line_discount_total, coalesce((v ->> 'pct')::numeric, 0),
          coalesce((v ->> 'limit_pct')::numeric, 0), 'pin', p_manager, auth.uid());
  return jsonb_build_object('ok', true);
end $$;

create or replace function set_manager_pin(p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_pin !~ '^[0-9]{4,8}$' then raise exception 'PIN must be 4 to 8 digits'; end if;
  update profiles set pin_hash = crypt(p_pin, gen_salt('bf')) where id = auth.uid();
end $$;

-- ---------------------------------------------------------------- posting
-- p_paying_now: amount that will be receipted in the same transaction (POS); the rest goes on credit.
create or replace function post_invoice(p_id uuid, p_paying_now numeric default 0) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  inv sales_invoices%rowtype; c customers%rowtype; l record; v_disc jsonb; v_appr jsonb; v_credit jsonb; v_credit_amt numeric;
  v_bal stock_balances%rowtype; v_avail numeric; v_allow_neg boolean; v_cost numeric; v_cogs numeric := 0; v_lines jsonb := '[]'::jsonb;
  v_ar uuid; v_sales uuid; v_cogs_acc uuid; v_inv_acc uuid; t record; v_journal uuid; v_serial_count integer; s record;
  v_dup boolean; v_serial_mode text; v_unit_net numeric; v_link text; v_points numeric;
begin
  select * into inv from sales_invoices where id = p_id for update;
  if not found or inv.org_id <> auth_org_id() then raise exception 'Invoice not found'; end if;
  perform require_permission('sales.post');
  perform require_branch(inv.branch_id);
  if inv.status not in ('draft', 'validated') then raise exception 'Invoice is already %', inv.status; end if;
  perform assert_period_open(inv.org_id, inv.doc_date);
  perform begin_posting();
  inv := recalc_invoice(p_id);
  select * into c from customers where id = inv.customer_id;
  if not exists (select 1 from sales_invoice_lines where invoice_id = p_id) then raise exception 'Add at least one line'; end if;
  if inv.grand_total <= 0 then raise exception 'Invoice total must be greater than zero'; end if;
  if c.is_tax_exempt and c.exemption_expiry is not null and c.exemption_expiry < inv.doc_date then
    raise exception 'Tax exemption certificate % expired on %; renew it or remove the exemption', c.exemption_cert_no, to_char(c.exemption_expiry, 'DD/MM/YYYY');
  end if;

  -- 1. discount rule (database-enforced, including the cashier 3% rule)
  v_disc := validate_discount(p_id);
  if not (v_disc ->> 'ok')::boolean then
    if not coalesce((v_disc ->> 'requires_override')::boolean, false) then
      raise exception '%', v_disc ->> 'message' using errcode = '42501';
    end if;
    v_appr := approval_check(inv.org_id, inv.branch_id, 'DISCOUNT_OVER_LIMIT', 'sales_invoice', inv.id,
                             (v_disc ->> 'discount')::numeric, inv.doc_no, v_disc);
    if (v_appr ->> 'required')::boolean then
      return jsonb_build_object('status', 'approval_required', 'reason', v_disc ->> 'message') || v_appr;
    end if;
    insert into discount_overrides(org_id, branch_id, invoice_id, discount_amount, discount_pct, limit_pct, method, approved_by, requested_by, approval_id)
    select inv.org_id, inv.branch_id, inv.id, (v_disc ->> 'discount')::numeric, (v_disc ->> 'pct')::numeric, (v_disc ->> 'limit_pct')::numeric,
           'approval', coalesce(a.decided_by, auth.uid()), a.requested_by, a.id
      from approvals a where a.id = (v_appr ->> 'approval_id')::uuid;
  end if;

  -- 2. credit control
  v_credit_amt := greatest(inv.grand_total - coalesce(p_paying_now, 0), 0);
  if v_credit_amt > 0 then
    if c.is_walk_in then raise exception 'Walk-in customers cannot buy on credit; take full payment'; end if;
    v_credit := check_credit(c.id, v_credit_amt, p_id);
    if (v_credit ->> 'overdue_block')::boolean then
      raise exception 'Credit sales are blocked: % has invoices overdue by % days', c.display_name, v_credit ->> 'max_overdue_days';
    end if;
    if (v_credit ->> 'exceeds')::boolean then
      if c.credit_mode = 'block' then
        raise exception 'Credit limit exceeded for %: limit %, balance %, pending %, this invoice %',
          c.display_name, v_credit ->> 'credit_limit', v_credit ->> 'balance', v_credit ->> 'pending', v_credit_amt
          using errcode = 'P0001';
      end if;
      v_appr := approval_check(inv.org_id, inv.branch_id, 'CREDIT_OVERRIDE', 'sales_invoice', inv.id, v_credit_amt, inv.doc_no, v_credit);
      if (v_appr ->> 'required')::boolean then
        return jsonb_build_object('status', 'approval_required', 'reason', 'Credit limit exceeded') || v_appr;
      end if;
    end if;
  end if;

  -- 3. number, stock issue, serials, below-cost check
  inv.doc_no := next_doc_number(inv.org_id, inv.branch_id, 'INV', inv.doc_date);
  select allow_negative_stock into v_allow_neg from branches where id = inv.branch_id;
  v_serial_mode := setting_text(inv.org_id, 'serial_duplicate_mode', 'warn');
  for l in select sl.*, p.sku, p.avg_cost, p.is_serial_tracked, p.is_service
             from sales_invoice_lines sl left join products p on p.id = sl.product_id
            where sl.invoice_id = p_id order by sl.line_no loop
    if l.product_id is null or l.is_service then continue; end if;
    v_unit_net := l.taxable / l.qty;
    if v_unit_net < l.avg_cost and not has_permission('sales.sell_below_cost') then
      raise exception 'Line % (%): net price % is below cost %', l.line_no, l.sku, round(v_unit_net, 2), round(l.avg_cost, 2) using errcode = '42501';
    end if;
    if l.bin_id is null then raise exception 'Line % (%): choose a bin', l.line_no, l.sku; end if;
    if not (select is_sellable from bins where id = l.bin_id) then raise exception 'Line % (%): bin is not a sellable bin', l.line_no, l.sku; end if;
    select * into v_bal from stock_balances where product_id = l.product_id and bin_id = l.bin_id for update;
    v_avail := coalesce(v_bal.qty, 0) - coalesce(v_bal.reserved_qty, 0);
    if v_avail < l.qty and not v_allow_neg then
      raise exception 'Line % (%): only % available in the selected bin, % requested', l.line_no, l.sku, v_avail, l.qty using errcode = 'P0001';
    end if;
    if l.is_serial_tracked then
      select count(*) into v_serial_count from sales_invoice_line_serials where line_id = l.id;
      if v_serial_count <> l.qty then
        raise exception 'Line % (%): enter one serial number per unit (% of %)', l.line_no, l.sku, v_serial_count, l.qty;
      end if;
      for s in select serial_no from sales_invoice_line_serials where line_id = l.id loop
        v_dup := exists (select 1 from serial_register where org_id = inv.org_id and product_id = l.product_id
                         and serial_no = s.serial_no and status = 'sold');
        if v_dup and v_serial_mode = 'block' then
          raise exception 'Serial % of % is already sold', s.serial_no, l.sku;
        end if;
        insert into serial_register(org_id, branch_id, product_id, serial_no, status, invoice_id, invoice_line_id, customer_id, sold_on,
                                    warranty_until, duplicate_warning, created_by)
        values (inv.org_id, inv.branch_id, l.product_id, s.serial_no, 'sold', inv.id, l.id, inv.customer_id, inv.doc_date,
                inv.doc_date + (setting_num(inv.org_id, 'default_warranty_days', 365))::integer, v_dup, auth.uid());
        if v_dup then update sales_invoice_lines set serial_warning = true where id = l.id; end if;
      end loop;
    end if;
    v_cost := l.avg_cost;
    update sales_invoice_lines set unit_cost = v_cost where id = l.id;
    v_cogs := v_cogs - stock_move(inv.org_id, inv.branch_id, l.product_id, l.bin_id, -l.qty, v_cost, 'sale',
                                  'sales_invoice', inv.id, inv.doc_no, l.id, inv.doc_date, l.bin_id, null,
                                  c.display_name, (select coalesce(array_agg(serial_no), '{}') from sales_invoice_line_serials where line_id = l.id));
  end loop;

  -- 4. journal: Dr AR / Cr Sales / Cr VAT / Cr NHIL / Cr GETFund ; Dr COGS / Cr Inventory
  v_ar := account_for(inv.org_id, 'AR');
  v_sales := account_for(inv.org_id, 'SALES');
  v_lines := jsonb_build_array(
    jsonb_build_object('account_id', v_ar, 'debit', inv.grand_total, 'customer_id', inv.customer_id, 'memo', 'Invoice ' || inv.doc_no),
    jsonb_build_object('account_id', v_sales, 'credit', inv.taxable_total, 'memo', 'Sales ' || inv.doc_no));
  for t in select * from sales_invoice_taxes where invoice_id = p_id and amount <> 0 loop
    if t.account_id is null then raise exception 'Tax % has no output account', t.code; end if;
    v_lines := v_lines || jsonb_build_object('account_id', t.account_id, 'credit', t.amount, 'memo', t.name || ' ' || inv.doc_no);
  end loop;
  if v_cogs <> 0 then
    v_cogs_acc := account_for(inv.org_id, 'COGS');
    v_inv_acc := account_for(inv.org_id, 'INVENTORY');
    v_lines := v_lines
      || jsonb_build_object('account_id', v_cogs_acc, 'debit', v_cogs, 'memo', 'Cost of sales ' || inv.doc_no)
      || jsonb_build_object('account_id', v_inv_acc, 'credit', v_cogs, 'memo', 'Stock issue ' || inv.doc_no);
  end if;
  v_journal := gl_post(inv.org_id, inv.branch_id, inv.doc_date, 'sales_invoice', inv.id, inv.doc_no, 'Sales invoice ' || inv.doc_no, v_lines);

  update sales_invoices set status = 'posted', doc_no = inv.doc_no, due_date = inv.doc_date + inv.terms_days,
         cogs_total = v_cogs, journal_id = v_journal, posted_at = now(), posted_by = auth.uid(),
         validated_at = coalesce(validated_at, now()), validated_by = coalesce(validated_by, auth.uid())
   where id = p_id returning * into inv;

  if inv.proforma_id is not null then
    update proformas set converted_invoice_id = inv.id, converted_at = coalesce(converted_at, now()), response = 'accepted'
     where id = inv.proforma_id and converted_invoice_id is null;
  end if;

  -- loyalty (optional)
  v_points := setting_num(inv.org_id, 'loyalty_points_per_ghs', 0);
  if v_points > 0 and not c.is_walk_in then
    update customers set loyalty_points = loyalty_points + floor(inv.grand_total * v_points) where id = c.id;
  end if;

  -- 5. SMS: invoice raised (not for walk-ins or fully paid POS sales)
  if not c.is_walk_in and v_credit_amt > 0 then
    v_link := setting_text(inv.org_id, 'app_base_url', '') || '/portal/pay/' || inv.public_token;
    perform enqueue_sms(inv.org_id, inv.branch_id, 'invoice_raised', c.phone,
      jsonb_build_object('customer', c.display_name, 'doc_no', inv.doc_no, 'amount', to_char(inv.grand_total, 'FM999,999,990.00'),
                         'due_date', to_char(inv.due_date, 'DD/MM/YYYY'), 'link', v_link),
      'sales_invoice', inv.id, c.id);
  end if;
  return jsonb_build_object('status', 'posted', 'id', inv.id, 'doc_no', inv.doc_no, 'grand_total', inv.grand_total,
                            'journal_id', v_journal, 'serial_warnings', (select count(*) from sales_invoice_lines where invoice_id = p_id and serial_warning));
end $$;

create or replace function validate_invoice(p_id uuid) returns sales_invoices
language plpgsql security definer set search_path = public, extensions as $$
declare inv sales_invoices%rowtype;
begin
  select * into inv from sales_invoices where id = p_id for update;
  if not found or inv.org_id <> auth_org_id() then raise exception 'Invoice not found'; end if;
  perform require_permission('sales.edit');
  perform require_branch(inv.branch_id);
  if inv.status <> 'draft' then raise exception 'Only drafts can be validated'; end if;
  inv := recalc_invoice(p_id);
  update sales_invoices set status = 'validated', validated_at = now(), validated_by = auth.uid() where id = p_id returning * into inv;
  return inv;
end $$;

create or replace function reopen_invoice(p_id uuid) returns sales_invoices
language plpgsql security definer set search_path = public, extensions as $$
declare inv sales_invoices%rowtype;
begin
  select * into inv from sales_invoices where id = p_id for update;
  if not found or inv.org_id <> auth_org_id() then raise exception 'Invoice not found'; end if;
  perform require_permission('sales.edit');
  if inv.status <> 'validated' then raise exception 'Only validated invoices can be reopened'; end if;
  update sales_invoices set status = 'draft', validated_at = null, validated_by = null where id = p_id returning * into inv;
  return inv;
end $$;

-- ---------------------------------------------------------------- proforma workflow
create or replace function save_proforma(p jsonb) returns proformas
language plpgsql security definer set search_path = public, extensions as $$
declare
  pf proformas%rowtype; c customers%rowtype; v_org uuid := auth_org_id(); v_id uuid := nullif(p ->> 'id', '')::uuid;
  l jsonb; i integer := 0; pr products%rowtype; v_price numeric; v_tier price_tiers%rowtype; v_calc jsonb; r jsonb;
  v_branch uuid := (p ->> 'branch_id')::uuid; v_lines jsonb := '[]'::jsonb;
begin
  perform require_permission('sales.edit');
  if v_id is not null then
    select * into pf from proformas where id = v_id for update;
    if not found or pf.org_id <> v_org then raise exception 'Proforma not found'; end if;
    if pf.status <> 'draft' then raise exception 'Only draft proformas can be edited'; end if;
    v_branch := pf.branch_id;
  end if;
  perform require_branch(v_branch);
  select * into c from customers where id = (p ->> 'customer_id')::uuid and org_id = v_org;
  if not found then raise exception 'Customer not found'; end if;
  select * into v_tier from price_tiers where id = c.price_tier_id;
  if v_id is null then
    insert into proformas(org_id, branch_id, customer_id, doc_no, created_by)
    values (v_org, v_branch, c.id, next_doc_number(v_org, v_branch, 'PRO'), auth.uid()) returning * into pf;
  end if;
  update proformas set customer_id = c.id, price_tier_id = c.price_tier_id,
    contact_id = nullif(p ->> 'contact_id', '')::uuid,
    doc_date = coalesce((p ->> 'doc_date')::date, local_today(v_org)),
    valid_until = coalesce((p ->> 'valid_until')::date, coalesce((p ->> 'doc_date')::date, local_today(v_org)) + setting_num(v_org, 'proforma_validity_days', 14)::integer),
    sales_rep_id = coalesce(nullif(p ->> 'sales_rep_id', '')::uuid, c.sales_rep_id, auth.uid()),
    invoice_discount = round(coalesce((p ->> 'invoice_discount')::numeric, 0), 2),
    crm_lead_id = coalesce(nullif(p ->> 'crm_lead_id', '')::uuid, pf.crm_lead_id),
    notes = p ->> 'notes', terms = p ->> 'terms'
  where id = pf.id;
  delete from proforma_lines where proforma_id = pf.id;
  for l in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]'::jsonb)) loop
    i := i + 1;
    select * into pr from products where id = (l ->> 'product_id')::uuid and org_id = v_org;
    if not found then raise exception 'Line %: product not found', i; end if;
    v_price := coalesce((l ->> 'unit_price')::numeric, tier_price(pr.id, c.price_tier_id));
    if v_price is null then raise exception 'Line %: % has no price for this tier', i, pr.sku; end if;
    if round(v_price, 2) <> tier_price(pr.id, c.price_tier_id) and not has_permission('sales.price_override') then
      raise exception 'Line %: you may not change the price of %', i, pr.sku using errcode = '42501';
    end if;
    if coalesce((l ->> 'line_discount')::numeric, 0) > 0 and not has_permission('sales.discount.line') then
      raise exception 'Line %: you are not allowed to give line discounts', i using errcode = '42501';
    end if;
    insert into proforma_lines(org_id, proforma_id, line_no, product_id, description, qty, unit_price, price_includes_tax, line_discount, tax_class)
    values (v_org, pf.id, i, pr.id, coalesce(nullif(l ->> 'description', ''), pr.name), (l ->> 'qty')::numeric, round(v_price, 2),
            v_tier.tax_inclusive, round(coalesce((l ->> 'line_discount')::numeric, 0), 2), pr.tax_class);
    v_lines := v_lines || jsonb_build_object('qty', (l ->> 'qty')::numeric, 'unit_price', round(v_price, 2),
      'line_discount', round(coalesce((l ->> 'line_discount')::numeric, 0), 2), 'tax_class', pr.tax_class, 'price_includes_tax', v_tier.tax_inclusive);
  end loop;
  select * into pf from proformas where id = pf.id;
  v_calc := calc_document(v_org, pf.doc_date, c.is_tax_exempt, v_lines, pf.invoice_discount);
  for r in select * from jsonb_array_elements(v_calc -> 'lines') loop
    update proforma_lines set net_amount = (r ->> 'net')::numeric, discount_alloc = (r ->> 'discount_alloc')::numeric, taxable = (r ->> 'taxable')::numeric
     where proforma_id = pf.id and line_no = (r ->> 'idx')::integer;
  end loop;
  update proformas set subtotal = (v_calc ->> 'subtotal')::numeric, line_discount_total = (v_calc ->> 'line_discount_total')::numeric,
    taxable_total = (v_calc ->> 'taxable_total')::numeric, tax_total = (v_calc ->> 'tax_total')::numeric,
    grand_total = (v_calc ->> 'grand_total')::numeric, taxes = v_calc -> 'taxes'
  where id = pf.id returning * into pf;
  return pf;
end $$;

create or replace function issue_proforma(p_id uuid) returns proformas
language plpgsql security definer set search_path = public, extensions as $$
declare pf proformas%rowtype;
begin
  select * into pf from proformas where id = p_id for update;
  if not found or pf.org_id <> auth_org_id() then raise exception 'Proforma not found'; end if;
  perform require_permission('sales.edit');
  perform require_branch(pf.branch_id);
  if pf.status <> 'draft' then raise exception 'Proforma is already %', pf.status; end if;
  update proformas set status = 'validated' where id = p_id returning * into pf;
  return pf;
end $$;

create or replace function set_proforma_response(p_id uuid, p_response text, p_note text default null) returns proformas
language plpgsql security definer set search_path = public, extensions as $$
declare pf proformas%rowtype;
begin
  select * into pf from proformas where id = p_id for update;
  if not found then raise exception 'Proforma not found'; end if;
  if auth_customer_id() is not null then
    if pf.customer_id <> auth_customer_id() then raise exception 'Proforma not found'; end if;
    if p_response <> 'accepted' and p_response <> 'declined' then raise exception 'Invalid response'; end if;
  else
    if pf.org_id <> auth_org_id() then raise exception 'Proforma not found'; end if;
    perform require_permission('sales.edit');
    perform require_branch(pf.branch_id);
  end if;
  if p_response not in ('accepted', 'declined', 'pending', 'expired') then raise exception 'Invalid response'; end if;
  if pf.status = 'draft' then update proformas set status = 'validated' where id = p_id; end if;
  update proformas set response = p_response, responded_at = now(), response_note = p_note where id = p_id returning * into pf;
  return pf;
end $$;

-- Copies a proforma into a draft invoice (prices re-read from the current tier) and links both ways.
create or replace function convert_proforma(p_id uuid) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare pf proformas%rowtype; v_inv sales_invoices%rowtype;
begin
  select * into pf from proformas where id = p_id for update;
  if not found or pf.org_id <> auth_org_id() then raise exception 'Proforma not found'; end if;
  perform require_branch(pf.branch_id);
  if pf.status = 'cancelled' then raise exception 'Proforma is cancelled'; end if;
  if pf.converted_invoice_id is not null then raise exception 'Proforma already converted'; end if;
  if pf.response = 'declined' then raise exception 'Customer declined this proforma'; end if;
  v_inv := save_sales_invoice(jsonb_build_object(
    'branch_id', pf.branch_id, 'customer_id', pf.customer_id, 'contact_id', pf.contact_id, 'proforma_id', pf.id,
    'invoice_discount', pf.invoice_discount, 'notes', pf.notes, 'terms', pf.terms, 'sales_rep_id', pf.sales_rep_id,
    'lines', (select jsonb_agg(jsonb_build_object('product_id', product_id, 'description', description, 'qty', qty,
                 'unit_price', unit_price, 'line_discount', line_discount) order by line_no) from proforma_lines where proforma_id = p_id)));
  if pf.status = 'draft' then update proformas set status = 'validated' where id = p_id; end if;
  update proformas set converted_invoice_id = v_inv.id, converted_at = now(), response = 'accepted',
         responded_at = coalesce(responded_at, now()) where id = p_id;
  return v_inv.id;
end $$;

-- ---------------------------------------------------------------- till sessions
create or replace function open_till(p_branch uuid, p_float numeric) returns till_sessions
language plpgsql security definer set search_path = public, extensions as $$
declare t till_sessions%rowtype; v_org uuid := auth_org_id();
begin
  perform require_permission('pos.use');
  perform require_branch(p_branch);
  if exists (select 1 from till_sessions where user_id = auth.uid() and branch_id = p_branch and status = 'open') then
    raise exception 'You already have an open till in this branch';
  end if;
  insert into till_sessions(org_id, branch_id, user_id, opening_float, doc_no, created_by)
  values (v_org, p_branch, auth.uid(), round(coalesce(p_float, 0), 2), next_doc_number(v_org, p_branch, 'TILL'), auth.uid())
  returning * into t;
  return t;
end $$;

-- p_denoms: {"200": 3, "100": 5, "50": 2, "0.50": 4, ...} (note/coin value → count)
create or replace function close_till(p_id uuid, p_denoms jsonb, p_notes text default null) returns till_sessions
language plpgsql security definer set search_path = public, extensions as $$
declare t till_sessions%rowtype; v_counted numeric := 0; k text; v_cash numeric; v_z jsonb;
begin
  select * into t from till_sessions where id = p_id for update;
  if not found or t.org_id <> auth_org_id() then raise exception 'Till session not found'; end if;
  if t.user_id <> auth.uid() and not has_permission('pos.till.manage') then raise exception 'Only the cashier or a manager can close this till' using errcode = '42501'; end if;
  if t.status <> 'open' then raise exception 'Till already closed'; end if;
  for k in select jsonb_object_keys(coalesce(p_denoms, '{}'::jsonb)) loop
    v_counted := v_counted + k::numeric * coalesce((p_denoms ->> k)::numeric, 0);
  end loop;
  select coalesce(sum(amount), 0) into v_cash from receipts where till_session_id = p_id and status = 'posted' and method = 'cash';
  select jsonb_build_object(
    'by_method', coalesce((select jsonb_object_agg(method, total) from (
        select method::text, sum(amount) as total from receipts where till_session_id = p_id and status = 'posted' group by method) m), '{}'::jsonb),
    'invoices', (select count(*) from sales_invoices where till_session_id = p_id and status = 'posted'),
    'sales_total', (select coalesce(sum(grand_total), 0) from sales_invoices where till_session_id = p_id and status = 'posted'),
    'discounts', (select coalesce(sum(invoice_discount + line_discount_total), 0) from sales_invoices where till_session_id = p_id and status = 'posted'),
    'refunds_cash', (select coalesce(sum(grand_total), 0) from credit_notes cn where cn.refund_method = 'cash' and cn.status = 'posted'
                       and cn.created_by = t.user_id and cn.posted_at between t.opened_at and now() and cn.branch_id = t.branch_id),
    'opening_float', t.opening_float)
  into v_z;
  v_cash := v_cash - coalesce((v_z ->> 'refunds_cash')::numeric, 0);
  update till_sessions set status = 'closed', closed_at = now(), denominations = p_denoms, counted_cash = round(v_counted, 2),
         expected_cash = t.opening_float + v_cash, variance = round(v_counted, 2) - (t.opening_float + v_cash),
         z_report = v_z || jsonb_build_object('expected_cash', t.opening_float + v_cash, 'counted_cash', round(v_counted, 2),
                                              'variance', round(v_counted, 2) - (t.opening_float + v_cash)),
         notes = p_notes
   where id = p_id returning * into t;
  return t;
end $$;

-- ---------------------------------------------------------------- POS: Pay & Post (one transaction)
-- p_payments: [{"method":"cash","amount":..,"tendered":..,"reference":..,"bank_account_id":..}]
create or replace function pos_pay_and_post(p_invoice jsonb, p_payments jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  inv sales_invoices%rowtype; v_res jsonb; pay jsonb; v_paid numeric := 0; v_due numeric; v_amount numeric; v_change numeric := 0;
  v_receipts jsonb := '[]'::jsonb; v_rc record; v_existing uuid;
begin
  perform require_permission('pos.use');
  -- offline sync idempotency
  if nullif(p_invoice ->> 'offline_ref', '') is not null then
    select id into v_existing from sales_invoices where offline_ref = p_invoice ->> 'offline_ref' and status = 'posted';
    if v_existing is not null then
      return jsonb_build_object('status', 'posted', 'id', v_existing, 'duplicate', true,
                                'doc_no', (select doc_no from sales_invoices where id = v_existing));
    end if;
  end if;
  inv := save_sales_invoice(p_invoice || jsonb_build_object('is_pos', true));
  for pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if pay ->> 'method' in ('momo') and coalesce((pay ->> 'hubtel')::boolean, false) then
      raise exception 'Hubtel MoMo payments are confirmed by callback; use the MoMo prompt';
    end if;
    v_paid := v_paid + round((pay ->> 'amount')::numeric, 2);
  end loop;
  if v_paid < inv.grand_total and (select is_walk_in from customers where id = inv.customer_id) then
    raise exception 'Payment % is less than the total %', v_paid, inv.grand_total;
  end if;
  v_res := post_invoice(inv.id, least(v_paid, inv.grand_total));
  if v_res ->> 'status' <> 'posted' then return v_res; end if;
  select * into inv from sales_invoices where id = inv.id;
  v_due := inv.grand_total;
  for pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    v_amount := least(round((pay ->> 'amount')::numeric, 2), v_due);
    if pay ->> 'method' = 'cash' then
      v_change := v_change + greatest(round(coalesce((pay ->> 'tendered')::numeric, (pay ->> 'amount')::numeric), 2) - greatest(v_amount, 0), 0);
    end if;
    if v_amount <= 0 then continue; end if;
    v_rc := create_and_post_receipt(inv.org_id, inv.branch_id, inv.customer_id, (pay ->> 'method')::payment_method, v_amount,
              pay ->> 'reference', nullif(pay ->> 'bank_account_id', '')::uuid, inv.doc_date, inv.till_session_id,
              jsonb_build_array(jsonb_build_object('invoice_id', inv.id, 'amount', v_amount)), false, 'POS ' || inv.doc_no, false);
    v_receipts := v_receipts || jsonb_build_object('id', v_rc.id, 'doc_no', v_rc.doc_no, 'amount', v_amount, 'method', pay ->> 'method');
    v_due := v_due - v_amount;
  end loop;
  return v_res || jsonb_build_object('receipts', v_receipts, 'change_due', v_change, 'balance_due', v_due);
end $$;

-- ---------------------------------------------------------------- credit notes / returns / voids
-- p: {"id"?, "branch_id", "customer_id", "invoice_id"?, "reason", "restock", "refund_method"?, "refund_account_id"?,
--     "lines":[{"invoice_line_id"?, "product_id", "qty", "unit_price"?, "bin_id"?, "serials":[]}]}
create or replace function save_credit_note(p jsonb) returns credit_notes
language plpgsql security definer set search_path = public, extensions as $$
declare
  cn credit_notes%rowtype; v_org uuid := auth_org_id(); l jsonb; i integer := 0; il sales_invoice_lines%rowtype;
  inv sales_invoices%rowtype; v_lines jsonb := '[]'::jsonb; v_calc jsonb; r jsonb; v_branch uuid := (p ->> 'branch_id')::uuid;
  v_exempt boolean; v_returned numeric; pr products%rowtype; v_price numeric; v_incl boolean; v_class tax_class; v_cost numeric; v_bin uuid;
begin
  perform require_permission('sales.returns');
  if nullif(p ->> 'id', '') is not null then
    select * into cn from credit_notes where id = (p ->> 'id')::uuid for update;
    if not found or cn.org_id <> v_org then raise exception 'Credit note not found'; end if;
    if cn.status <> 'draft' then raise exception 'Only drafts can be edited'; end if;
    v_branch := cn.branch_id;
  end if;
  perform require_branch(v_branch);
  if coalesce(trim(p ->> 'reason'), '') = '' then raise exception 'Give a reason for the return'; end if;
  if nullif(p ->> 'invoice_id', '') is not null then
    select * into inv from sales_invoices where id = (p ->> 'invoice_id')::uuid and org_id = v_org;
    if inv.status <> 'posted' then raise exception 'Credit notes need a posted invoice'; end if;
    if inv.customer_id <> (p ->> 'customer_id')::uuid then raise exception 'Invoice belongs to another customer'; end if;
    v_exempt := inv.is_tax_exempt;
  else
    select is_tax_exempt into v_exempt from customers where id = (p ->> 'customer_id')::uuid;
  end if;
  if cn.id is null then
    insert into credit_notes(org_id, branch_id, customer_id, invoice_id, reason, created_by)
    values (v_org, v_branch, (p ->> 'customer_id')::uuid, inv.id, p ->> 'reason', auth.uid()) returning * into cn;
  end if;
  update credit_notes set reason = p ->> 'reason', restock = coalesce((p ->> 'restock')::boolean, true),
    refund_method = nullif(p ->> 'refund_method', '')::payment_method, refund_account_id = nullif(p ->> 'refund_account_id', '')::uuid,
    doc_date = coalesce((p ->> 'doc_date')::date, local_today(v_org)), invoice_id = inv.id, customer_id = (p ->> 'customer_id')::uuid
  where id = cn.id;
  delete from credit_note_lines where credit_note_id = cn.id;
  for l in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]'::jsonb)) loop
    i := i + 1;
    if nullif(l ->> 'invoice_line_id', '') is not null then
      select * into il from sales_invoice_lines where id = (l ->> 'invoice_line_id')::uuid and invoice_id = inv.id;
      if not found then raise exception 'Line %: not on the original invoice', i; end if;
      select coalesce(sum(cl.qty), 0) into v_returned from credit_note_lines cl join credit_notes c2 on c2.id = cl.credit_note_id
       where cl.invoice_line_id = il.id and c2.status = 'posted';
      if (l ->> 'qty')::numeric > il.qty - v_returned then
        raise exception 'Line %: only % left to return', i, il.qty - v_returned;
      end if;
      -- credit at the invoiced net price per unit (after line and invoice discount)
      v_price := round(il.taxable / il.qty, 2); v_incl := false; v_class := il.tax_class; v_cost := il.unit_cost;
      v_bin := coalesce(nullif(l ->> 'bin_id', '')::uuid, il.bin_id);
      insert into credit_note_lines(org_id, credit_note_id, line_no, invoice_line_id, product_id, description, bin_id, qty, unit_price,
                                    price_includes_tax, tax_class, unit_cost, serials)
      values (v_org, cn.id, i, il.id, il.product_id, il.description, v_bin, (l ->> 'qty')::numeric, v_price, false, il.tax_class, il.unit_cost,
              coalesce((select array_agg(x) from jsonb_array_elements_text(l -> 'serials') x), '{}'));
    else
      if not has_permission('sales.price_override') then raise exception 'Line %: returns without an invoice need price-override rights', i; end if;
      select * into pr from products where id = (l ->> 'product_id')::uuid and org_id = v_org;
      v_price := round((l ->> 'unit_price')::numeric, 2); v_incl := coalesce((l ->> 'price_includes_tax')::boolean, false);
      v_class := pr.tax_class; v_cost := pr.avg_cost;
      v_bin := coalesce(nullif(l ->> 'bin_id', '')::uuid, (select default_sales_bin_id from branches where id = v_branch));
      insert into credit_note_lines(org_id, credit_note_id, line_no, product_id, description, bin_id, qty, unit_price, price_includes_tax, tax_class, unit_cost)
      values (v_org, cn.id, i, pr.id, pr.name, v_bin, (l ->> 'qty')::numeric, v_price, v_incl, pr.tax_class, pr.avg_cost);
    end if;
    v_lines := v_lines || jsonb_build_object('qty', (l ->> 'qty')::numeric, 'unit_price', v_price, 'tax_class', v_class, 'price_includes_tax', v_incl);
  end loop;
  select * into cn from credit_notes where id = cn.id;
  v_calc := calc_document(v_org, cn.doc_date, coalesce(v_exempt, false), v_lines, 0);
  for r in select * from jsonb_array_elements(v_calc -> 'lines') loop
    update credit_note_lines set taxable = (r ->> 'taxable')::numeric where credit_note_id = cn.id and line_no = (r ->> 'idx')::integer;
  end loop;
  update credit_notes set subtotal = (v_calc ->> 'subtotal')::numeric, taxable_total = (v_calc ->> 'taxable_total')::numeric,
         tax_total = (v_calc ->> 'tax_total')::numeric, grand_total = (v_calc ->> 'grand_total')::numeric, taxes = v_calc -> 'taxes'
   where id = cn.id returning * into cn;
  return cn;
end $$;

create or replace function post_credit_note(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  cn credit_notes%rowtype; c customers%rowtype; l record; v_lines jsonb := '[]'::jsonb; t jsonb; v_cost numeric := 0; v_val numeric;
  v_journal uuid; v_bal numeric; v_apply numeric; v_refund record; v_acc uuid; v_damaged boolean;
begin
  select * into cn from credit_notes where id = p_id for update;
  if not found or cn.org_id <> auth_org_id() then raise exception 'Credit note not found'; end if;
  perform require_permission('sales.returns');
  perform require_branch(cn.branch_id);
  if cn.status not in ('draft', 'validated') then raise exception 'Credit note is already %', cn.status; end if;
  if not exists (select 1 from credit_note_lines where credit_note_id = p_id) then raise exception 'Add at least one line'; end if;
  perform assert_period_open(cn.org_id, cn.doc_date);
  perform begin_posting();
  select * into c from customers where id = cn.customer_id;
  cn.doc_no := next_doc_number(cn.org_id, cn.branch_id, 'CRN', cn.doc_date);

  for l in select cl.*, p.is_service from credit_note_lines cl left join products p on p.id = cl.product_id where cl.credit_note_id = p_id loop
    if cn.restock and l.product_id is not null and not coalesce(l.is_service, false) then
      if l.bin_id is null then raise exception 'Line %: choose the bin to restock into', l.line_no; end if;
      v_val := stock_move(cn.org_id, cn.branch_id, l.product_id, l.bin_id, l.qty, coalesce(l.unit_cost, 0), 'return',
                          'credit_note', cn.id, cn.doc_no, l.id, cn.doc_date, null, l.bin_id, cn.reason, l.serials);
      v_cost := v_cost + v_val;
    end if;
    if array_length(l.serials, 1) > 0 then
      update serial_register set status = 'returned' where org_id = cn.org_id and product_id = l.product_id and serial_no = any(l.serials) and status = 'sold';
    end if;
  end loop;

  v_lines := jsonb_build_array(
    jsonb_build_object('account_id', account_for(cn.org_id, 'SALES_RETURNS'), 'debit', cn.taxable_total, 'memo', 'Return ' || cn.doc_no),
    jsonb_build_object('account_id', account_for(cn.org_id, 'AR'), 'credit', cn.grand_total, 'customer_id', cn.customer_id, 'memo', 'Credit note ' || cn.doc_no));
  for t in select * from jsonb_array_elements(cn.taxes) loop
    if (t ->> 'amount')::numeric <> 0 then
      v_lines := v_lines || jsonb_build_object('account_id', (t ->> 'output_account_id')::uuid, 'debit', (t ->> 'amount')::numeric, 'memo', (t ->> 'name') || ' reversal ' || cn.doc_no);
    end if;
  end loop;
  if v_cost <> 0 then
    v_lines := v_lines
      || jsonb_build_object('account_id', account_for(cn.org_id, 'INVENTORY'), 'debit', v_cost, 'memo', 'Restock ' || cn.doc_no)
      || jsonb_build_object('account_id', account_for(cn.org_id, 'COGS'), 'credit', v_cost, 'memo', 'Cost reversal ' || cn.doc_no);
  end if;
  v_journal := gl_post(cn.org_id, cn.branch_id, cn.doc_date, 'credit_note', cn.id, cn.doc_no, 'Credit note ' || cn.doc_no, v_lines);

  update credit_notes set status = 'posted', doc_no = cn.doc_no, cost_total = v_cost, journal_id = v_journal, posted_at = now(), posted_by = auth.uid()
   where id = p_id returning * into cn;

  -- apply to the original invoice up to its balance; the rest is customer credit
  if cn.invoice_id is not null then
    select balance_due into v_bal from v_invoice_balances where invoice_id = cn.invoice_id;
    v_apply := least(coalesce(v_bal, 0), cn.grand_total);
    if v_apply > 0 then
      insert into receipt_allocations(org_id, branch_id, credit_note_id, invoice_id, amount, allocated_on, created_by)
      values (cn.org_id, cn.branch_id, cn.id, cn.invoice_id, v_apply, cn.doc_date, auth.uid());
    end if;
  end if;
  -- refund: pay the customer back (Dr AR / Cr cash or bank)
  if cn.refund_method is not null then
    v_acc := coalesce((select gl_account_id from bank_accounts where id = cn.refund_account_id), deposit_account_for(cn.org_id, cn.branch_id, cn.refund_method));
    perform gl_post(cn.org_id, cn.branch_id, cn.doc_date, 'credit_note_refund', cn.id, cn.doc_no, 'Refund ' || cn.doc_no, jsonb_build_array(
      jsonb_build_object('account_id', account_for(cn.org_id, 'AR'), 'debit', cn.grand_total - coalesce(v_apply, 0), 'customer_id', cn.customer_id),
      jsonb_build_object('account_id', v_acc, 'credit', cn.grand_total - coalesce(v_apply, 0))));
    insert into customer_refunds(org_id, branch_id, customer_id, credit_note_id, method, amount, refunded_on, gl_account_id, created_by)
    values (cn.org_id, cn.branch_id, cn.customer_id, cn.id, cn.refund_method, cn.grand_total - coalesce(v_apply, 0), cn.doc_date, v_acc, auth.uid());
  end if;
  return jsonb_build_object('status', 'posted', 'id', cn.id, 'doc_no', cn.doc_no, 'grand_total', cn.grand_total, 'applied', coalesce(v_apply, 0));
end $$;

-- Void = full credit note with restock, after approval. Blocked while receipts are allocated.
create or replace function void_invoice(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare inv sales_invoices%rowtype; v_appr jsonb; cn credit_notes%rowtype; v_res jsonb;
begin
  select * into inv from sales_invoices where id = p_id for update;
  if not found or inv.org_id <> auth_org_id() then raise exception 'Invoice not found'; end if;
  perform require_permission('sales.void');
  perform require_branch(inv.branch_id);
  if inv.status <> 'posted' then raise exception 'Only posted invoices can be voided; cancel drafts instead'; end if;
  if inv.voided_at is not null then raise exception 'Invoice already voided'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A void reason is required'; end if;
  if exists (select 1 from receipt_allocations ra join receipts r on r.id = ra.receipt_id where ra.invoice_id = p_id and r.status = 'posted' and not ra.is_reversed) then
    raise exception 'Reverse the receipts allocated to % before voiding it', inv.doc_no;
  end if;
  v_appr := approval_check(inv.org_id, inv.branch_id, 'VOID', 'sales_invoice', inv.id, inv.grand_total, inv.doc_no, jsonb_build_object('reason', p_reason));
  if (v_appr ->> 'required')::boolean then return jsonb_build_object('status', 'approval_required') || v_appr; end if;
  cn := save_credit_note(jsonb_build_object('branch_id', inv.branch_id, 'customer_id', inv.customer_id, 'invoice_id', inv.id,
          'reason', 'VOID: ' || p_reason, 'restock', true, 'doc_date', local_today(inv.org_id),
          'lines', (select jsonb_agg(jsonb_build_object('invoice_line_id', l.id, 'qty', l.qty,
                      'serials', (select coalesce(jsonb_agg(serial_no), '[]'::jsonb) from sales_invoice_line_serials where line_id = l.id)))
                    from sales_invoice_lines l where l.invoice_id = inv.id)));
  -- voids return exactly what was charged (avoid rounding differences from per-unit net prices)
  update credit_notes set is_void = true, taxable_total = inv.taxable_total, tax_total = inv.tax_total, grand_total = inv.grand_total,
         subtotal = inv.taxable_total,
         taxes = (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', name, 'rate', rate, 'taxable', taxable, 'amount', amount,
                   'output_account_id', account_id)), '[]'::jsonb) from sales_invoice_taxes where invoice_id = inv.id)
   where id = cn.id;
  v_res := post_credit_note(cn.id);
  update sales_invoices set voided_at = now(), void_reason = p_reason, reversed_by_id = cn.id where id = p_id;
  return v_res || jsonb_build_object('voided', inv.doc_no);
end $$;

-- ---------------------------------------------------------------- online orders
create or replace function online_order_set_status(p_id uuid, p_status online_order_status, p_note text default null) returns online_orders
language plpgsql security definer set search_path = public, extensions as $$
declare o online_orders%rowtype; l record; v_bin uuid; v_ok boolean; c customers%rowtype;
begin
  select * into o from online_orders where id = p_id for update;
  if not found or o.org_id <> auth_org_id() then raise exception 'Order not found'; end if;
  perform require_permission('sales.online_orders');
  perform require_branch(o.branch_id);
  v_ok := case o.status
    when 'new' then p_status in ('accepted', 'cancelled')
    when 'accepted' then p_status in ('picking', 'cancelled')
    when 'picking' then p_status in ('ready', 'out_for_delivery', 'cancelled')
    when 'ready' then p_status in ('out_for_delivery', 'completed', 'cancelled')
    when 'out_for_delivery' then p_status in ('completed', 'cancelled')
    else false end;
  if not v_ok then raise exception 'Cannot move order from % to %', o.status, p_status; end if;
  if p_status = 'cancelled' and coalesce(trim(p_note), '') = '' then raise exception 'Give a cancellation reason'; end if;
  if p_status = 'completed' then raise exception 'Use Convert to invoice to complete the order'; end if;

  if p_status = 'accepted' then
    -- reserve stock in the branch sales bin
    select default_sales_bin_id into v_bin from branches where id = o.branch_id;
    for l in select * from online_order_lines where order_id = p_id loop
      insert into stock_balances(org_id, branch_id, product_id, bin_id) values (o.org_id, o.branch_id, l.product_id, v_bin) on conflict do nothing;
      if (select qty - reserved_qty from stock_balances where product_id = l.product_id and bin_id = v_bin for update) < l.qty then
        raise exception 'Not enough stock to reserve %', (select sku from products where id = l.product_id);
      end if;
      update stock_balances set reserved_qty = reserved_qty + l.qty where product_id = l.product_id and bin_id = v_bin;
      update online_order_lines set reserved_bin_id = v_bin, reserved_qty = l.qty where id = l.id;
    end loop;
  elsif p_status = 'cancelled' then
    perform release_order_reservations(p_id);
  end if;
  update online_orders set status = p_status, cancel_reason = case when p_status = 'cancelled' then p_note else cancel_reason end,
         status_history = status_history || jsonb_build_object('status', p_status, 'at', now(), 'by', auth.uid(), 'note', p_note)
   where id = p_id returning * into o;
  select * into c from customers where id = o.customer_id;
  perform enqueue_sms(o.org_id, o.branch_id, 'order_status', coalesce(o.contact_phone, c.phone),
    jsonb_build_object('doc_no', o.doc_no, 'status', replace(p_status::text, '_', ' '), 'customer', c.display_name),
    'online_order', o.id, c.id);
  return o;
end $$;

create or replace function release_order_reservations(p_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare l record;
begin
  for l in select * from online_order_lines where order_id = p_id and reserved_qty > 0 for update loop
    update stock_balances set reserved_qty = greatest(reserved_qty - l.reserved_qty, 0) where product_id = l.product_id and bin_id = l.reserved_bin_id;
    update online_order_lines set reserved_qty = 0 where id = l.id;
  end loop;
end $$;

create or replace function convert_online_order(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare o online_orders%rowtype; v_inv sales_invoices%rowtype; v_res jsonb; v_adv numeric;
begin
  select * into o from online_orders where id = p_id for update;
  if not found or o.org_id <> auth_org_id() then raise exception 'Order not found'; end if;
  perform require_permission('sales.post');
  perform require_branch(o.branch_id);
  if o.status not in ('ready', 'out_for_delivery', 'picking') then raise exception 'Order must be ready or out for delivery (now %)', o.status; end if;
  if o.invoice_id is not null then raise exception 'Order already invoiced'; end if;
  perform release_order_reservations(p_id);
  v_inv := save_sales_invoice(jsonb_build_object('branch_id', o.branch_id, 'customer_id', o.customer_id, 'online_order_id', o.id,
    'notes', 'Online order ' || o.doc_no,
    'lines', (select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty, 'bin_id', reserved_bin_id)) from online_order_lines where order_id = p_id)
      || case when o.delivery_charge > 0 then jsonb_build_array(jsonb_build_object('description', 'Delivery charge', 'qty', 1, 'unit_price', o.delivery_charge, 'tax_class', 'standard'))
              else '[]'::jsonb end));
  v_res := post_invoice(v_inv.id, least(o.paid_amount, v_inv.grand_total));
  if v_res ->> 'status' <> 'posted' then return v_res; end if;
  -- online payments were posted as advances against the order; apply them now
  select coalesce(sum(balance), 0) into v_adv from v_customer_advances where online_order_id = p_id;
  if v_adv > 0 then perform apply_advance_internal(o.customer_id, v_inv.id, least(v_adv, v_inv.grand_total), p_id); end if;
  update online_orders set status = 'completed', invoice_id = v_inv.id,
         status_history = status_history || jsonb_build_object('status', 'completed', 'at', now(), 'by', auth.uid())
   where id = p_id;
  perform enqueue_sms(o.org_id, o.branch_id, 'order_status', o.contact_phone,
    jsonb_build_object('doc_no', o.doc_no, 'status', 'completed'), 'online_order', o.id, o.customer_id);
  return v_res;
end $$;
