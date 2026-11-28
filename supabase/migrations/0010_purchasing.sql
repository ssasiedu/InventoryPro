-- 0010_purchasing.sql
-- Requisitions, POs, GRNs (three-way match), landed costs, vendor bills, vendor payments with WHT, issued cheques, debit notes.
set search_path to public, extensions;

alter type ledger_move add value if not exists 'cost_adjust';
alter table stock_ledger drop constraint if exists stock_ledger_check;
alter table stock_ledger add constraint stock_ledger_qty_check
  check ((qty_in > 0) <> (qty_out > 0) or (qty_in = 0 and qty_out = 0 and move::text = 'cost_adjust'));

create table purchase_requisitions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  needed_by date,
  status doc_status not null default 'draft',      -- validated = approved
  notes text,
  approved_by uuid,
  approved_at timestamptz,
  po_id uuid,
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index purchase_requisitions_branch on purchase_requisitions(branch_id, doc_date);

create table purchase_requisition_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  requisition_id uuid not null references purchase_requisitions(id) on delete cascade,
  product_id uuid not null references products(id),
  qty numeric(18,3) not null check (qty > 0),
  preferred_vendor_id uuid references vendors(id),
  notes text
);
create index purchase_requisition_lines_req on purchase_requisition_lines(requisition_id);
create index purchase_requisition_lines_product on purchase_requisition_lines(product_id);

create table purchase_orders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  vendor_id uuid not null references vendors(id),
  delivery_bin_id uuid references bins(id),
  expected_date date,
  status po_status not null default 'draft',
  terms text,
  notes text,
  requisition_id uuid references purchase_requisitions(id),
  subtotal numeric(18,2) not null default 0,
  tax_total numeric(18,2) not null default 0,
  grand_total numeric(18,2) not null default 0,
  approved_by uuid,
  approved_at timestamptz,
  sent_at timestamptz,
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index purchase_orders_branch_date on purchase_orders(branch_id, doc_date);
create index purchase_orders_vendor on purchase_orders(vendor_id);
create index purchase_orders_status on purchase_orders(status);
alter table purchase_requisitions add constraint purchase_requisitions_po_fk foreign key (po_id) references purchase_orders(id);

create table purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  po_id uuid not null references purchase_orders(id) on delete cascade,
  line_no integer not null default 1,
  product_id uuid not null references products(id),
  description text,
  qty numeric(18,3) not null check (qty > 0),
  unit_cost numeric(18,4) not null check (unit_cost >= 0),
  tax_class tax_class not null default 'standard',
  received_qty numeric(18,3) not null default 0,
  billed_qty numeric(18,3) not null default 0,
  line_total numeric(18,2) generated always as (round(qty * unit_cost, 2)) stored
);
create index purchase_order_lines_po on purchase_order_lines(po_id);
create index purchase_order_lines_product on purchase_order_lines(product_id);

create or replace function trg_po_lines_lock() returns trigger
language plpgsql as $$
declare v_status po_status;
begin
  select status into v_status from purchase_orders where id = coalesce(new.po_id, old.po_id);
  if v_status <> 'draft' and current_setting('inventorypro.posting', true) is distinct from 'on' then
    raise exception 'Purchase order lines can only change while the PO is a draft' using errcode = '55000';
  end if;
  return coalesce(new, old);
end $$;
create trigger purchase_order_lines_lock before insert or update or delete on purchase_order_lines for each row execute function trg_po_lines_lock();

create or replace function recalc_po(p_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare po purchase_orders%rowtype; v_sub numeric; v_tax numeric;
begin
  select * into po from purchase_orders where id = p_id;
  select coalesce(sum(line_total), 0) into v_sub from purchase_order_lines where po_id = p_id;
  select coalesce(sum(t.amount), 0) into v_tax from calc_tax_breakdown(po.org_id, po.doc_date,
    (select coalesce(jsonb_agg(jsonb_build_object('tax_class', tax_class, 'taxable', line_total)), '[]'::jsonb) from purchase_order_lines where po_id = p_id)) t;
  update purchase_orders set subtotal = v_sub, tax_total = v_tax, grand_total = v_sub + v_tax where id = p_id;
end $$;
create or replace function trg_po_lines_recalc() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform recalc_po(coalesce(new.po_id, old.po_id));
  return null;
end $$;
create trigger purchase_order_lines_recalc after insert or update or delete on purchase_order_lines for each row execute function trg_po_lines_recalc();

create table grns (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  po_id uuid references purchase_orders(id),
  vendor_id uuid not null references vendors(id),
  vendor_delivery_ref text,
  status doc_status not null default 'draft',
  total_value numeric(18,2) not null default 0,
  billed_value numeric(18,2) not null default 0,
  journal_id uuid references journals(id),
  notes text,
  validated_at timestamptz,
  validated_by uuid,
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid,
  reversed_by_id uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index grns_branch_date on grns(branch_id, doc_date);
create index grns_po on grns(po_id);
create index grns_vendor on grns(vendor_id);
create trigger grns_immutable before update or delete on grns for each row execute function trg_block_posted_header('billed_value', 'reversed_by_id');

create table grn_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  grn_id uuid not null references grns(id) on delete cascade,
  line_no integer not null default 1,
  po_line_id uuid references purchase_order_lines(id),
  product_id uuid not null references products(id),
  bin_id uuid not null references bins(id),
  qty numeric(18,3) not null check (qty > 0),
  unit_cost numeric(18,4) not null check (unit_cost >= 0),
  landed_cost_per_unit numeric(18,4) not null default 0,
  tax_class tax_class not null default 'standard',
  serials text[] not null default '{}',
  batch_no text,
  expiry_date date,
  billed_qty numeric(18,3) not null default 0
);
create index grn_lines_grn on grn_lines(grn_id);
create index grn_lines_product on grn_lines(product_id);
create index grn_lines_po_line on grn_lines(po_line_id);
create index grn_lines_bin on grn_lines(bin_id);
create trigger grn_lines_immutable before update or delete on grn_lines for each row execute function trg_block_posted_lines('grns', 'grn_id');

create table landed_costs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  grn_id uuid not null references grns(id),
  cost_type text not null check (cost_type in ('freight', 'duty', 'clearing', 'transport', 'insurance', 'other')),
  description text,
  amount numeric(18,2) not null check (amount > 0),
  basis text not null default 'value' check (basis in ('value', 'quantity')),
  vendor_id uuid references vendors(id),
  status doc_status not null default 'draft',
  allocation jsonb,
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
create index landed_costs_grn on landed_costs(grn_id);
create index landed_costs_branch on landed_costs(branch_id, doc_date);
create trigger landed_costs_immutable before update or delete on landed_costs for each row execute function trg_block_posted_header();

create table vendor_bills (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  vendor_bill_no text,
  doc_date date not null default current_date,
  due_date date,
  vendor_id uuid not null references vendors(id),
  po_id uuid references purchase_orders(id),
  status doc_status not null default 'draft',
  subtotal numeric(18,2) not null default 0,
  tax_total numeric(18,2) not null default 0,
  grand_total numeric(18,2) not null default 0,
  taxes jsonb not null default '[]'::jsonb,
  match_warnings jsonb not null default '[]'::jsonb,
  journal_id uuid references journals(id),
  notes text,
  validated_at timestamptz,
  validated_by uuid,
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid,
  reversed_by_id uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index vendor_bills_branch_date on vendor_bills(branch_id, doc_date);
create index vendor_bills_vendor on vendor_bills(vendor_id);
create index vendor_bills_status on vendor_bills(status);
create unique index vendor_bills_vendor_ref on vendor_bills(vendor_id, vendor_bill_no) where vendor_bill_no is not null and status <> 'cancelled';
create trigger vendor_bills_immutable before update or delete on vendor_bills for each row execute function trg_block_posted_header('reversed_by_id');

create table vendor_bill_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  bill_id uuid not null references vendor_bills(id) on delete cascade,
  line_no integer not null default 1,
  grn_line_id uuid references grn_lines(id),
  product_id uuid references products(id),
  account_id uuid references accounts(id),          -- for service/expense lines
  description text,
  qty numeric(18,3) not null check (qty > 0),
  unit_cost numeric(18,4) not null check (unit_cost >= 0),
  tax_class tax_class not null default 'standard',
  line_total numeric(18,2) generated always as (round(qty * unit_cost, 2)) stored,
  check (grn_line_id is not null or account_id is not null)
);
create index vendor_bill_lines_bill on vendor_bill_lines(bill_id);
create index vendor_bill_lines_grn_line on vendor_bill_lines(grn_line_id);
create trigger vendor_bill_lines_immutable before update or delete on vendor_bill_lines for each row execute function trg_block_posted_lines('vendor_bills', 'bill_id');

create table vendor_payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  vendor_id uuid not null references vendors(id),
  method payment_method not null check (method in ('cash', 'bank_transfer', 'momo', 'cheque')),
  bank_account_id uuid references bank_accounts(id),
  reference text,
  gross_amount numeric(18,2) not null check (gross_amount > 0),   -- amount settled against bills
  wht_rate numeric(9,4) not null default 0,
  wht_amount numeric(18,2) not null default 0,
  net_amount numeric(18,2) not null default 0,
  cheque_no text,
  status doc_status not null default 'draft',
  journal_id uuid references journals(id),
  notes text,
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid,
  reversed_by_id uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index vendor_payments_branch_date on vendor_payments(branch_id, doc_date);
create index vendor_payments_vendor on vendor_payments(vendor_id);
create trigger vendor_payments_immutable before update or delete on vendor_payments for each row execute function trg_block_posted_header('reversed_by_id');

create table vendor_payment_allocations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  payment_id uuid references vendor_payments(id) on delete cascade,
  debit_note_id uuid,
  bill_id uuid not null references vendor_bills(id),
  amount numeric(18,2) not null check (amount > 0),
  is_reversed boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index vendor_payment_allocations_payment on vendor_payment_allocations(payment_id);
create index vendor_payment_allocations_bill on vendor_payment_allocations(bill_id);

create table wht_certificates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  cert_no text not null,
  direction text not null check (direction in ('payable', 'receivable')),
  vendor_id uuid references vendors(id),
  customer_id uuid references customers(id),
  vendor_payment_id uuid references vendor_payments(id),
  receipt_id uuid references receipts(id),
  gross_amount numeric(18,2) not null,
  rate numeric(9,4) not null,
  wht_amount numeric(18,2) not null,
  issued_on date not null,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index wht_certificates_vendor on wht_certificates(vendor_id);

create table issued_cheques (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  vendor_payment_id uuid references vendor_payments(id),
  vendor_id uuid references vendors(id),
  payee text not null,
  cheque_no text not null,
  bank_account_id uuid not null references bank_accounts(id),
  cheque_date date not null,
  amount numeric(18,2) not null check (amount > 0),
  status issued_cheque_status not null default 'issued',
  presented_on date,
  cleared_on date,
  returned_on date,
  return_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (bank_account_id, cheque_no)
);
create index issued_cheques_status on issued_cheques(status, cheque_date);

create table debit_notes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  vendor_id uuid not null references vendors(id),
  bill_id uuid references vendor_bills(id),
  reason text not null,
  status doc_status not null default 'draft',
  subtotal numeric(18,2) not null default 0,
  tax_total numeric(18,2) not null default 0,
  grand_total numeric(18,2) not null default 0,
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
create index debit_notes_vendor on debit_notes(vendor_id);
create index debit_notes_branch on debit_notes(branch_id, doc_date);
create trigger debit_notes_immutable before update or delete on debit_notes for each row execute function trg_block_posted_header();
alter table vendor_payment_allocations add constraint vpa_debit_note_fk foreign key (debit_note_id) references debit_notes(id);

create table debit_note_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  debit_note_id uuid not null references debit_notes(id) on delete cascade,
  line_no integer not null default 1,
  product_id uuid not null references products(id),
  bin_id uuid not null references bins(id),
  qty numeric(18,3) not null check (qty > 0),
  unit_cost numeric(18,4) not null,
  tax_class tax_class not null default 'standard',
  line_total numeric(18,2) generated always as (round(qty * unit_cost, 2)) stored
);
create index debit_note_lines_dn on debit_note_lines(debit_note_id);
create trigger debit_note_lines_immutable before update or delete on debit_note_lines for each row execute function trg_block_posted_lines('debit_notes', 'debit_note_id');

create or replace view v_bill_balances with (security_invoker = true) as
select b.id as bill_id, b.org_id, b.branch_id, b.vendor_id, b.doc_no, b.vendor_bill_no, b.doc_date, b.due_date, b.grand_total,
       coalesce((select sum(amount) from vendor_payment_allocations a where a.bill_id = b.id and not a.is_reversed), 0) as paid,
       b.grand_total - coalesce((select sum(amount) from vendor_payment_allocations a where a.bill_id = b.id and not a.is_reversed), 0) as balance_due,
       greatest(local_today(b.org_id) - b.due_date, 0) as days_overdue
from vendor_bills b where b.status = 'posted';

create or replace function vendor_ap_balance(p_vendor uuid) returns numeric
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(sum(jl.credit - jl.debit), 0)
  from journal_lines jl join accounts a on a.id = jl.account_id and a.control_type = 'AP'
  join journals j on j.id = jl.journal_id and j.status = 'posted'
  where jl.vendor_id = p_vendor;
$$;

-- ---------------------------------------------------------------- PO workflow
create or replace function approve_po(p_id uuid) returns purchase_orders
language plpgsql security definer set search_path = public, extensions as $$
declare po purchase_orders%rowtype;
begin
  select * into po from purchase_orders where id = p_id for update;
  if not found or po.org_id <> auth_org_id() then raise exception 'PO not found'; end if;
  perform require_permission('purchasing.approve');
  perform require_branch(po.branch_id);
  if po.status <> 'draft' then raise exception 'PO is %', po.status; end if;
  if not exists (select 1 from purchase_order_lines where po_id = p_id) then raise exception 'Add at least one line'; end if;
  perform recalc_po(p_id);
  update purchase_orders set status = 'approved', approved_by = auth.uid(), approved_at = now(),
         doc_no = coalesce(doc_no, next_doc_number(org_id, branch_id, 'PO', doc_date))
   where id = p_id returning * into po;
  return po;
end $$;

create or replace function send_po(p_id uuid) returns purchase_orders
language plpgsql security definer set search_path = public, extensions as $$
declare po purchase_orders%rowtype; v vendors%rowtype;
begin
  select * into po from purchase_orders where id = p_id for update;
  if not found or po.org_id <> auth_org_id() then raise exception 'PO not found'; end if;
  perform require_permission('purchasing.edit');
  if po.status not in ('approved', 'sent') then raise exception 'Approve the PO before sending it'; end if;
  select * into v from vendors where id = po.vendor_id;
  update purchase_orders set status = case when status = 'approved' then 'sent'::po_status else status end, sent_at = now() where id = p_id returning * into po;
  perform enqueue_sms(po.org_id, po.branch_id, 'po_sent', v.phone,
    jsonb_build_object('vendor', v.name, 'doc_no', po.doc_no, 'amount', to_char(po.grand_total, 'FM999,999,990.00'),
                       'expected', coalesce(to_char(po.expected_date, 'DD/MM/YYYY'), '')), 'purchase_order', po.id, null);
  return po;
end $$;

create or replace function close_po(p_id uuid) returns purchase_orders
language plpgsql security definer set search_path = public, extensions as $$
declare po purchase_orders%rowtype;
begin
  select * into po from purchase_orders where id = p_id for update;
  if not found or po.org_id <> auth_org_id() then raise exception 'PO not found'; end if;
  perform require_permission('purchasing.approve');
  if po.status not in ('approved', 'sent', 'partially_received', 'received') then raise exception 'PO is %', po.status; end if;
  update purchase_orders set status = 'closed' where id = p_id returning * into po;
  return po;
end $$;

create or replace function approve_requisition(p_id uuid) returns purchase_requisitions
language plpgsql security definer set search_path = public, extensions as $$
declare r purchase_requisitions%rowtype;
begin
  select * into r from purchase_requisitions where id = p_id for update;
  if not found or r.org_id <> auth_org_id() then raise exception 'Requisition not found'; end if;
  perform require_permission('purchasing.approve');
  perform require_branch(r.branch_id);
  if r.status <> 'draft' then raise exception 'Requisition is %', r.status; end if;
  update purchase_requisitions set status = 'validated', approved_by = auth.uid(), approved_at = now(),
         doc_no = coalesce(doc_no, next_doc_number(org_id, branch_id, 'PR', doc_date)) where id = p_id returning * into r;
  return r;
end $$;

-- Builds a draft PO from an approved requisition, using each product's last cost.
create or replace function requisition_to_po(p_id uuid, p_vendor uuid) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare r purchase_requisitions%rowtype; v_po uuid; n integer := 0; l record;
begin
  select * into r from purchase_requisitions where id = p_id for update;
  if not found or r.org_id <> auth_org_id() then raise exception 'Requisition not found'; end if;
  perform require_permission('purchasing.edit');
  if r.status <> 'validated' then raise exception 'Approve the requisition first'; end if;
  if r.po_id is not null then raise exception 'A PO already exists for this requisition'; end if;
  insert into purchase_orders(org_id, branch_id, vendor_id, requisition_id, expected_date, delivery_bin_id, created_by)
  values (r.org_id, r.branch_id, p_vendor, r.id, r.needed_by,
          (select id from bins where branch_id = r.branch_id and bin_type = 'receiving' order by code limit 1), auth.uid())
  returning id into v_po;
  for l in select rl.*, p.last_cost, p.avg_cost, p.tax_class, p.name from purchase_requisition_lines rl join products p on p.id = rl.product_id
           where rl.requisition_id = p_id loop
    n := n + 1;
    insert into purchase_order_lines(org_id, po_id, line_no, product_id, description, qty, unit_cost, tax_class)
    values (r.org_id, v_po, n, l.product_id, l.name, l.qty, coalesce(l.last_cost, l.avg_cost, 0), l.tax_class);
  end loop;
  update purchase_requisitions set po_id = v_po where id = p_id;
  return v_po;
end $$;

-- Requisition from the below-reorder report for a branch.
create or replace function requisition_from_reorder(p_branch uuid) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_org uuid := auth_org_id(); n integer;
begin
  perform require_permission('purchasing.edit');
  perform require_branch(p_branch);
  insert into purchase_requisitions(org_id, branch_id, notes, created_by)
  values (v_org, p_branch, 'Generated from below-reorder report', auth.uid()) returning id into v_id;
  insert into purchase_requisition_lines(org_id, requisition_id, product_id, qty)
  select v_org, v_id, product_id, suggested_qty from rpt_below_reorder(p_branch) where suggested_qty > 0;
  get diagnostics n = row_count;
  if n = 0 then delete from purchase_requisitions where id = v_id; raise exception 'No items are below their reorder level'; end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------- GRN posting: Dr Inventory / Cr GRNI
create or replace function post_grn(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare g grns%rowtype; l record; v_total numeric := 0; v_val numeric; v_journal uuid; v_open numeric; s text; po purchase_orders%rowtype;
begin
  select * into g from grns where id = p_id for update;
  if not found or g.org_id <> auth_org_id() then raise exception 'GRN not found'; end if;
  perform require_permission('purchasing.grn');
  perform require_branch(g.branch_id);
  if g.status not in ('draft', 'validated') then raise exception 'GRN is already %', g.status; end if;
  if not exists (select 1 from grn_lines where grn_id = p_id) then raise exception 'Add at least one line'; end if;
  perform assert_period_open(g.org_id, g.doc_date);
  perform begin_posting();
  if g.po_id is not null then
    select * into po from purchase_orders where id = g.po_id for update;
    if po.status not in ('approved', 'sent', 'partially_received') then raise exception 'PO % is % and cannot be received against', po.doc_no, po.status; end if;
    if po.vendor_id <> g.vendor_id then raise exception 'GRN vendor differs from the PO vendor'; end if;
  end if;
  g.doc_no := next_doc_number(g.org_id, g.branch_id, 'GRN', g.doc_date);
  for l in select gl.*, p.is_serial_tracked, p.sku from grn_lines gl join products p on p.id = gl.product_id where gl.grn_id = p_id order by gl.line_no loop
    if (select branch_id from bins where id = l.bin_id) <> g.branch_id then raise exception 'Line %: bin is not in this branch', l.line_no; end if;
    if l.po_line_id is not null then
      select qty - received_qty into v_open from purchase_order_lines where id = l.po_line_id and po_id = g.po_id for update;
      if v_open is null then raise exception 'Line %: PO line not on this PO', l.line_no; end if;
      if l.qty > v_open * (1 + setting_num(g.org_id, 'grn_over_receipt_pct', 0) / 100) then
        raise exception 'Line % (%): receiving % but only % outstanding on the PO', l.line_no, l.sku, l.qty, v_open;
      end if;
      update purchase_order_lines set received_qty = received_qty + l.qty where id = l.po_line_id;
    end if;
    if l.is_serial_tracked and coalesce(array_length(l.serials, 1), 0) <> l.qty then
      raise exception 'Line % (%): capture one serial per unit', l.line_no, l.sku;
    end if;
    perform apply_receipt_cost(l.product_id, l.qty, l.unit_cost, 'grn', g.id);
    v_val := stock_move(g.org_id, g.branch_id, l.product_id, l.bin_id, l.qty, l.unit_cost, 'grn', 'grn', g.id, g.doc_no, l.id, g.doc_date,
                        null, l.bin_id, coalesce(l.batch_no, ''), l.serials);
    v_total := v_total + v_val;
    foreach s in array l.serials loop
      insert into serial_register(org_id, branch_id, product_id, serial_no, status, grn_id, created_by)
      values (g.org_id, g.branch_id, l.product_id, s, 'in_stock', g.id, auth.uid());
    end loop;
  end loop;
  v_journal := gl_post(g.org_id, g.branch_id, g.doc_date, 'grn', g.id, g.doc_no, 'Goods received ' || g.doc_no, jsonb_build_array(
    jsonb_build_object('account_id', account_for(g.org_id, 'INVENTORY'), 'debit', v_total),
    jsonb_build_object('account_id', account_for(g.org_id, 'GRNI'), 'credit', v_total, 'vendor_id', g.vendor_id)));
  update grns set status = 'posted', doc_no = g.doc_no, total_value = v_total, journal_id = v_journal, posted_at = now(), posted_by = auth.uid()
   where id = p_id;
  if g.po_id is not null then
    update purchase_orders set status = case when (select bool_and(received_qty >= qty) from purchase_order_lines where po_id = g.po_id)
                                         then 'received'::po_status else 'partially_received'::po_status end
     where id = g.po_id;
  end if;
  return jsonb_build_object('status', 'posted', 'doc_no', g.doc_no, 'value', v_total);
end $$;

-- ---------------------------------------------------------------- landed costs: Dr Inventory (on hand) / Dr COGS (sold) / Cr Landed-cost clearing
create or replace function post_landed_cost(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare lc landed_costs%rowtype; g grns%rowtype; l record; v_base numeric; v_share numeric; v_alloc numeric := 0; v_n integer; i integer := 0;
        v_onhand numeric; v_inv_part numeric; v_cogs_part numeric; v_inv_total numeric := 0; v_cogs_total numeric := 0; b record;
        v_bin_total numeric; v_bin_part numeric; v_allocs jsonb := '[]'::jsonb; v_journal uuid;
begin
  select * into lc from landed_costs where id = p_id for update;
  if not found or lc.org_id <> auth_org_id() then raise exception 'Landed cost not found'; end if;
  perform require_permission('purchasing.grn');
  perform require_branch(lc.branch_id);
  if lc.status not in ('draft', 'validated') then raise exception 'Already %', lc.status; end if;
  select * into g from grns where id = lc.grn_id;
  if g.status <> 'posted' then raise exception 'Post the GRN first'; end if;
  perform assert_period_open(lc.org_id, lc.doc_date);
  perform begin_posting();
  select case when lc.basis = 'value' then sum(qty * unit_cost) else sum(qty) end, count(*) into v_base, v_n from grn_lines where grn_id = g.id;
  if coalesce(v_base, 0) = 0 then raise exception 'Nothing to allocate to'; end if;
  lc.doc_no := next_doc_number(lc.org_id, lc.branch_id, 'LC', lc.doc_date);
  for l in select * from grn_lines where grn_id = g.id order by line_no loop
    i := i + 1;
    v_share := case when i = v_n then lc.amount - v_alloc
                    else round(lc.amount * (case when lc.basis = 'value' then l.qty * l.unit_cost else l.qty end) / v_base, 2) end;
    v_alloc := v_alloc + v_share;
    select coalesce(sum(qty), 0) into v_onhand from stock_balances where product_id = l.product_id and qty > 0;
    v_inv_part := round(v_share * least(v_onhand, l.qty) / l.qty, 2);
    v_cogs_part := v_share - v_inv_part;
    if v_inv_part > 0 then
      perform apply_value_to_cost(l.product_id, v_inv_part, 'landed_cost', lc.id);
      -- spread the value over the bins holding the product (value-only ledger lines)
      select sum(qty) into v_bin_total from stock_balances where product_id = l.product_id and qty > 0;
      v_bin_part := 0;
      for b in select * from stock_balances where product_id = l.product_id and qty > 0 order by qty desc loop
        if v_bin_part + round(v_inv_part * b.qty / v_bin_total, 2) > v_inv_part then exit; end if;
        insert into stock_ledger(org_id, branch_id, product_id, bin_id, move, qty_in, qty_out, unit_cost, value, doc_type, doc_id, doc_no, doc_date, notes)
        values (lc.org_id, b.branch_id, l.product_id, b.bin_id, 'cost_adjust', 0, 0, 0, round(v_inv_part * b.qty / v_bin_total, 2),
                'landed_cost', lc.id, lc.doc_no, lc.doc_date, lc.cost_type || ' allocation');
        v_bin_part := v_bin_part + round(v_inv_part * b.qty / v_bin_total, 2);
      end loop;
      if v_inv_part - v_bin_part <> 0 then
        insert into stock_ledger(org_id, branch_id, product_id, bin_id, move, qty_in, qty_out, unit_cost, value, doc_type, doc_id, doc_no, doc_date, notes)
        select lc.org_id, branch_id, l.product_id, bin_id, 'cost_adjust', 0, 0, 0, v_inv_part - v_bin_part, 'landed_cost', lc.id, lc.doc_no, lc.doc_date, 'rounding'
          from stock_balances where product_id = l.product_id and qty > 0 order by qty desc limit 1;
      end if;
    end if;
    update grn_lines set landed_cost_per_unit = landed_cost_per_unit + round(v_share / l.qty, 4) where id = l.id;
    v_inv_total := v_inv_total + v_inv_part; v_cogs_total := v_cogs_total + v_cogs_part;
    v_allocs := v_allocs || jsonb_build_object('grn_line_id', l.id, 'product_id', l.product_id, 'amount', v_share, 'to_inventory', v_inv_part, 'to_cogs', v_cogs_part);
  end loop;
  v_journal := gl_post(lc.org_id, lc.branch_id, lc.doc_date, 'landed_cost', lc.id, lc.doc_no, 'Landed cost ' || lc.cost_type || ' on ' || g.doc_no,
    jsonb_build_array(
      jsonb_build_object('account_id', account_for(lc.org_id, 'INVENTORY'), 'debit', v_inv_total),
      jsonb_build_object('account_id', account_for(lc.org_id, 'COGS'), 'debit', v_cogs_total),
      jsonb_build_object('account_id', account_for(lc.org_id, 'LANDED_COST_CLEARING'), 'credit', lc.amount, 'vendor_id', lc.vendor_id)));
  update landed_costs set status = 'posted', doc_no = lc.doc_no, allocation = v_allocs, journal_id = v_journal, posted_at = now(), posted_by = auth.uid()
   where id = p_id;
  return jsonb_build_object('status', 'posted', 'doc_no', lc.doc_no, 'to_inventory', v_inv_total, 'to_cogs', v_cogs_total);
end $$;

-- ---------------------------------------------------------------- vendor bills: Dr GRNI / expense, Dr input taxes, Cr AP
create or replace function post_vendor_bill(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare b vendor_bills%rowtype; l record; v_lines jsonb := '[]'::jsonb; v_taxin jsonb := '[]'::jsonb; t record; v_tax numeric := 0;
        v_sub numeric := 0; v_grni numeric := 0; v_var numeric := 0; v_warn jsonb := '[]'::jsonb; v_journal uuid; v_open numeric;
        v_taxes jsonb := '[]'::jsonb; v_terms integer;
begin
  select * into b from vendor_bills where id = p_id for update;
  if not found or b.org_id <> auth_org_id() then raise exception 'Bill not found'; end if;
  perform require_permission('purchasing.bill');
  perform require_branch(b.branch_id);
  if b.status not in ('draft', 'validated') then raise exception 'Bill is already %', b.status; end if;
  if not exists (select 1 from vendor_bill_lines where bill_id = p_id) then raise exception 'Add at least one line'; end if;
  perform assert_period_open(b.org_id, b.doc_date);
  perform begin_posting();

  for l in select bl.*, gl.unit_cost as grn_cost, gl.qty as grn_qty, gl.billed_qty as grn_billed, gl.grn_id, gr.vendor_id as grn_vendor, gr.status as grn_status
             from vendor_bill_lines bl left join grn_lines gl on gl.id = bl.grn_line_id left join grns gr on gr.id = gl.grn_id
            where bl.bill_id = p_id order by bl.line_no loop
    v_sub := v_sub + l.line_total;
    v_taxin := v_taxin || jsonb_build_object('tax_class', l.tax_class, 'taxable', l.line_total);
    if l.grn_line_id is not null then
      if l.grn_status <> 'posted' or l.grn_vendor <> b.vendor_id then raise exception 'Line %: GRN line is not a posted receipt from this vendor', l.line_no; end if;
      v_open := l.grn_qty - l.grn_billed;
      if l.qty > v_open then
        raise exception 'Line %: billing % but only % received and not yet billed', l.line_no, l.qty, v_open;
      end if;
      if l.unit_cost <> l.grn_cost then
        v_warn := v_warn || jsonb_build_object('line', l.line_no, 'type', 'price', 'grn_cost', l.grn_cost, 'bill_cost', l.unit_cost);
      end if;
      v_grni := v_grni + round(l.qty * l.grn_cost, 2);
      v_var := v_var + (l.line_total - round(l.qty * l.grn_cost, 2));
      update grn_lines set billed_qty = billed_qty + l.qty where id = l.grn_line_id;
      update grns set billed_value = billed_value + round(l.qty * l.grn_cost, 2) where id = l.grn_id;
    else
      v_lines := v_lines || jsonb_build_object('account_id', l.account_id, 'debit', l.line_total, 'vendor_id', b.vendor_id, 'memo', coalesce(l.description, 'Bill line'));
    end if;
  end loop;
  if v_grni > 0 then v_lines := v_lines || jsonb_build_object('account_id', account_for(b.org_id, 'GRNI'), 'debit', v_grni, 'vendor_id', b.vendor_id); end if;
  if v_var <> 0 then v_lines := v_lines || jsonb_build_object('account_id', account_for(b.org_id, 'PURCHASE_PRICE_VARIANCE'), 'debit', v_var, 'memo', 'Price variance'); end if;
  -- recoverable input taxes (VAT, NHIL and GETFund are all recoverable under Act 1151)
  for t in select * from calc_tax_breakdown(b.org_id, b.doc_date, v_taxin) loop
    if t.amount = 0 then continue; end if;
    if t.input_account_id is null then raise exception 'Tax % has no input account', t.code; end if;
    v_lines := v_lines || jsonb_build_object('account_id', t.input_account_id, 'debit', t.amount, 'memo', 'Input ' || t.name);
    v_tax := v_tax + t.amount;
    v_taxes := v_taxes || to_jsonb(t);
  end loop;
  v_lines := v_lines || jsonb_build_object('account_id', account_for(b.org_id, 'AP'), 'credit', v_sub + v_tax, 'vendor_id', b.vendor_id, 'memo', 'Bill ' || coalesce(b.vendor_bill_no, ''));
  b.doc_no := next_doc_number(b.org_id, b.branch_id, 'BILL', b.doc_date);
  v_journal := gl_post(b.org_id, b.branch_id, b.doc_date, 'vendor_bill', b.id, b.doc_no, 'Vendor bill ' || b.doc_no, v_lines);
  select coalesce(pt.days, 30) into v_terms from vendors v left join payment_terms pt on pt.id = v.payment_terms_id where v.id = b.vendor_id;
  update vendor_bills set status = 'posted', doc_no = b.doc_no, subtotal = v_sub, tax_total = v_tax, grand_total = v_sub + v_tax, taxes = v_taxes,
         match_warnings = v_warn, journal_id = v_journal, due_date = coalesce(due_date, doc_date + coalesce(v_terms, 30)), posted_at = now(), posted_by = auth.uid()
   where id = p_id;
  return jsonb_build_object('status', 'posted', 'doc_no', b.doc_no, 'total', v_sub + v_tax, 'warnings', v_warn);
end $$;

-- ---------------------------------------------------------------- vendor payments: Dr AP / Cr Bank, Cr WHT payable
-- p_allocs: [{"bill_id":..,"amount":..}] (gross amounts settled)
create or replace function post_vendor_payment(p_id uuid, p_allocs jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare vp vendor_payments%rowtype; v vendors%rowtype; v_appr jsonb; v_rate numeric; v_wht numeric; v_net numeric; v_acc uuid;
        a jsonb; v_bal numeric; v_left numeric; v_amt numeric; v_journal uuid; bb record; v_cert text;
begin
  select * into vp from vendor_payments where id = p_id for update;
  if not found or vp.org_id <> auth_org_id() then raise exception 'Payment not found'; end if;
  perform require_permission('purchasing.pay');
  perform require_branch(vp.branch_id);
  if vp.status not in ('draft', 'validated') then raise exception 'Payment is already %', vp.status; end if;
  perform assert_period_open(vp.org_id, vp.doc_date);
  v_appr := approval_check(vp.org_id, vp.branch_id, 'VENDOR_PAYMENT', 'vendor_payment', vp.id, vp.gross_amount, vp.doc_no);
  if (v_appr ->> 'required')::boolean then return jsonb_build_object('status', 'approval_required') || v_appr; end if;
  perform begin_posting();
  select * into v from vendors where id = vp.vendor_id;
  v_rate := case when v.wht_applicable then coalesce(v.wht_rate, setting_num(vp.org_id, 'wht_rate_default', 0.03)) else 0 end;
  v_wht := round(vp.gross_amount * v_rate, 2);
  v_net := vp.gross_amount - v_wht;
  v_acc := coalesce((select gl_account_id from bank_accounts where id = vp.bank_account_id), deposit_account_for(vp.org_id, vp.branch_id, vp.method));
  vp.doc_no := next_doc_number(vp.org_id, vp.branch_id, 'PAY', vp.doc_date);

  v_left := vp.gross_amount;
  if p_allocs is not null then
    for a in select * from jsonb_array_elements(p_allocs) loop
      select balance_due into v_bal from v_bill_balances where bill_id = (a ->> 'bill_id')::uuid and vendor_id = vp.vendor_id;
      if v_bal is null then raise exception 'Bill is not an open bill of this vendor'; end if;
      v_amt := least(round((a ->> 'amount')::numeric, 2), v_bal, v_left);
      if v_amt > 0 then
        insert into vendor_payment_allocations(org_id, branch_id, payment_id, bill_id, amount, created_by) values (vp.org_id, vp.branch_id, vp.id, (a ->> 'bill_id')::uuid, v_amt, auth.uid());
        v_left := v_left - v_amt;
      end if;
    end loop;
  else
    for bb in select bill_id, balance_due from v_bill_balances where vendor_id = vp.vendor_id and balance_due > 0 order by due_date, doc_date loop
      exit when v_left <= 0;
      v_amt := least(bb.balance_due, v_left);
      insert into vendor_payment_allocations(org_id, branch_id, payment_id, bill_id, amount, created_by) values (vp.org_id, vp.branch_id, vp.id, bb.bill_id, v_amt, auth.uid());
      v_left := v_left - v_amt;
    end loop;
  end if;

  v_journal := gl_post(vp.org_id, vp.branch_id, vp.doc_date, 'vendor_payment', vp.id, vp.doc_no, 'Payment to ' || v.name, jsonb_build_array(
    jsonb_build_object('account_id', account_for(vp.org_id, 'AP'), 'debit', vp.gross_amount, 'vendor_id', vp.vendor_id),
    jsonb_build_object('account_id', v_acc, 'credit', v_net),
    jsonb_build_object('account_id', account_for(vp.org_id, 'WHT_PAYABLE'), 'credit', v_wht, 'vendor_id', vp.vendor_id)));
  if v_wht > 0 then
    v_cert := next_doc_number(vp.org_id, vp.branch_id, 'WHT', vp.doc_date);
    insert into wht_certificates(org_id, branch_id, cert_no, direction, vendor_id, vendor_payment_id, gross_amount, rate, wht_amount, issued_on, created_by)
    values (vp.org_id, vp.branch_id, v_cert, 'payable', vp.vendor_id, vp.id, vp.gross_amount, v_rate, v_wht, vp.doc_date, auth.uid());
  end if;
  if vp.method = 'cheque' then
    if coalesce(trim(vp.cheque_no), '') = '' or vp.bank_account_id is null then raise exception 'Cheque payments need a cheque number and bank account'; end if;
    insert into issued_cheques(org_id, branch_id, vendor_payment_id, vendor_id, payee, cheque_no, bank_account_id, cheque_date, amount, created_by)
    values (vp.org_id, vp.branch_id, vp.id, vp.vendor_id, v.name, vp.cheque_no, vp.bank_account_id, vp.doc_date, v_net, auth.uid());
  end if;
  update vendor_payments set status = 'posted', doc_no = vp.doc_no, wht_rate = v_rate, wht_amount = v_wht, net_amount = v_net,
         journal_id = v_journal, posted_at = now(), posted_by = auth.uid() where id = p_id;
  return jsonb_build_object('status', 'posted', 'doc_no', vp.doc_no, 'net', v_net, 'wht', v_wht, 'wht_certificate', v_cert, 'unallocated', v_left);
end $$;

create or replace function set_issued_cheque_status(p_id uuid, p_status issued_cheque_status, p_on date, p_reason text default null) returns issued_cheques
language plpgsql security definer set search_path = public, extensions as $$
declare ic issued_cheques%rowtype; vp vendor_payments%rowtype; v_rev uuid;
begin
  select * into ic from issued_cheques where id = p_id for update;
  if not found or ic.org_id <> auth_org_id() then raise exception 'Cheque not found'; end if;
  perform require_permission('purchasing.pay');
  perform require_branch(ic.branch_id);
  if ic.status in ('cleared', 'returned', 'cancelled') then raise exception 'Cheque is already %', ic.status; end if;
  if p_status = 'presented' then update issued_cheques set status = 'presented', presented_on = p_on where id = p_id;
  elsif p_status = 'cleared' then update issued_cheques set status = 'cleared', cleared_on = p_on where id = p_id;
  elsif p_status in ('returned', 'cancelled') then
    if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
    -- money never left: reverse the payment journal and re-open the bills
    select * into vp from vendor_payments where id = ic.vendor_payment_id for update;
    if vp.id is not null then
      v_rev := gl_reverse(vp.journal_id, p_on, 'Cheque ' || ic.cheque_no || ' ' || p_status::text || ': ' || p_reason);
      update vendor_payment_allocations set is_reversed = true where payment_id = vp.id;
      update vendor_payments set reversed_by_id = vp.id where id = vp.id;
    end if;
    update issued_cheques set status = p_status, returned_on = p_on, return_reason = p_reason where id = p_id;
  else raise exception 'Invalid status';
  end if;
  select * into ic from issued_cheques where id = p_id;
  return ic;
end $$;

-- ---------------------------------------------------------------- debit notes (purchase returns): Dr AP / Cr Inventory, Cr input taxes
create or replace function post_debit_note(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare dn debit_notes%rowtype; l record; v_val numeric; v_stock numeric := 0; v_sub numeric := 0; v_taxin jsonb := '[]'::jsonb; t record;
        v_tax numeric := 0; v_lines jsonb := '[]'::jsonb; v_journal uuid; v_bal numeric;
begin
  select * into dn from debit_notes where id = p_id for update;
  if not found or dn.org_id <> auth_org_id() then raise exception 'Debit note not found'; end if;
  perform require_permission('purchasing.bill');
  perform require_branch(dn.branch_id);
  if dn.status not in ('draft', 'validated') then raise exception 'Already %', dn.status; end if;
  perform assert_period_open(dn.org_id, dn.doc_date);
  perform begin_posting();
  dn.doc_no := next_doc_number(dn.org_id, dn.branch_id, 'DBN', dn.doc_date);
  for l in select dl.*, p.avg_cost from debit_note_lines dl join products p on p.id = dl.product_id where dl.debit_note_id = p_id loop
    v_val := stock_move(dn.org_id, dn.branch_id, l.product_id, l.bin_id, -l.qty, l.avg_cost, 'vendor_return', 'debit_note', dn.id, dn.doc_no, l.id,
                        dn.doc_date, l.bin_id, null, dn.reason);
    v_stock := v_stock - v_val;
    v_sub := v_sub + l.line_total;
    v_taxin := v_taxin || jsonb_build_object('tax_class', l.tax_class, 'taxable', l.line_total);
  end loop;
  v_lines := jsonb_build_array(jsonb_build_object('account_id', account_for(dn.org_id, 'INVENTORY'), 'credit', v_stock));
  if v_sub - v_stock <> 0 then
    v_lines := v_lines || jsonb_build_object('account_id', account_for(dn.org_id, 'PURCHASE_PRICE_VARIANCE'), 'credit', v_sub - v_stock);
  end if;
  for t in select * from calc_tax_breakdown(dn.org_id, dn.doc_date, v_taxin) loop
    if t.amount = 0 then continue; end if;
    v_lines := v_lines || jsonb_build_object('account_id', t.input_account_id, 'credit', t.amount);
    v_tax := v_tax + t.amount;
  end loop;
  v_lines := v_lines || jsonb_build_object('account_id', account_for(dn.org_id, 'AP'), 'debit', v_sub + v_tax, 'vendor_id', dn.vendor_id);
  v_journal := gl_post(dn.org_id, dn.branch_id, dn.doc_date, 'debit_note', dn.id, dn.doc_no, 'Purchase return ' || dn.doc_no, v_lines);
  update debit_notes set status = 'posted', doc_no = dn.doc_no, subtotal = v_sub, tax_total = v_tax, grand_total = v_sub + v_tax,
         journal_id = v_journal, posted_at = now(), posted_by = auth.uid() where id = p_id;
  if dn.bill_id is not null then
    select balance_due into v_bal from v_bill_balances where bill_id = dn.bill_id;
    if least(coalesce(v_bal, 0), v_sub + v_tax) > 0 then
      insert into vendor_payment_allocations(org_id, branch_id, debit_note_id, bill_id, amount, created_by)
      values (dn.org_id, dn.branch_id, dn.id, dn.bill_id, least(v_bal, v_sub + v_tax), auth.uid());
    end if;
  end if;
  return jsonb_build_object('status', 'posted', 'doc_no', dn.doc_no, 'total', v_sub + v_tax);
end $$;
