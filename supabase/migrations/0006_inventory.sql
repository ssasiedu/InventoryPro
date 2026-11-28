-- 0006_inventory.sql
-- Stock documents, immutable stock ledger, balances, transfers with acceptance, counts, serials.
set search_path to public, extensions;

create table stock_documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_type stock_doc_type not null,
  doc_no text,
  doc_date date not null default current_date,
  status doc_status not null default 'draft',
  transfer_stage transfer_stage,
  dest_branch_id uuid references branches(id),
  reason_code text,
  notes text,
  source_type text,            -- sales_invoice, grn, credit_note, debit_note, stock_count, transfer
  source_id uuid,
  waybill_no text,
  job_order_id uuid,
  total_value numeric(18,2) not null default 0,
  validated_at timestamptz,
  validated_by uuid,
  dispatched_at timestamptz,
  dispatched_by uuid,
  received_at timestamptz,
  received_by uuid,
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid references stock_documents(id),
  reversed_by_id uuid references stock_documents(id),
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (doc_type <> 'branch_transfer' or dest_branch_id is not null),
  check (dest_branch_id is null or dest_branch_id <> branch_id)
);
create index stock_documents_branch_date on stock_documents(branch_id, doc_date);
create index stock_documents_status on stock_documents(status);
create index stock_documents_dest on stock_documents(dest_branch_id);
create index stock_documents_source on stock_documents(source_type, source_id);
create unique index stock_documents_doc_no on stock_documents(org_id, doc_no) where doc_no is not null;

create table stock_document_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  doc_id uuid not null references stock_documents(id) on delete cascade,
  line_no integer not null default 1,
  product_id uuid not null references products(id),
  from_bin_id uuid references bins(id),
  to_bin_id uuid references bins(id),
  adj_sign smallint not null default 1 check (adj_sign in (-1, 1)),
  qty numeric(18,3) not null check (qty > 0),
  unit_cost numeric(18,4),
  reason_code text,
  serials text[] not null default '{}',
  batch_no text,
  expiry_date date,
  received_qty numeric(18,3) not null default 0,
  damaged_qty numeric(18,3) not null default 0,
  short_qty numeric(18,3) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index stock_document_lines_doc on stock_document_lines(doc_id);
create index stock_document_lines_product on stock_document_lines(product_id);
create index stock_document_lines_from on stock_document_lines(from_bin_id);
create index stock_document_lines_to on stock_document_lines(to_bin_id);

create trigger stock_documents_immutable before update or delete on stock_documents
  for each row execute function trg_block_posted_header('transfer_stage', 'received_at', 'received_by', 'job_order_id', 'waybill_no', 'reversed_by_id');
create trigger stock_document_lines_immutable before update or delete on stock_document_lines
  for each row execute function trg_block_posted_lines('stock_documents', 'doc_id');

create table stock_balances (
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  product_id uuid not null references products(id),
  bin_id uuid not null references bins(id),
  qty numeric(18,3) not null default 0,
  reserved_qty numeric(18,3) not null default 0 check (reserved_qty >= 0),
  value numeric(18,2) not null default 0,
  last_moved_at timestamptz,
  primary key (product_id, bin_id)
);
create index stock_balances_branch on stock_balances(branch_id, product_id);
create index stock_balances_bin on stock_balances(bin_id);

create table stock_ledger (
  id bigserial primary key,
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  product_id uuid not null references products(id),
  bin_id uuid not null references bins(id),
  bin_from_id uuid references bins(id),
  bin_to_id uuid references bins(id),
  move ledger_move not null,
  qty_in numeric(18,3) not null default 0 check (qty_in >= 0),
  qty_out numeric(18,3) not null default 0 check (qty_out >= 0),
  unit_cost numeric(18,4) not null default 0,
  value numeric(18,2) not null,          -- signed: + in, - out
  running_qty numeric(18,3) not null default 0,
  running_value numeric(18,2) not null default 0,
  doc_type text not null,                -- stock_document, sales_invoice, grn, credit_note, debit_note
  doc_id uuid not null,
  doc_no text,
  doc_line_id uuid,
  doc_date date not null,
  moved_at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  serials text[] not null default '{}',
  notes text,
  check ((qty_in > 0) <> (qty_out > 0))
);
create index stock_ledger_product_bin on stock_ledger(product_id, bin_id, id);
create index stock_ledger_branch_date on stock_ledger(branch_id, doc_date);
create index stock_ledger_doc on stock_ledger(doc_type, doc_id);
create index stock_ledger_bin on stock_ledger(bin_id);

-- Ledger → balances. Stamps the running quantity/value and enforces the negative-stock rule.
create or replace function trg_stock_ledger_apply() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare b stock_balances%rowtype; v_allow boolean; v_bin_type bin_type;
begin
  insert into stock_balances(org_id, branch_id, product_id, bin_id) values (new.org_id, new.branch_id, new.product_id, new.bin_id)
  on conflict (product_id, bin_id) do nothing;
  select * into b from stock_balances where product_id = new.product_id and bin_id = new.bin_id for update;

  new.running_qty := b.qty + new.qty_in - new.qty_out;
  new.running_value := b.value + new.value;

  if new.running_qty < 0 then
    select allow_negative_stock into v_allow from branches where id = new.branch_id;
    select bin_type into v_bin_type from bins where id = new.bin_id;
    if not coalesce(v_allow, false) or v_bin_type = 'in_transit' then
      raise exception 'Insufficient stock: % in bin % would go to % (document %)',
        (select sku from products where id = new.product_id), (select code from bins where id = new.bin_id),
        new.running_qty, coalesce(new.doc_no, new.doc_type) using errcode = 'P0001';
    end if;
  end if;
  -- When a bin empties, clear residual rounding value so value tracks quantity.
  if new.running_qty = 0 and new.running_value <> 0 then
    new.value := new.value - new.running_value;
    new.running_value := 0;
  end if;

  update stock_balances set qty = new.running_qty, value = new.running_value, last_moved_at = now()
   where product_id = new.product_id and bin_id = new.bin_id;
  return new;
end $$;

create trigger stock_ledger_apply before insert on stock_ledger for each row execute function trg_stock_ledger_apply();
create trigger stock_ledger_immutable before update or delete on stock_ledger for each row execute function trg_block_all_changes();

-- Internal: write one ledger line. qty is signed (+ in, - out). Returns the signed value moved.
create or replace function stock_move(
  p_org uuid, p_branch uuid, p_product uuid, p_bin uuid, p_qty numeric, p_unit_cost numeric,
  p_move ledger_move, p_doc_type text, p_doc_id uuid, p_doc_no text, p_line uuid, p_date date,
  p_from uuid default null, p_to uuid default null, p_notes text default null, p_serials text[] default '{}'
) returns numeric
language plpgsql security definer set search_path = public, extensions as $$
declare v_value numeric(18,2); v_branch uuid;
begin
  if p_qty = 0 then return 0; end if;
  select branch_id into v_branch from bins where id = p_bin;
  if v_branch is null then raise exception 'Unknown bin %', p_bin; end if;
  if (select is_service from products where id = p_product) then return 0; end if;
  v_value := round(p_qty * coalesce(p_unit_cost, 0), 2);
  insert into stock_ledger(org_id, branch_id, product_id, bin_id, bin_from_id, bin_to_id, move, qty_in, qty_out,
                           unit_cost, value, doc_type, doc_id, doc_no, doc_line_id, doc_date, notes, serials)
  values (p_org, v_branch, p_product, p_bin, p_from, p_to, p_move, greatest(p_qty, 0), greatest(-p_qty, 0),
          coalesce(p_unit_cost, 0), v_value, p_doc_type, p_doc_id, p_doc_no, p_line, p_date, p_notes, coalesce(p_serials, '{}'));
  return v_value;
end $$;

-- Internal: weighted average cost update on a costed receipt (call BEFORE writing the ledger line).
create or replace function apply_receipt_cost(p_product uuid, p_qty numeric, p_unit_cost numeric, p_source_type text, p_source_id uuid)
returns numeric
language plpgsql security definer set search_path = public, extensions as $$
declare p products%rowtype; v_onhand numeric; v_new numeric(18,4);
begin
  select * into p from products where id = p_product for update;
  select coalesce(sum(qty), 0) into v_onhand from stock_balances where product_id = p_product;
  if v_onhand <= 0 then
    v_new := p_unit_cost;
  else
    v_new := round((v_onhand * p.avg_cost + p_qty * p_unit_cost) / (v_onhand + p_qty), 4);
  end if;
  if v_new is distinct from p.avg_cost then
    update products set avg_cost = v_new, last_cost = p_unit_cost where id = p_product;
    insert into cost_history(org_id, product_id, old_cost, new_cost, source_type, source_id, changed_by)
    values (p.org_id, p_product, p.avg_cost, v_new, p_source_type, p_source_id, auth.uid());
  else
    update products set last_cost = p_unit_cost where id = p_product;
  end if;
  return v_new;
end $$;

-- Internal: add value to existing stock without quantity (landed costs).
create or replace function apply_value_to_cost(p_product uuid, p_value numeric, p_source_type text, p_source_id uuid)
returns numeric
language plpgsql security definer set search_path = public, extensions as $$
declare p products%rowtype; v_onhand numeric; v_new numeric(18,4);
begin
  select * into p from products where id = p_product for update;
  select coalesce(sum(qty), 0) into v_onhand from stock_balances where product_id = p_product;
  if v_onhand <= 0 then return p.avg_cost; end if;
  v_new := round(p.avg_cost + p_value / v_onhand, 4);
  update products set avg_cost = v_new where id = p_product;
  insert into cost_history(org_id, product_id, old_cost, new_cost, source_type, source_id, changed_by)
  values (p.org_id, p_product, p.avg_cost, v_new, p_source_type, p_source_id, auth.uid());
  return v_new;
end $$;

create table transfer_receipts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),      -- receiving branch
  transfer_id uuid not null references stock_documents(id),
  received_at timestamptz not null default now(),
  received_by uuid,
  is_final boolean not null default false,
  notes text,
  lines jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index transfer_receipts_transfer on transfer_receipts(transfer_id);
create index transfer_receipts_branch on transfer_receipts(branch_id);

create table transfer_discrepancies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  transfer_id uuid not null references stock_documents(id),
  transfer_line_id uuid not null references stock_document_lines(id),
  product_id uuid not null references products(id),
  kind text not null check (kind in ('shortage', 'damage')),
  qty numeric(18,3) not null check (qty > 0),
  value numeric(18,2) not null default 0,
  reason text not null,
  adjustment_doc_id uuid references stock_documents(id),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index transfer_discrepancies_transfer on transfer_discrepancies(transfer_id);
create index transfer_discrepancies_branch on transfer_discrepancies(branch_id);

create table stock_counts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  warehouse_id uuid references warehouses(id),
  status doc_status not null default 'draft',
  frozen_at timestamptz,
  notes text,
  adjustment_doc_id uuid references stock_documents(id),
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index stock_counts_branch on stock_counts(branch_id, doc_date);

create table stock_count_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  count_id uuid not null references stock_counts(id) on delete cascade,
  product_id uuid not null references products(id),
  bin_id uuid not null references bins(id),
  system_qty numeric(18,3) not null,
  counted_qty numeric(18,3),
  variance numeric(18,3) generated always as (coalesce(counted_qty, system_qty) - system_qty) stored,
  counted_by uuid,
  counted_at timestamptz,
  unique (count_id, product_id, bin_id)
);
create index stock_count_lines_count on stock_count_lines(count_id);
create index stock_count_lines_product on stock_count_lines(product_id);
create index stock_count_lines_bin on stock_count_lines(bin_id);

create table serial_register (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  product_id uuid not null references products(id),
  serial_no text not null,
  status text not null default 'sold' check (status in ('in_stock', 'sold', 'returned')),
  invoice_id uuid,
  invoice_line_id uuid,
  customer_id uuid references customers(id),
  sold_on date,
  grn_id uuid,
  warranty_until date,
  duplicate_warning boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index serial_register_lookup on serial_register(org_id, serial_no);
create index serial_register_product on serial_register(product_id, serial_no);
create index serial_register_customer on serial_register(customer_id);

-- ---------------------------------------------------------------- availability helpers
create or replace function available_qty(p_product uuid, p_branch uuid) returns numeric
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(sum(sb.qty - sb.reserved_qty), 0)
  from stock_balances sb join bins b on b.id = sb.bin_id
  where sb.product_id = p_product and sb.branch_id = p_branch and b.is_sellable and b.is_active;
$$;

-- ---------------------------------------------------------------- stock document workflow
create or replace function validate_stock_document(p_id uuid) returns stock_documents
language plpgsql security definer set search_path = public, extensions as $$
declare d stock_documents%rowtype;
begin
  select * into d from stock_documents where id = p_id for update;
  if not found or d.org_id <> auth_org_id() then raise exception 'Document not found'; end if;
  perform require_branch(d.branch_id);
  perform require_permission('inventory.edit');
  if d.status <> 'draft' then raise exception 'Only drafts can be validated (current: %)', d.status; end if;
  if not exists (select 1 from stock_document_lines where doc_id = p_id) then raise exception 'Add at least one line'; end if;
  if d.doc_type = 'branch_transfer' then
    if exists (select 1 from stock_document_lines l join bins b on b.id = l.from_bin_id
               where l.doc_id = p_id and (l.from_bin_id is null or b.branch_id <> d.branch_id)) then
      raise exception 'Every transfer line needs a source bin in the sending branch';
    end if;
  end if;
  update stock_documents set status = 'validated', validated_at = now(), validated_by = auth.uid(),
         transfer_stage = case when doc_type = 'branch_transfer' then 'validated'::transfer_stage else transfer_stage end,
         doc_no = coalesce(doc_no, next_doc_number(org_id, branch_id,
           case doc_type when 'branch_transfer' then 'TRF' when 'bin_transfer' then 'BTR' else 'ADJ' end, doc_date))
   where id = p_id returning * into d;
  return d;
end $$;

create or replace function cancel_document_generic(p_table text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_status text; v_org uuid; v_branch uuid;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'A cancellation reason is required'; end if;
  if p_table not in ('stock_documents', 'sales_invoices', 'proformas', 'receipts', 'journals', 'purchase_orders',
                     'grns', 'vendor_bills', 'vendor_payments', 'credit_notes', 'expenses', 'job_orders', 'debit_notes',
                     'purchase_requisitions', 'stock_counts', 'landed_costs', 'driver_payouts', 'account_transfers') then
    raise exception 'Unsupported document type %', p_table;
  end if;
  execute format('select status::text, org_id, branch_id from %I where id = $1 for update', p_table)
    into v_status, v_org, v_branch using p_id;
  if v_org is distinct from auth_org_id() then raise exception 'Document not found'; end if;
  perform require_branch(v_branch);
  if v_status not in ('draft', 'validated') then
    raise exception 'Only draft or validated documents can be cancelled; reverse posted documents instead';
  end if;
  execute format('update %I set status = ''cancelled'', cancel_reason = $2 where id = $1', p_table) using p_id, p_reason;
  insert into audit_log(org_id, table_name, record_id, action, actor, new_values)
  values (v_org, p_table, p_id, 'CANCEL', auth.uid(), jsonb_build_object('reason', p_reason));
end $$;

-- Posts adjustments and bin-to-bin transfers. Branch transfers use dispatch_transfer/accept_transfer.
create or replace function post_stock_document(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  d stock_documents%rowtype; l record; v_val numeric; v_total numeric := 0; v_abs numeric := 0;
  v_cost numeric; v_lines jsonb := '[]'::jsonb; v_inv uuid; v_adj uuid; v_ob uuid; v_appr jsonb; v_journal uuid;
  v_counter_role text;
begin
  select * into d from stock_documents where id = p_id for update;
  if not found or d.org_id <> auth_org_id() then raise exception 'Document not found'; end if;
  perform require_branch(d.branch_id);
  if d.status not in ('draft', 'validated') then raise exception 'Document is already %', d.status; end if;
  if d.doc_type = 'branch_transfer' then raise exception 'Use Dispatch for inter-branch transfers'; end if;
  if d.doc_type = 'adjustment' then perform require_permission('inventory.adjust.post');
  elsif d.doc_type = 'bin_transfer' then perform require_permission('inventory.bin_transfer');
  else raise exception 'Documents of type % are posted by their source document', d.doc_type; end if;
  perform assert_period_open(d.org_id, d.doc_date);

  if d.doc_type = 'adjustment' then
    select coalesce(sum(l2.qty * coalesce(l2.unit_cost, p.avg_cost)), 0) into v_abs
      from stock_document_lines l2 join products p on p.id = l2.product_id where l2.doc_id = p_id;
    v_appr := approval_check(d.org_id, d.branch_id, 'ADJUSTMENT_VALUE', 'stock_document', d.id, v_abs, d.doc_no,
                             jsonb_build_object('reason', d.reason_code));
    if (v_appr ->> 'required')::boolean then
      return jsonb_build_object('status', 'approval_required') || v_appr;
    end if;
  end if;

  perform begin_posting();
  if d.doc_no is null then
    d.doc_no := next_doc_number(d.org_id, d.branch_id, case d.doc_type when 'bin_transfer' then 'BTR' else 'ADJ' end, d.doc_date);
  end if;

  v_inv := account_for(d.org_id, 'INVENTORY');
  for l in select sl.*, p.avg_cost, p.is_service, p.sku from stock_document_lines sl join products p on p.id = sl.product_id
           where sl.doc_id = p_id order by sl.line_no loop
    if l.is_service then raise exception 'Service item % cannot be stocked', l.sku; end if;
    if d.doc_type = 'adjustment' then
      if l.adj_sign = 1 then
        if l.to_bin_id is null then raise exception 'Line %: choose the bin to add stock to', l.line_no; end if;
        v_cost := coalesce(nullif(l.unit_cost, 0), l.avg_cost);
        perform apply_receipt_cost(l.product_id, l.qty, v_cost, 'stock_document', d.id);
        v_val := stock_move(d.org_id, d.branch_id, l.product_id, l.to_bin_id, l.qty, v_cost, 'positive_adj',
                            'stock_document', d.id, d.doc_no, l.id, d.doc_date, null, l.to_bin_id,
                            coalesce(l.reason_code, d.reason_code), l.serials);
      else
        if l.from_bin_id is null then raise exception 'Line %: choose the bin to remove stock from', l.line_no; end if;
        v_val := stock_move(d.org_id, d.branch_id, l.product_id, l.from_bin_id, -l.qty, l.avg_cost, 'negative_adj',
                            'stock_document', d.id, d.doc_no, l.id, d.doc_date, l.from_bin_id, null,
                            coalesce(l.reason_code, d.reason_code), l.serials);
      end if;
      v_total := v_total + v_val;
    else
      if l.from_bin_id is null or l.to_bin_id is null or l.from_bin_id = l.to_bin_id then
        raise exception 'Line %: choose two different bins', l.line_no;
      end if;
      if exists (select 1 from bins where id in (l.from_bin_id, l.to_bin_id) and branch_id <> d.branch_id) then
        raise exception 'Bin-to-bin transfers stay within one branch';
      end if;
      v_val := stock_move(d.org_id, d.branch_id, l.product_id, l.from_bin_id, -l.qty, l.avg_cost, 'transfer_out',
                          'stock_document', d.id, d.doc_no, l.id, d.doc_date, l.from_bin_id, l.to_bin_id, null, l.serials);
      perform stock_move(d.org_id, d.branch_id, l.product_id, l.to_bin_id, l.qty, l.avg_cost, 'transfer_in',
                         'stock_document', d.id, d.doc_no, l.id, d.doc_date, l.from_bin_id, l.to_bin_id, null, l.serials);
      v_total := v_total + abs(v_val);
    end if;
  end loop;

  if d.doc_type = 'adjustment' and v_total <> 0 then
    v_counter_role := case when d.reason_code = 'opening_stock' then 'OPENING_BALANCE' else 'INV_ADJ' end;
    v_adj := account_for(d.org_id, v_counter_role);
    v_lines := jsonb_build_array(
      jsonb_build_object('account_id', v_inv, 'debit', greatest(v_total, 0), 'credit', greatest(-v_total, 0)),
      jsonb_build_object('account_id', v_adj, 'debit', greatest(-v_total, 0), 'credit', greatest(v_total, 0)));
    v_journal := gl_post(d.org_id, d.branch_id, d.doc_date, 'stock_document', d.id, d.doc_no,
                         'Stock adjustment ' || d.doc_no || coalesce(' – ' || d.reason_code, ''), v_lines);
  end if;

  update stock_documents set status = 'posted', posted_at = now(), posted_by = auth.uid(), doc_no = d.doc_no,
         total_value = abs(v_total), validated_at = coalesce(validated_at, now()), validated_by = coalesce(validated_by, auth.uid())
   where id = p_id;
  return jsonb_build_object('status', 'posted', 'id', p_id, 'doc_no', d.doc_no, 'value', v_total, 'journal_id', v_journal);
end $$;

-- ---------------------------------------------------------------- inter-branch transfers
create or replace function dispatch_transfer(p_id uuid, p_create_job boolean default false, p_driver uuid default null, p_vehicle uuid default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  d stock_documents%rowtype; l record; v_transit uuid; v_items numeric := 0; v_lines integer := 0;
  v_src text; v_dest text; v_link text; v_job uuid; r record; v_total numeric := 0;
begin
  select * into d from stock_documents where id = p_id for update;
  if not found or d.org_id <> auth_org_id() then raise exception 'Transfer not found'; end if;
  if d.doc_type <> 'branch_transfer' then raise exception 'Not an inter-branch transfer'; end if;
  perform require_branch(d.branch_id);
  perform require_permission('inventory.transfer.dispatch');
  if d.status <> 'validated' then raise exception 'Validate the transfer before dispatching (current: %)', d.status; end if;
  perform assert_period_open(d.org_id, d.doc_date);
  perform begin_posting();

  select in_transit_bin_id, name into v_transit, v_src from branches where id = d.branch_id;
  select name into v_dest from branches where id = d.dest_branch_id;
  if v_transit is null then raise exception 'Branch % has no In-Transit bin configured', v_src; end if;

  for l in select sl.*, p.avg_cost from stock_document_lines sl join products p on p.id = sl.product_id where sl.doc_id = p_id loop
    perform stock_move(d.org_id, d.branch_id, l.product_id, l.from_bin_id, -l.qty, l.avg_cost, 'transfer_out',
                       'stock_document', d.id, d.doc_no, l.id, d.doc_date, l.from_bin_id, v_transit, 'Dispatched to ' || v_dest, l.serials);
    v_total := v_total + stock_move(d.org_id, d.branch_id, l.product_id, v_transit, l.qty, l.avg_cost, 'in_transit',
                       'stock_document', d.id, d.doc_no, l.id, d.doc_date, l.from_bin_id, v_transit, 'In transit to ' || v_dest, l.serials);
    v_items := v_items + l.qty; v_lines := v_lines + 1;
  end loop;

  update stock_documents set status = 'posted', transfer_stage = 'dispatched', dispatched_at = now(), dispatched_by = auth.uid(),
         posted_at = now(), posted_by = auth.uid(), total_value = v_total,
         waybill_no = coalesce(waybill_no, next_doc_number(org_id, branch_id, 'WB', doc_date))
   where id = p_id returning * into d;

  if p_create_job then
    v_job := create_job_for_transfer(p_id, p_driver, p_vehicle);
    update stock_documents set job_order_id = v_job where id = p_id;
  end if;

  v_link := setting_text(d.org_id, 'app_base_url', '') || '/app/inventory/transfers/' || d.id;
  perform notify_permission(d.org_id, d.dest_branch_id, 'inventory.transfer.accept', 'transfer.dispatched',
    'Transfer ' || d.doc_no || ' on its way from ' || v_src, trim(to_char(v_items, 'FM999,999,990.###'), '.') || ' items', '/app/inventory/transfers/' || d.id);
  for r in select distinct p.phone from user_branches ub join profiles p on p.id = ub.user_id
           where ub.branch_id = d.dest_branch_id and ub.is_manager and p.is_active and p.phone is not null loop
    perform enqueue_sms(d.org_id, d.dest_branch_id, 'transfer_dispatched', r.phone,
      jsonb_build_object('doc_no', d.doc_no, 'items', trim(to_char(v_items, 'FM999,999,990.###'), '.'), 'from_branch', v_src, 'link', v_link),
      'stock_document', d.id, null);
  end loop;
  return jsonb_build_object('status', 'dispatched', 'doc_no', d.doc_no, 'waybill_no', d.waybill_no, 'job_order_id', v_job);
end $$;

-- p_lines: [{"line_id":..,"received_qty":..,"damaged_qty":..,"short_qty":..,"dest_bin_id":..,"reason":".."}]
create or replace function accept_transfer(p_id uuid, p_lines jsonb, p_notes text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  d stock_documents%rowtype; j jsonb; l record; v_transit uuid; v_rec numeric; v_dmg numeric; v_short numeric;
  v_dest_bin uuid; v_damaged_bin uuid; v_cost numeric; v_val numeric; v_inv uuid; v_adjacc uuid;
  v_value_moved numeric := 0; v_short_value numeric := 0; v_adj_doc uuid; v_adj_no text; v_open numeric;
  v_all_done boolean; v_src_name text; v_dest_name text; r record; v_reason text; v_journal_lines jsonb := '[]'::jsonb;
begin
  select * into d from stock_documents where id = p_id for update;
  if not found or d.org_id <> auth_org_id() then raise exception 'Transfer not found'; end if;
  if d.doc_type <> 'branch_transfer' then raise exception 'Not an inter-branch transfer'; end if;
  perform require_permission('inventory.transfer.accept');
  perform require_branch(d.dest_branch_id);
  if d.transfer_stage not in ('dispatched', 'partially_received') then
    raise exception 'Transfer is % and cannot be accepted', d.transfer_stage;
  end if;
  perform assert_period_open(d.org_id, local_today(d.org_id));
  perform begin_posting();

  select in_transit_bin_id, name into v_transit, v_src_name from branches where id = d.branch_id;
  select name into v_dest_name from branches where id = d.dest_branch_id;
  select id into v_damaged_bin from bins where branch_id = d.dest_branch_id and bin_type = 'damaged' and is_active order by code limit 1;
  v_inv := account_for(d.org_id, 'INVENTORY');
  v_adjacc := account_for(d.org_id, 'INV_ADJ');

  for j in select * from jsonb_array_elements(p_lines) loop
    select sl.*, p.avg_cost, p.sku into l from stock_document_lines sl join products p on p.id = sl.product_id
     where sl.id = (j ->> 'line_id')::uuid and sl.doc_id = p_id for update of sl;
    if not found then raise exception 'Line % is not on this transfer', j ->> 'line_id'; end if;
    v_rec := coalesce((j ->> 'received_qty')::numeric, 0);
    v_dmg := coalesce((j ->> 'damaged_qty')::numeric, 0);
    v_short := coalesce((j ->> 'short_qty')::numeric, 0);
    v_reason := nullif(trim(j ->> 'reason'), '');
    if v_rec < 0 or v_dmg < 0 or v_short < 0 then raise exception 'Quantities cannot be negative'; end if;
    v_open := l.qty - l.received_qty - l.damaged_qty - l.short_qty;
    if v_rec + v_dmg + v_short > v_open then
      raise exception 'Line % (%): only % remain to be accepted', l.line_no, l.sku, v_open;
    end if;
    if (v_dmg > 0 or v_short > 0) and v_reason is null then
      raise exception 'Line % (%): give a reason for the shortage or damage', l.line_no, l.sku;
    end if;
    -- transfers move at the cost recorded on dispatch
    select unit_cost into v_cost from stock_ledger where doc_id = d.id and doc_line_id = l.id and move = 'in_transit' limit 1;
    v_cost := coalesce(v_cost, l.avg_cost);

    if v_rec > 0 then
      v_dest_bin := coalesce((j ->> 'dest_bin_id')::uuid, l.to_bin_id, (select default_sales_bin_id from branches where id = d.dest_branch_id));
      if (select branch_id from bins where id = v_dest_bin) <> d.dest_branch_id then raise exception 'Destination bin must be in the receiving branch'; end if;
      perform stock_move(d.org_id, d.branch_id, l.product_id, v_transit, -v_rec, v_cost, 'in_transit',
                         'stock_document', d.id, d.doc_no, l.id, local_today(d.org_id), v_transit, v_dest_bin, 'Accepted by ' || v_dest_name, l.serials);
      v_val := stock_move(d.org_id, d.dest_branch_id, l.product_id, v_dest_bin, v_rec, v_cost, 'transfer_in',
                         'stock_document', d.id, d.doc_no, l.id, local_today(d.org_id), v_transit, v_dest_bin, 'Received from ' || v_src_name, l.serials);
      v_value_moved := v_value_moved + v_val;
      update stock_document_lines set received_qty = received_qty + v_rec, to_bin_id = v_dest_bin where id = l.id;
    end if;

    if v_dmg > 0 then
      if v_damaged_bin is null then raise exception 'Receiving branch has no Damaged bin'; end if;
      perform stock_move(d.org_id, d.branch_id, l.product_id, v_transit, -v_dmg, v_cost, 'in_transit',
                         'stock_document', d.id, d.doc_no, l.id, local_today(d.org_id), v_transit, v_damaged_bin, 'Damaged in transit', '{}');
      v_val := stock_move(d.org_id, d.dest_branch_id, l.product_id, v_damaged_bin, v_dmg, v_cost, 'transfer_in',
                         'stock_document', d.id, d.doc_no, l.id, local_today(d.org_id), v_transit, v_damaged_bin, 'Damaged: ' || v_reason, '{}');
      v_value_moved := v_value_moved + v_val;
      update stock_document_lines set damaged_qty = damaged_qty + v_dmg where id = l.id;
      insert into transfer_discrepancies(org_id, branch_id, transfer_id, transfer_line_id, product_id, kind, qty, value, reason, created_by)
      values (d.org_id, d.dest_branch_id, d.id, l.id, l.product_id, 'damage', v_dmg, round(v_dmg * v_cost, 2), v_reason, auth.uid());
    end if;

    if v_short > 0 then
      if v_adj_doc is null then
        v_adj_no := next_doc_number(d.org_id, d.branch_id, 'ADJ', local_today(d.org_id));
        insert into stock_documents(org_id, branch_id, doc_type, doc_no, doc_date, status, reason_code, notes, source_type, source_id,
                                    validated_at, validated_by, posted_at, posted_by)
        values (d.org_id, d.branch_id, 'adjustment', v_adj_no, local_today(d.org_id), 'draft', 'transfer_shortage',
                'Shortage on transfer ' || d.doc_no, 'transfer', d.id, now(), auth.uid(), now(), auth.uid())
        returning id into v_adj_doc;
      end if;
      insert into stock_document_lines(org_id, doc_id, line_no, product_id, from_bin_id, adj_sign, qty, unit_cost, reason_code, notes)
      values (d.org_id, v_adj_doc, l.line_no, l.product_id, v_transit, -1, v_short, v_cost, 'transfer_shortage', v_reason);
      v_val := stock_move(d.org_id, d.branch_id, l.product_id, v_transit, -v_short, v_cost, 'negative_adj',
                          'stock_document', v_adj_doc, v_adj_no, null, local_today(d.org_id), v_transit, null, 'Shortage: ' || v_reason, '{}');
      v_short_value := v_short_value + (-v_val);
      update stock_document_lines set short_qty = short_qty + v_short where id = l.id;
      insert into transfer_discrepancies(org_id, branch_id, transfer_id, transfer_line_id, product_id, kind, qty, value, reason, adjustment_doc_id, created_by)
      values (d.org_id, d.dest_branch_id, d.id, l.id, l.product_id, 'shortage', v_short, -v_val, v_reason, v_adj_doc, auth.uid());
    end if;
  end loop;

  -- GL: inventory value moves from the sending branch to the receiving branch; shortages are written off at the sender.
  if v_value_moved <> 0 then
    v_journal_lines := v_journal_lines
      || jsonb_build_object('account_id', v_inv, 'debit', v_value_moved, 'branch_id', d.dest_branch_id, 'memo', 'Transfer in ' || d.doc_no)
      || jsonb_build_object('account_id', v_inv, 'credit', v_value_moved, 'branch_id', d.branch_id, 'memo', 'Transfer out ' || d.doc_no);
  end if;
  if v_short_value <> 0 then
    v_journal_lines := v_journal_lines
      || jsonb_build_object('account_id', v_adjacc, 'debit', v_short_value, 'branch_id', d.branch_id, 'memo', 'Transfer shortage ' || d.doc_no)
      || jsonb_build_object('account_id', v_inv, 'credit', v_short_value, 'branch_id', d.branch_id, 'memo', 'Transfer shortage ' || d.doc_no);
  end if;
  if jsonb_array_length(v_journal_lines) > 0 then
    perform gl_post(d.org_id, d.branch_id, local_today(d.org_id), 'stock_document', d.id, d.doc_no, 'Transfer acceptance ' || d.doc_no, v_journal_lines);
  end if;
  if v_adj_doc is not null then
    update stock_documents set status = 'posted', total_value = v_short_value where id = v_adj_doc;
  end if;

  select bool_and(qty = received_qty + damaged_qty + short_qty) into v_all_done from stock_document_lines where doc_id = p_id;
  update stock_documents set transfer_stage = case when v_all_done then 'received'::transfer_stage else 'partially_received'::transfer_stage end,
         received_at = now(), received_by = auth.uid()
   where id = p_id returning * into d;
  insert into transfer_receipts(org_id, branch_id, transfer_id, received_by, is_final, notes, lines, created_by)
  values (d.org_id, d.dest_branch_id, d.id, auth.uid(), v_all_done, p_notes, p_lines, auth.uid());

  perform notify_permission(d.org_id, d.branch_id, 'inventory.transfer.dispatch', 'transfer.accepted',
    'Transfer ' || d.doc_no || case when v_all_done then ' received' else ' partly received' end || ' at ' || v_dest_name, p_notes,
    '/app/inventory/transfers/' || d.id);
  for r in select distinct p.phone from user_branches ub join profiles p on p.id = ub.user_id
           where ub.branch_id = d.branch_id and ub.is_manager and p.is_active and p.phone is not null loop
    perform enqueue_sms(d.org_id, d.branch_id, 'transfer_accepted', r.phone,
      jsonb_build_object('doc_no', d.doc_no, 'to_branch', v_dest_name, 'status', case when v_all_done then 'fully received' else 'partly received' end),
      'stock_document', d.id, null);
  end loop;
  return jsonb_build_object('status', d.transfer_stage, 'value_received', v_value_moved, 'shortage_value', v_short_value, 'adjustment_doc_id', v_adj_doc);
end $$;

-- ---------------------------------------------------------------- stock counts
create or replace function start_stock_count(p_branch uuid, p_warehouse uuid default null, p_notes text default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_org uuid := auth_org_id();
begin
  perform require_permission('inventory.count');
  perform require_branch(p_branch);
  insert into stock_counts(org_id, branch_id, warehouse_id, status, frozen_at, notes, doc_no, created_by)
  values (v_org, p_branch, p_warehouse, 'draft', now(), p_notes, next_doc_number(v_org, p_branch, 'CNT'), auth.uid())
  returning id into v_id;
  insert into stock_count_lines(org_id, count_id, product_id, bin_id, system_qty)
  select v_org, v_id, sb.product_id, sb.bin_id, sb.qty
    from stock_balances sb join bins b on b.id = sb.bin_id
   where sb.branch_id = p_branch and b.bin_type <> 'in_transit' and b.is_active
     and (p_warehouse is null or b.warehouse_id = p_warehouse)
     and (sb.qty <> 0 or sb.last_moved_at > now() - interval '180 days');
  return v_id;
end $$;

create or replace function record_count(p_count uuid, p_product uuid, p_bin uuid, p_qty numeric) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare c stock_counts%rowtype;
begin
  select * into c from stock_counts where id = p_count for update;
  if not found or c.org_id <> auth_org_id() then raise exception 'Count not found'; end if;
  perform require_permission('inventory.count');
  perform require_branch(c.branch_id);
  if c.status <> 'draft' then raise exception 'Count is %', c.status; end if;
  if p_qty < 0 then raise exception 'Counted quantity cannot be negative'; end if;
  insert into stock_count_lines(org_id, count_id, product_id, bin_id, system_qty, counted_qty, counted_by, counted_at)
  values (c.org_id, p_count, p_product, p_bin, 0, p_qty, auth.uid(), now())
  on conflict (count_id, product_id, bin_id) do update set counted_qty = excluded.counted_qty, counted_by = auth.uid(), counted_at = now();
end $$;

create or replace function post_stock_count(p_count uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c stock_counts%rowtype; v_doc uuid; v_res jsonb; n integer := 0; l record;
begin
  select * into c from stock_counts where id = p_count for update;
  if not found or c.org_id <> auth_org_id() then raise exception 'Count not found'; end if;
  perform require_permission('inventory.adjust.post');
  perform require_branch(c.branch_id);
  if c.status = 'posted' then raise exception 'Count already posted'; end if;

  if c.adjustment_doc_id is null then
    insert into stock_documents(org_id, branch_id, doc_type, doc_date, status, reason_code, notes, source_type, source_id, created_by)
    values (c.org_id, c.branch_id, 'adjustment', local_today(c.org_id), 'draft', 'count_variance', 'Count ' || c.doc_no, 'stock_count', c.id, auth.uid())
    returning id into v_doc;
    for l in select * from stock_count_lines where count_id = p_count and counted_qty is not null and variance <> 0 loop
      n := n + 1;
      insert into stock_document_lines(org_id, doc_id, line_no, product_id, from_bin_id, to_bin_id, adj_sign, qty, reason_code)
      values (c.org_id, v_doc, n, l.product_id, case when l.variance < 0 then l.bin_id end, case when l.variance > 0 then l.bin_id end,
              case when l.variance < 0 then -1 else 1 end, abs(l.variance), 'count_variance');
    end loop;
    update stock_counts set adjustment_doc_id = v_doc where id = p_count;
  else
    v_doc := c.adjustment_doc_id;
    select count(*) into n from stock_document_lines where doc_id = v_doc;
  end if;

  if n = 0 then
    delete from stock_documents where id = v_doc;
    update stock_counts set status = 'posted', posted_at = now(), posted_by = auth.uid(), adjustment_doc_id = null where id = p_count;
    return jsonb_build_object('status', 'posted', 'variances', 0);
  end if;
  v_res := post_stock_document(v_doc);
  if v_res ->> 'status' = 'posted' then
    update stock_counts set status = 'posted', posted_at = now(), posted_by = auth.uid() where id = p_count;
  end if;
  return v_res || jsonb_build_object('variances', n);
end $$;
