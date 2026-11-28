-- 0009_payments.sql
-- Receipts and allocation, advances, refunds, cheque lifecycle, Hubtel transactions (idempotent callbacks).
set search_path to public, extensions;

create table receipts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  customer_id uuid not null references customers(id),
  receipt_type text not null default 'payment' check (receipt_type in ('payment', 'advance', 'reversal')),
  method payment_method not null,
  reference text,
  amount numeric(18,2) not null check (amount > 0),
  deposit_account_id uuid references bank_accounts(id),
  gl_account_id uuid references accounts(id),
  till_session_id uuid references till_sessions(id),
  cheque_id uuid,
  hubtel_transaction_id uuid,
  online_order_id uuid references online_orders(id),
  planned_allocations jsonb not null default '[]'::jsonb,
  notes text,
  status doc_status not null default 'draft',
  journal_id uuid references journals(id),
  reversal_of_id uuid references receipts(id),
  reversed_by_id uuid references receipts(id),
  reversal_reason text,
  sms_sent_at timestamptz,
  posted_at timestamptz,
  posted_by uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index receipts_branch_date on receipts(branch_id, doc_date);
create index receipts_customer on receipts(customer_id);
create index receipts_status on receipts(status);
create index receipts_till on receipts(till_session_id);
create index receipts_order on receipts(online_order_id);
create unique index receipts_doc_no on receipts(org_id, doc_no) where doc_no is not null;
create trigger receipts_immutable before update or delete on receipts
  for each row execute function trg_block_posted_header('reversed_by_id', 'reversal_reason', 'sms_sent_at');

create table receipt_allocations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  receipt_id uuid references receipts(id),          -- payment receipt, or the advance receipt being applied
  credit_note_id uuid references credit_notes(id),
  is_advance_application boolean not null default false,
  invoice_id uuid not null references sales_invoices(id),
  amount numeric(18,2) not null check (amount > 0),
  allocated_on date not null default current_date,
  journal_id uuid references journals(id),
  is_reversed boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  check ((receipt_id is not null) <> (credit_note_id is not null))
);
create index receipt_allocations_receipt on receipt_allocations(receipt_id);
create index receipt_allocations_invoice on receipt_allocations(invoice_id);
create index receipt_allocations_cn on receipt_allocations(credit_note_id);
create trigger receipt_allocations_no_delete before delete on receipt_allocations for each row execute function trg_block_all_changes();

create table customer_refunds (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  customer_id uuid not null references customers(id),
  credit_note_id uuid references credit_notes(id),
  advance_receipt_id uuid references receipts(id),
  method payment_method not null,
  amount numeric(18,2) not null check (amount > 0),
  refunded_on date not null,
  gl_account_id uuid references accounts(id),
  journal_id uuid references journals(id),
  reason text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index customer_refunds_customer on customer_refunds(customer_id);

create table cheques (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  customer_id uuid not null references customers(id),
  cheque_no text not null,
  drawer_name text not null,
  drawer_bank text not null,
  drawer_bank_branch text,
  cheque_date date not null,
  amount numeric(18,2) not null check (amount > 0),
  receiving_account_id uuid not null references bank_accounts(id),
  scan_path text,
  status cheque_status not null default 'received',
  received_on date not null default current_date,
  deposited_on date,
  clearing_due_on date not null,
  cleared_on date,
  bank_ref text,
  bounced_on date,
  bounce_reason text,
  bank_charges numeric(18,2) not null default 0,
  rebill_invoice_id uuid references sales_invoices(id),
  receipt_id uuid references receipts(id),
  planned_allocations jsonb not null default '[]'::jsonb,
  replaced_by_id uuid references cheques(id),
  last_alerted_on date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index cheques_branch_due on cheques(branch_id, clearing_due_on);
create index cheques_customer on cheques(customer_id);
create index cheques_status on cheques(status);
create index cheques_no on cheques(cheque_no);
create unique index cheques_unique_live on cheques(org_id, drawer_bank, cheque_no) where status not in ('cancelled', 'replaced', 'bounced');
alter table receipts add constraint receipts_cheque_fk foreign key (cheque_id) references cheques(id);

create table cheque_events (
  id bigserial primary key,
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  cheque_id uuid not null references cheques(id) on delete cascade,
  event text not null,
  at timestamptz not null default now(),
  actor uuid,
  notes text,
  data jsonb not null default '{}'::jsonb
);
create index cheque_events_cheque on cheque_events(cheque_id);

create table hubtel_transactions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  client_reference text not null unique,
  kind text not null check (kind in ('checkout', 'receive_money', 'send_money')),
  invoice_id uuid references sales_invoices(id),
  online_order_id uuid references online_orders(id),
  payout_id uuid,
  customer_id uuid references customers(id),
  phone text,
  network text,
  amount numeric(18,2) not null check (amount > 0),
  fees numeric(18,2) not null default 0,
  status text not null default 'pending' check (status in ('pending', 'success', 'failed', 'expired')),
  hubtel_transaction_id text,
  checkout_url text,
  request jsonb,
  response jsonb,
  callback jsonb,
  callbacks_count integer not null default 0,
  status_checks integer not null default 0,
  last_checked_at timestamptz,
  receipt_id uuid references receipts(id),
  initiated_by uuid,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hubtel_transactions_pending on hubtel_transactions(status, created_at) where status = 'pending';
create index hubtel_transactions_invoice on hubtel_transactions(invoice_id);
create index hubtel_transactions_branch on hubtel_transactions(branch_id, created_at);
alter table receipts add constraint receipts_hubtel_fk foreign key (hubtel_transaction_id) references hubtel_transactions(id);

-- ---------------------------------------------------------------- balance views (security_invoker so RLS applies)
create or replace view v_invoice_balances with (security_invoker = true) as
select i.id as invoice_id, i.org_id, i.branch_id, i.customer_id, i.doc_no, i.doc_date, i.due_date, i.grand_total,
       coalesce(a.paid, 0) as paid, coalesce(a.credited, 0) as credited,
       i.grand_total - coalesce(a.paid, 0) - coalesce(a.credited, 0) as balance_due,
       greatest(local_today(i.org_id) - i.due_date, 0) as days_overdue,
       i.voided_at
from sales_invoices i
left join lateral (
  select sum(ra.amount) filter (where ra.receipt_id is not null) as paid,
         sum(ra.amount) filter (where ra.credit_note_id is not null) as credited
  from receipt_allocations ra where ra.invoice_id = i.id and not ra.is_reversed
) a on true
where i.status = 'posted';

create or replace view v_customer_advances with (security_invoker = true) as
select r.id as receipt_id, r.org_id, r.branch_id, r.customer_id, r.doc_no, r.doc_date, r.online_order_id, r.amount,
       coalesce((select sum(amount) from receipt_allocations ra where ra.receipt_id = r.id and ra.is_advance_application and not ra.is_reversed), 0) as applied,
       coalesce((select sum(amount) from customer_refunds cr where cr.advance_receipt_id = r.id), 0) as refunded,
       r.amount
         - coalesce((select sum(amount) from receipt_allocations ra where ra.receipt_id = r.id and ra.is_advance_application and not ra.is_reversed), 0)
         - coalesce((select sum(amount) from customer_refunds cr where cr.advance_receipt_id = r.id), 0) as balance
from receipts r
where r.receipt_type = 'advance' and r.status = 'posted' and r.reversed_by_id is null;

-- AR sub-ledger balance (company-wide), straight from the GL control accounts.
create or replace function customer_ar_balance(p_customer uuid, p_branch uuid default null) returns numeric
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(sum(jl.debit - jl.credit), 0)
  from journal_lines jl join accounts a on a.id = jl.account_id and a.control_type = 'AR'
  join journals j on j.id = jl.journal_id and j.status = 'posted'
  where jl.customer_id = p_customer and (p_branch is null or jl.branch_id = p_branch);
$$;

-- ---------------------------------------------------------------- helpers
create or replace function deposit_account_for(p_org uuid, p_branch uuid, p_method payment_method) returns uuid
language plpgsql stable security definer set search_path = public, extensions as $$
declare v uuid;
begin
  select gl_account_id into v from bank_accounts
   where org_id = p_org and is_active and p_method::text = any(is_default_for) and (branch_id = p_branch or branch_id is null)
   order by (branch_id is null) limit 1;
  if v is not null then return v; end if;
  return account_for(p_org, case p_method
    when 'cash' then 'CASH' when 'momo' then 'MOMO_CLEARING' when 'card' then 'CARD_CLEARING'
    when 'bank_transfer' then 'BANK' when 'cheque' then 'BANK' else 'CASH' end);
end $$;

-- Impersonate a user for system-initiated postings (callbacks, cron). Transaction-local. Not exposed to API roles.
create or replace function impersonate(p_user uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- Internal: insert and post a receipt with allocations. p_allocs: [{"invoice_id":..,"amount":..}] or null = oldest first.
create or replace function create_and_post_receipt(
  p_org uuid, p_branch uuid, p_customer uuid, p_method payment_method, p_amount numeric, p_reference text,
  p_bank_account uuid, p_date date, p_till uuid, p_allocs jsonb, p_is_advance boolean, p_notes text,
  p_send_sms boolean default true, p_cheque uuid default null, p_hubtel uuid default null, p_order uuid default null
) returns receipts
language plpgsql security definer set search_path = public, extensions as $$
declare r receipts%rowtype; v_acc uuid; v_ar uuid; v_journal uuid; v_lines jsonb; v_left numeric; a jsonb; b record;
        v_amt numeric; c customers%rowtype; v_bal numeric;
begin
  perform assert_period_open(p_org, p_date);
  perform begin_posting();
  select * into c from customers where id = p_customer;
  v_acc := coalesce((select gl_account_id from bank_accounts where id = p_bank_account), deposit_account_for(p_org, p_branch, p_method));
  insert into receipts(org_id, branch_id, doc_no, doc_date, customer_id, receipt_type, method, reference, amount, deposit_account_id,
                       gl_account_id, till_session_id, cheque_id, hubtel_transaction_id, online_order_id, notes, status, posted_at, posted_by, created_by,
                       planned_allocations)
  values (p_org, p_branch, next_doc_number(p_org, p_branch, 'RCT', p_date), p_date, p_customer,
          case when p_is_advance then 'advance' else 'payment' end, p_method, p_reference, round(p_amount, 2), p_bank_account,
          v_acc, p_till, p_cheque, p_hubtel, p_order, p_notes, 'draft', null, null, auth.uid(), coalesce(p_allocs, '[]'::jsonb))
  returning * into r;

  v_lines := jsonb_build_array(
    jsonb_build_object('account_id', v_acc, 'debit', r.amount, 'memo', 'Receipt ' || r.doc_no),
    jsonb_build_object('account_id', account_for(p_org, case when p_is_advance then 'CUSTOMER_ADVANCES' else 'AR' end),
                       'credit', r.amount, 'customer_id', p_customer, 'memo', 'Receipt ' || r.doc_no || ' – ' || c.display_name));
  v_journal := gl_post(p_org, p_branch, p_date, 'receipt', r.id, r.doc_no, 'Receipt ' || r.doc_no, v_lines);
  update receipts set status = 'posted', journal_id = v_journal, posted_at = now(), posted_by = auth.uid() where id = r.id returning * into r;

  if not p_is_advance then
    v_left := r.amount;
    if p_allocs is not null and jsonb_array_length(p_allocs) > 0 then
      for a in select * from jsonb_array_elements(p_allocs) loop
        exit when v_left <= 0;
        perform 1 from sales_invoices where id = (a ->> 'invoice_id')::uuid for update;
        select balance_due into v_bal from v_invoice_balances where invoice_id = (a ->> 'invoice_id')::uuid and customer_id = p_customer;
        if v_bal is null then raise exception 'Invoice % is not an open invoice of this customer', a ->> 'invoice_id'; end if;
        v_amt := least(round((a ->> 'amount')::numeric, 2), v_bal, v_left);
        if v_amt > 0 then
          insert into receipt_allocations(org_id, branch_id, receipt_id, invoice_id, amount, allocated_on, created_by)
          values (p_org, p_branch, r.id, (a ->> 'invoice_id')::uuid, v_amt, p_date, auth.uid());
          v_left := v_left - v_amt;
        end if;
      end loop;
    elsif p_allocs is null then
      for b in select invoice_id, balance_due from v_invoice_balances where customer_id = p_customer and balance_due > 0
               order by due_date, doc_date, doc_no loop
        exit when v_left <= 0;
        v_amt := least(b.balance_due, v_left);
        insert into receipt_allocations(org_id, branch_id, receipt_id, invoice_id, amount, allocated_on, created_by)
        values (p_org, p_branch, r.id, b.invoice_id, v_amt, p_date, auth.uid());
        v_left := v_left - v_amt;
      end loop;
    end if;
  end if;

  if p_send_sms and not c.is_walk_in then
    perform enqueue_sms(p_org, p_branch, case when p_is_advance then 'advance_received' else 'payment_received' end, c.phone,
      jsonb_build_object('customer', c.display_name, 'doc_no', r.doc_no, 'amount', to_char(r.amount, 'FM999,999,990.00'),
                         'balance', to_char(customer_ar_balance(p_customer), 'FM999,999,990.00')),
      'receipt', r.id, c.id);
  end if;
  return r;
end $$;

-- Draft receipt from the UI. p: {"id"?, "branch_id","customer_id","doc_date","method","reference","amount","bank_account_id",
--   "is_advance","notes","allocations":[{"invoice_id","amount"}] | null (auto oldest first)}
create or replace function save_receipt(p jsonb) returns receipts
language plpgsql security definer set search_path = public, extensions as $$
declare r receipts%rowtype; v_org uuid := auth_org_id(); v_branch uuid := (p ->> 'branch_id')::uuid;
begin
  perform require_permission('payments.edit');
  if (p ->> 'method') = 'cheque' then raise exception 'Record cheques in the cheque register; they post when cleared'; end if;
  if nullif(p ->> 'id', '') is not null then
    select * into r from receipts where id = (p ->> 'id')::uuid for update;
    if not found or r.org_id <> v_org then raise exception 'Receipt not found'; end if;
    if r.status <> 'draft' then raise exception 'Only draft receipts can be edited'; end if;
    v_branch := r.branch_id;
  end if;
  perform require_branch(v_branch);
  if not exists (select 1 from customers where id = (p ->> 'customer_id')::uuid and org_id = v_org) then raise exception 'Customer not found'; end if;
  if r.id is null then
    insert into receipts(org_id, branch_id, customer_id, method, amount, created_by)
    values (v_org, v_branch, (p ->> 'customer_id')::uuid, (p ->> 'method')::payment_method, round((p ->> 'amount')::numeric, 2), auth.uid())
    returning * into r;
  end if;
  update receipts set customer_id = (p ->> 'customer_id')::uuid, method = (p ->> 'method')::payment_method,
    amount = round((p ->> 'amount')::numeric, 2), reference = p ->> 'reference',
    deposit_account_id = nullif(p ->> 'bank_account_id', '')::uuid,
    doc_date = coalesce((p ->> 'doc_date')::date, local_today(v_org)),
    receipt_type = case when coalesce((p ->> 'is_advance')::boolean, false) then 'advance' else 'payment' end,
    planned_allocations = case when p -> 'allocations' is null or jsonb_typeof(p -> 'allocations') = 'null' then 'null'::jsonb else p -> 'allocations' end,
    notes = p ->> 'notes'
  where id = r.id returning * into r;
  return r;
end $$;

create or replace function post_receipt(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r receipts%rowtype; v_new receipts%rowtype; v_allocs jsonb;
begin
  select * into r from receipts where id = p_id for update;
  if not found or r.org_id <> auth_org_id() then raise exception 'Receipt not found'; end if;
  perform require_permission('payments.post');
  perform require_branch(r.branch_id);
  if r.status not in ('draft', 'validated') then raise exception 'Receipt is already %', r.status; end if;
  if r.method = 'cheque' then raise exception 'Cheques post when cleared'; end if;
  v_allocs := case when jsonb_typeof(r.planned_allocations) = 'null' then null else r.planned_allocations end;
  -- the draft row is replaced by the posted one (numbering at posting keeps the sequence gapless)
  delete from receipts where id = p_id;
  v_new := create_and_post_receipt(r.org_id, r.branch_id, r.customer_id, r.method, r.amount, r.reference, r.deposit_account_id,
                                   r.doc_date, r.till_session_id, v_allocs, r.receipt_type = 'advance', r.notes);
  return jsonb_build_object('status', 'posted', 'id', v_new.id, 'doc_no', v_new.doc_no,
    'allocated', (select coalesce(sum(amount), 0) from receipt_allocations where receipt_id = v_new.id),
    'unallocated', v_new.amount - (select coalesce(sum(amount), 0) from receipt_allocations where receipt_id = v_new.id));
end $$;

-- Allocate the unallocated remainder of a posted payment receipt. p_allocs null = oldest first.
create or replace function allocate_receipt(p_id uuid, p_allocs jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r receipts%rowtype; v_left numeric; a jsonb; b record; v_amt numeric; v_bal numeric; n integer := 0;
begin
  select * into r from receipts where id = p_id for update;
  if not found or r.org_id <> auth_org_id() then raise exception 'Receipt not found'; end if;
  perform require_permission('payments.post');
  perform require_branch(r.branch_id);
  if r.status <> 'posted' or r.receipt_type <> 'payment' or r.reversed_by_id is not null then raise exception 'Only posted payment receipts can be allocated'; end if;
  v_left := r.amount - coalesce((select sum(amount) from receipt_allocations where receipt_id = p_id and not is_reversed), 0);
  if v_left <= 0 then raise exception 'Receipt % is fully allocated', r.doc_no; end if;
  if p_allocs is not null then
    for a in select * from jsonb_array_elements(p_allocs) loop
      exit when v_left <= 0;
      select balance_due into v_bal from v_invoice_balances where invoice_id = (a ->> 'invoice_id')::uuid and customer_id = r.customer_id;
      if v_bal is null then raise exception 'Invoice is not open for this customer'; end if;
      v_amt := least(round((a ->> 'amount')::numeric, 2), v_bal, v_left);
      if v_amt > 0 then
        insert into receipt_allocations(org_id, branch_id, receipt_id, invoice_id, amount, allocated_on, created_by)
        values (r.org_id, r.branch_id, r.id, (a ->> 'invoice_id')::uuid, v_amt, local_today(r.org_id), auth.uid());
        v_left := v_left - v_amt; n := n + 1;
      end if;
    end loop;
  else
    for b in select invoice_id, balance_due from v_invoice_balances where customer_id = r.customer_id and balance_due > 0 order by due_date, doc_date loop
      exit when v_left <= 0;
      v_amt := least(b.balance_due, v_left);
      insert into receipt_allocations(org_id, branch_id, receipt_id, invoice_id, amount, allocated_on, created_by)
      values (r.org_id, r.branch_id, r.id, b.invoice_id, v_amt, local_today(r.org_id), auth.uid());
      v_left := v_left - v_amt; n := n + 1;
    end loop;
  end if;
  return jsonb_build_object('allocations', n, 'unallocated', v_left);
end $$;

-- Advance application: Dr Customer Advances / Cr AR, plus allocation rows.
create or replace function apply_advance_internal(p_customer uuid, p_invoice uuid, p_amount numeric, p_order uuid default null) returns numeric
language plpgsql security definer set search_path = public, extensions as $$
declare inv record; v_left numeric := round(p_amount, 2); a record; v_amt numeric; v_journal uuid; v_total numeric := 0; v_org uuid; v_branch uuid; v_date date;
begin
  select * into inv from v_invoice_balances where invoice_id = p_invoice and customer_id = p_customer;
  if inv.invoice_id is null then raise exception 'Invoice is not a posted invoice of this customer'; end if;
  v_left := least(v_left, inv.balance_due);
  v_org := inv.org_id; v_branch := inv.branch_id; v_date := local_today(v_org);
  perform assert_period_open(v_org, v_date);
  for a in select * from v_customer_advances where customer_id = p_customer and balance > 0
            and (p_order is null or online_order_id = p_order or online_order_id is null)
           order by (online_order_id is distinct from p_order), doc_date loop
    exit when v_left <= 0;
    v_amt := least(a.balance, v_left);
    insert into receipt_allocations(org_id, branch_id, receipt_id, is_advance_application, invoice_id, amount, allocated_on, created_by)
    values (v_org, v_branch, a.receipt_id, true, p_invoice, v_amt, v_date, auth.uid());
    v_left := v_left - v_amt; v_total := v_total + v_amt;
  end loop;
  if v_total > 0 then
    v_journal := gl_post(v_org, v_branch, v_date, 'advance_application', p_invoice, inv.doc_no, 'Advance applied to ' || inv.doc_no, jsonb_build_array(
      jsonb_build_object('account_id', account_for(v_org, 'CUSTOMER_ADVANCES'), 'debit', v_total, 'customer_id', p_customer),
      jsonb_build_object('account_id', account_for(v_org, 'AR'), 'credit', v_total, 'customer_id', p_customer)));
    update receipt_allocations set journal_id = v_journal where invoice_id = p_invoice and is_advance_application and journal_id is null;
  end if;
  return v_total;
end $$;

create or replace function apply_advance(p_customer uuid, p_invoice uuid, p_amount numeric) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v numeric; v_branch uuid;
begin
  perform require_permission('payments.post');
  select branch_id into v_branch from sales_invoices where id = p_invoice and org_id = auth_org_id();
  if v_branch is null then raise exception 'Invoice not found'; end if;
  perform require_branch(v_branch);
  if p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  if p_amount > (select coalesce(sum(balance), 0) from v_customer_advances where customer_id = p_customer) then
    raise exception 'Amount exceeds the customer''s advance balance';
  end if;
  v := apply_advance_internal(p_customer, p_invoice, p_amount);
  return jsonb_build_object('applied', v);
end $$;

create or replace function refund_advance(p_receipt uuid, p_amount numeric, p_method payment_method, p_bank_account uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a record; v_appr jsonb; v_acc uuid; v_journal uuid; v_date date;
begin
  perform require_permission('advances.refund');
  select * into a from v_customer_advances where receipt_id = p_receipt;
  if a.receipt_id is null or a.org_id <> auth_org_id() then raise exception 'Advance not found'; end if;
  perform require_branch(a.branch_id);
  if p_amount <= 0 or p_amount > a.balance then raise exception 'Refund must be between 0 and the advance balance %', a.balance; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason for the refund'; end if;
  v_appr := approval_check(a.org_id, a.branch_id, 'ADVANCE_REFUND', 'receipt', p_receipt, p_amount, a.doc_no, jsonb_build_object('reason', p_reason));
  if (v_appr ->> 'required')::boolean then return jsonb_build_object('status', 'approval_required') || v_appr; end if;
  v_date := local_today(a.org_id);
  v_acc := coalesce((select gl_account_id from bank_accounts where id = p_bank_account), deposit_account_for(a.org_id, a.branch_id, p_method));
  v_journal := gl_post(a.org_id, a.branch_id, v_date, 'advance_refund', p_receipt, a.doc_no, 'Advance refund ' || a.doc_no, jsonb_build_array(
    jsonb_build_object('account_id', account_for(a.org_id, 'CUSTOMER_ADVANCES'), 'debit', p_amount, 'customer_id', a.customer_id),
    jsonb_build_object('account_id', v_acc, 'credit', p_amount)));
  insert into customer_refunds(org_id, branch_id, customer_id, advance_receipt_id, method, amount, refunded_on, gl_account_id, journal_id, reason, created_by)
  values (a.org_id, a.branch_id, a.customer_id, p_receipt, p_method, p_amount, v_date, v_acc, v_journal, p_reason, auth.uid());
  return jsonb_build_object('status', 'refunded', 'amount', p_amount);
end $$;

-- Reversal of a posted receipt (approval-gated). Re-opens the invoice balances.
create or replace function reverse_receipt(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r receipts%rowtype; v_appr jsonb; v_rev receipts%rowtype; v_journal uuid; v_date date;
begin
  select * into r from receipts where id = p_id for update;
  if not found or r.org_id <> auth_org_id() then raise exception 'Receipt not found'; end if;
  perform require_permission('payments.reverse');
  perform require_branch(r.branch_id);
  if r.status <> 'posted' or r.receipt_type = 'reversal' then raise exception 'Only posted receipts can be reversed'; end if;
  if r.reversed_by_id is not null then raise exception 'Receipt already reversed'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
  if r.receipt_type = 'advance' and exists (select 1 from receipt_allocations where receipt_id = p_id and not is_reversed) then
    raise exception 'This advance has been applied to invoices; it cannot be reversed';
  end if;
  v_appr := approval_check(r.org_id, r.branch_id, 'RECEIPT_REVERSAL', 'receipt', r.id, r.amount, r.doc_no, jsonb_build_object('reason', p_reason));
  if (v_appr ->> 'required')::boolean then return jsonb_build_object('status', 'approval_required') || v_appr; end if;
  v_date := local_today(r.org_id);
  perform assert_period_open(r.org_id, v_date);
  v_journal := gl_reverse(r.journal_id, v_date, 'Reversal of receipt ' || r.doc_no || ': ' || p_reason);
  insert into receipts(org_id, branch_id, doc_no, doc_date, customer_id, receipt_type, method, reference, amount, gl_account_id,
                       status, journal_id, reversal_of_id, reversal_reason, notes, posted_at, posted_by, created_by)
  values (r.org_id, r.branch_id, next_doc_number(r.org_id, r.branch_id, 'RRV', v_date), v_date, r.customer_id, 'reversal', r.method,
          r.doc_no, r.amount, r.gl_account_id, 'posted', v_journal, r.id, p_reason, 'Reversal of ' || r.doc_no, now(), auth.uid(), auth.uid())
  returning * into v_rev;
  update receipts set reversed_by_id = v_rev.id, reversal_reason = p_reason where id = r.id;
  update receipt_allocations set is_reversed = true where receipt_id = r.id;
  return jsonb_build_object('status', 'reversed', 'reversal_id', v_rev.id, 'doc_no', v_rev.doc_no);
end $$;

-- ---------------------------------------------------------------- cheques
-- p: {"branch_id","customer_id","cheque_no","drawer_name","drawer_bank","drawer_bank_branch","cheque_date","amount",
--     "receiving_account_id","scan_path","allocations":[{"invoice_id","amount"}],"notes"}
create or replace function record_cheque(p jsonb) returns cheques
language plpgsql security definer set search_path = public, extensions as $$
declare ch cheques%rowtype; c customers%rowtype; v_org uuid := auth_org_id(); v_branch uuid := (p ->> 'branch_id')::uuid; v_max integer;
begin
  if not has_permission('cheques.record') then perform require_permission('cheques.manage'); end if;
  perform require_branch(v_branch);
  select * into c from customers where id = (p ->> 'customer_id')::uuid and org_id = v_org;
  if not found then raise exception 'Customer not found'; end if;
  v_max := setting_num(v_org, 'block_cheques_after_bounces', 0)::integer;
  if v_max > 0 and c.bounced_cheque_count >= v_max then
    raise exception '% has % bounced cheques; cheque payments are blocked', c.display_name, c.bounced_cheque_count;
  end if;
  if coalesce(trim(p ->> 'cheque_no'), '') = '' or coalesce(trim(p ->> 'drawer_bank'), '') = '' then raise exception 'Cheque number and bank are required'; end if;
  insert into cheques(org_id, branch_id, customer_id, cheque_no, drawer_name, drawer_bank, drawer_bank_branch, cheque_date, amount,
                      receiving_account_id, scan_path, planned_allocations, notes, received_on, clearing_due_on, created_by)
  values (v_org, v_branch, c.id, trim(p ->> 'cheque_no'), coalesce(nullif(p ->> 'drawer_name', ''), c.display_name), trim(p ->> 'drawer_bank'),
          p ->> 'drawer_bank_branch', (p ->> 'cheque_date')::date, round((p ->> 'amount')::numeric, 2), (p ->> 'receiving_account_id')::uuid,
          p ->> 'scan_path', coalesce(p -> 'allocations', '[]'::jsonb), p ->> 'notes', local_today(v_org),
          greatest((p ->> 'cheque_date')::date, local_today(v_org)), auth.uid())
  returning * into ch;
  insert into cheque_events(org_id, branch_id, cheque_id, event, actor, data) values (v_org, v_branch, ch.id, 'received', auth.uid(), p);
  perform enqueue_sms(v_org, v_branch, 'cheque_received', c.phone,
    jsonb_build_object('customer', c.display_name, 'cheque_no', ch.cheque_no, 'amount', to_char(ch.amount, 'FM999,999,990.00'),
                       'cheque_date', to_char(ch.cheque_date, 'DD/MM/YYYY')), 'cheque', ch.id, c.id);
  return ch;
end $$;

create or replace function deposit_cheque(p_id uuid, p_deposited_on date, p_account uuid default null) returns cheques
language plpgsql security definer set search_path = public, extensions as $$
declare ch cheques%rowtype; v_days integer;
begin
  select * into ch from cheques where id = p_id for update;
  if not found or ch.org_id <> auth_org_id() then raise exception 'Cheque not found'; end if;
  perform require_permission('cheques.manage');
  perform require_branch(ch.branch_id);
  if ch.status <> 'received' then raise exception 'Cheque is %', ch.status; end if;
  if p_deposited_on < ch.cheque_date then raise exception 'A post-dated cheque cannot be deposited before %', to_char(ch.cheque_date, 'DD/MM/YYYY'); end if;
  v_days := setting_num(ch.org_id, 'cheque_clearing_days', 3)::integer;
  update cheques set status = 'deposited', deposited_on = p_deposited_on, receiving_account_id = coalesce(p_account, receiving_account_id),
         clearing_due_on = greatest(cheque_date, p_deposited_on + v_days)
   where id = p_id returning * into ch;
  insert into cheque_events(org_id, branch_id, cheque_id, event, actor, data)
  values (ch.org_id, ch.branch_id, ch.id, 'deposited', auth.uid(), jsonb_build_object('on', p_deposited_on));
  return ch;
end $$;

create or replace function clear_cheque(p_id uuid, p_cleared_on date, p_bank_ref text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare ch cheques%rowtype; r receipts%rowtype; c customers%rowtype;
begin
  select * into ch from cheques where id = p_id for update;
  if not found or ch.org_id <> auth_org_id() then raise exception 'Cheque not found'; end if;
  perform require_permission('cheques.manage');
  perform require_branch(ch.branch_id);
  if ch.status not in ('received', 'deposited') then raise exception 'Cheque is already %', ch.status; end if;
  if p_cleared_on < ch.cheque_date then raise exception 'Cheque cannot clear before its date'; end if;
  select * into c from customers where id = ch.customer_id;
  r := create_and_post_receipt(ch.org_id, ch.branch_id, ch.customer_id, 'cheque', ch.amount, 'Chq ' || ch.cheque_no || coalesce(' / ' || p_bank_ref, ''),
          ch.receiving_account_id, p_cleared_on, null,
          case when jsonb_array_length(ch.planned_allocations) > 0 then ch.planned_allocations else null end,
          false, 'Cheque ' || ch.cheque_no || ' cleared', false, ch.id);
  update cheques set status = 'cleared', cleared_on = p_cleared_on, bank_ref = p_bank_ref, receipt_id = r.id where id = p_id returning * into ch;
  insert into cheque_events(org_id, branch_id, cheque_id, event, actor, data)
  values (ch.org_id, ch.branch_id, ch.id, 'cleared', auth.uid(), jsonb_build_object('on', p_cleared_on, 'bank_ref', p_bank_ref, 'receipt', r.doc_no));
  perform enqueue_sms(ch.org_id, ch.branch_id, 'cheque_cleared', c.phone,
    jsonb_build_object('customer', c.display_name, 'cheque_no', ch.cheque_no, 'amount', to_char(ch.amount, 'FM999,999,990.00'),
                       'doc_no', r.doc_no, 'balance', to_char(customer_ar_balance(c.id), 'FM999,999,990.00')), 'cheque', ch.id, c.id);
  return jsonb_build_object('status', 'cleared', 'receipt_id', r.id, 'receipt_no', r.doc_no);
end $$;

create or replace function bounce_cheque(p_id uuid, p_reason text, p_bank_charges numeric default 0, p_rebill boolean default false) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare ch cheques%rowtype; c customers%rowtype; v_inv sales_invoices%rowtype; v_res jsonb; v_bank uuid; v_date date;
begin
  select * into ch from cheques where id = p_id for update;
  if not found or ch.org_id <> auth_org_id() then raise exception 'Cheque not found'; end if;
  perform require_permission('cheques.manage');
  perform require_branch(ch.branch_id);
  if ch.status not in ('received', 'deposited') then raise exception 'Cheque is already %', ch.status; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give the bounce reason'; end if;
  v_date := local_today(ch.org_id);
  select * into c from customers where id = ch.customer_id for update;
  -- no AR posting: the cheque never reduced the balance
  update cheques set status = 'bounced', bounced_on = v_date, bounce_reason = p_reason, bank_charges = coalesce(p_bank_charges, 0)
   where id = p_id returning * into ch;
  update customers set bounced_cheque_count = bounced_cheque_count + 1 where id = c.id;
  if coalesce(p_bank_charges, 0) > 0 then
    select gl_account_id into v_bank from bank_accounts where id = ch.receiving_account_id;
    perform gl_post(ch.org_id, ch.branch_id, v_date, 'cheque_bounce_charges', ch.id, ch.cheque_no, 'Bank charges on bounced cheque ' || ch.cheque_no,
      jsonb_build_array(jsonb_build_object('account_id', account_for(ch.org_id, 'BANK_CHARGES'), 'debit', p_bank_charges),
                        jsonb_build_object('account_id', v_bank, 'credit', p_bank_charges)));
    if p_rebill and not c.is_walk_in then
      v_inv := save_sales_invoice(jsonb_build_object('branch_id', ch.branch_id, 'customer_id', ch.customer_id,
        'notes', 'Bank charges re-billed for bounced cheque ' || ch.cheque_no,
        'lines', jsonb_build_array(jsonb_build_object('description', 'Bounced cheque charges – Chq ' || ch.cheque_no, 'qty', 1,
                                                      'unit_price', p_bank_charges, 'tax_class', 'exempt'))));
      v_res := post_invoice(v_inv.id, 0);
      update cheques set rebill_invoice_id = v_inv.id where id = p_id;
    end if;
  end if;
  insert into cheque_events(org_id, branch_id, cheque_id, event, actor, notes, data)
  values (ch.org_id, ch.branch_id, ch.id, 'bounced', auth.uid(), p_reason, jsonb_build_object('charges', p_bank_charges, 'rebilled', p_rebill));
  perform enqueue_sms(ch.org_id, ch.branch_id, 'cheque_bounced', c.phone,
    jsonb_build_object('customer', c.display_name, 'cheque_no', ch.cheque_no, 'amount', to_char(ch.amount, 'FM999,999,990.00'), 'reason', p_reason),
    'cheque', ch.id, c.id);
  perform notify_permission(ch.org_id, ch.branch_id, 'cheques.manage', 'cheque.bounced', 'Cheque ' || ch.cheque_no || ' bounced',
    c.display_name || ' – GHS ' || to_char(ch.amount, 'FM999,999,990.00') || ': ' || p_reason, '/app/cheques/' || ch.id);
  return jsonb_build_object('status', 'bounced', 'bounced_count', c.bounced_cheque_count + 1, 'rebill_invoice_id', v_inv.id);
end $$;

create or replace function replace_cheque(p_id uuid, p_new jsonb) returns cheques
language plpgsql security definer set search_path = public, extensions as $$
declare ch cheques%rowtype; v_new cheques%rowtype;
begin
  select * into ch from cheques where id = p_id for update;
  if not found or ch.org_id <> auth_org_id() then raise exception 'Cheque not found'; end if;
  if ch.status not in ('received', 'deposited', 'bounced') then raise exception 'Cheque is %', ch.status; end if;
  v_new := record_cheque(p_new || jsonb_build_object('branch_id', ch.branch_id, 'customer_id', ch.customer_id,
                         'allocations', coalesce(p_new -> 'allocations', ch.planned_allocations)));
  update cheques set status = 'replaced', replaced_by_id = v_new.id where id = p_id;
  insert into cheque_events(org_id, branch_id, cheque_id, event, actor, data)
  values (ch.org_id, ch.branch_id, ch.id, 'replaced', auth.uid(), jsonb_build_object('new_cheque', v_new.cheque_no));
  return v_new;
end $$;

create or replace function cancel_cheque(p_id uuid, p_reason text) returns cheques
language plpgsql security definer set search_path = public, extensions as $$
declare ch cheques%rowtype;
begin
  select * into ch from cheques where id = p_id for update;
  if not found or ch.org_id <> auth_org_id() then raise exception 'Cheque not found'; end if;
  perform require_permission('cheques.manage');
  perform require_branch(ch.branch_id);
  if ch.status not in ('received', 'deposited') then raise exception 'Cheque is %', ch.status; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
  update cheques set status = 'cancelled', notes = coalesce(notes || E'\n', '') || 'Cancelled: ' || p_reason where id = p_id returning * into ch;
  insert into cheque_events(org_id, branch_id, cheque_id, event, actor, notes) values (ch.org_id, ch.branch_id, ch.id, 'cancelled', auth.uid(), p_reason);
  return ch;
end $$;

-- ---------------------------------------------------------------- Hubtel
-- Called (with the user's JWT) by hubtel-checkout / hubtel-receive-money before contacting Hubtel.
create or replace function hubtel_create_transaction(p_kind text, p_invoice uuid, p_order uuid, p_amount numeric, p_phone text, p_network text default null)
returns hubtel_transactions
language plpgsql security definer set search_path = public, extensions as $$
declare t hubtel_transactions%rowtype; inv record; o online_orders%rowtype; v_org uuid; v_branch uuid; v_customer uuid; v_max numeric;
begin
  if p_kind not in ('checkout', 'receive_money') then raise exception 'Invalid kind'; end if;
  if p_invoice is not null then
    select i.id, i.org_id, i.branch_id, i.customer_id, i.status, i.grand_total, coalesce(b.balance_due, i.grand_total) as balance
      into inv from sales_invoices i left join v_invoice_balances b on b.invoice_id = i.id where i.id = p_invoice;
    if inv.id is null then raise exception 'Invoice not found'; end if;
    v_org := inv.org_id; v_branch := inv.branch_id; v_customer := inv.customer_id; v_max := inv.balance;
    if inv.status not in ('draft', 'validated', 'posted') then raise exception 'Invoice is %', inv.status; end if;
  elsif p_order is not null then
    select * into o from online_orders where id = p_order;
    if not found then raise exception 'Order not found'; end if;
    v_org := o.org_id; v_branch := o.branch_id; v_customer := o.customer_id; v_max := o.grand_total - o.paid_amount;
  else
    raise exception 'An invoice or order is required';
  end if;
  -- caller must be staff of that branch with hubtel.use, or the portal customer who owns it
  if auth_customer_id() is not null then
    if auth_customer_id() <> v_customer then raise exception 'Not found'; end if;
  else
    if v_org <> auth_org_id() then raise exception 'Not found'; end if;
    perform require_permission('hubtel.use');
    perform require_branch(v_branch);
  end if;
  if p_amount <= 0 or round(p_amount, 2) > v_max then raise exception 'Amount must be between 0.01 and %', v_max; end if;
  insert into hubtel_transactions(org_id, branch_id, client_reference, kind, invoice_id, online_order_id, customer_id, phone, network, amount, initiated_by)
  values (v_org, v_branch, 'IP' || to_char(now(), 'YYMMDDHH24MISS') || upper(encode(gen_random_bytes(4), 'hex')), p_kind, p_invoice, p_order,
          v_customer, normalize_gh_phone(p_phone), p_network, round(p_amount, 2), auth.uid())
  returning * into t;
  return t;
end $$;

-- Service-role only. Stores Hubtel's response to the initial request.
create or replace function hubtel_record_request(p_client_reference text, p_request jsonb, p_response jsonb, p_checkout_url text, p_hubtel_id text, p_error text)
returns void
language sql security definer set search_path = public, extensions as $$
  update hubtel_transactions set request = p_request, response = p_response, checkout_url = coalesce(p_checkout_url, checkout_url),
    hubtel_transaction_id = coalesce(p_hubtel_id, hubtel_transaction_id), error = p_error,
    status = case when p_error is not null then 'failed' else status end, updated_at = now()
  where client_reference = p_client_reference;
$$;

-- Service-role only. Idempotent: a repeated callback for the same client reference never posts twice.
create or replace function hubtel_apply_callback(p_client_reference text, p_success boolean, p_amount numeric, p_fees numeric,
                                                 p_hubtel_id text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare t hubtel_transactions%rowtype; inv sales_invoices%rowtype; v_res jsonb; r receipts%rowtype; v_actor uuid; v_bal numeric;
        o online_orders%rowtype; v_momo uuid;
begin
  select * into t from hubtel_transactions where client_reference = p_client_reference for update;
  if not found then raise exception 'Unknown client reference %', p_client_reference; end if;
  update hubtel_transactions set callbacks_count = callbacks_count + 1, callback = p_payload, updated_at = now() where id = t.id;
  if t.receipt_id is not null or t.status in ('success') then
    return jsonb_build_object('status', 'duplicate', 'receipt_id', t.receipt_id);
  end if;
  if not p_success then
    update hubtel_transactions set status = 'failed', error = coalesce(p_payload ->> 'Description', p_payload ->> 'message', 'Payment failed') where id = t.id;
    return jsonb_build_object('status', 'failed');
  end if;
  if round(coalesce(p_amount, t.amount), 2) <> t.amount then
    update hubtel_transactions set error = format('Amount mismatch: expected %s, got %s', t.amount, p_amount) where id = t.id;
    raise exception 'Hubtel amount mismatch for %', p_client_reference;
  end if;

  -- act as the user who initiated the payment (or the invoice creator) so audit trails stay meaningful
  v_actor := coalesce(t.initiated_by, (select created_by from sales_invoices where id = t.invoice_id));
  if v_actor is null or not exists (select 1 from profiles where id = v_actor) then
    v_actor := (select p.id from profiles p join user_roles ur on ur.user_id = p.id join role_permissions rp on rp.role_id = ur.role_id
                where p.org_id = t.org_id and rp.permission_code = 'admin.all' order by p.created_at limit 1);
  end if;
  perform impersonate(v_actor);

  if t.invoice_id is not null then
    select * into inv from sales_invoices where id = t.invoice_id for update;
    if inv.status in ('draft', 'validated') then
      v_res := post_invoice(inv.id, t.amount);
      if v_res ->> 'status' <> 'posted' then
        update hubtel_transactions set status = 'success', fees = coalesce(p_fees, 0), hubtel_transaction_id = coalesce(p_hubtel_id, hubtel_transaction_id),
               error = 'Paid, but invoice could not post: ' || coalesce(v_res ->> 'message', v_res ->> 'status') where id = t.id;
        -- money received: keep it as an advance so nothing is lost
        r := create_and_post_receipt(t.org_id, t.branch_id, t.customer_id, 'momo', t.amount, 'Hubtel ' || coalesce(p_hubtel_id, t.client_reference),
               null, local_today(t.org_id), null, '[]'::jsonb, true, 'Hubtel payment (invoice pending approval)', true, null, t.id, null);
        update hubtel_transactions set receipt_id = r.id where id = t.id;
        return jsonb_build_object('status', 'advance', 'receipt_id', r.id);
      end if;
    end if;
    select balance_due into v_bal from v_invoice_balances where invoice_id = t.invoice_id;
    r := create_and_post_receipt(t.org_id, t.branch_id, t.customer_id, 'momo', t.amount, 'Hubtel ' || coalesce(p_hubtel_id, t.client_reference),
           null, local_today(t.org_id), (select till_session_id from sales_invoices where id = t.invoice_id),
           jsonb_build_array(jsonb_build_object('invoice_id', t.invoice_id, 'amount', least(t.amount, coalesce(v_bal, 0)))),
           false, 'Hubtel ' || t.kind, true, null, t.id, null);
  else
    select * into o from online_orders where id = t.online_order_id for update;
    r := create_and_post_receipt(t.org_id, t.branch_id, t.customer_id, 'momo', t.amount, 'Hubtel ' || coalesce(p_hubtel_id, t.client_reference),
           null, local_today(t.org_id), null, '[]'::jsonb, true, 'Online order ' || o.doc_no, true, null, t.id, o.id);
    update online_orders set paid_amount = paid_amount + t.amount where id = o.id;
  end if;

  if coalesce(p_fees, 0) > 0 then
    v_momo := deposit_account_for(t.org_id, t.branch_id, 'momo');
    perform gl_post(t.org_id, t.branch_id, local_today(t.org_id), 'hubtel_fee', t.id, t.client_reference, 'Hubtel charges ' || t.client_reference,
      jsonb_build_array(jsonb_build_object('account_id', account_for(t.org_id, 'HUBTEL_CHARGES'), 'debit', p_fees),
                        jsonb_build_object('account_id', v_momo, 'credit', p_fees)));
  end if;
  update hubtel_transactions set status = 'success', fees = coalesce(p_fees, 0), receipt_id = r.id,
         hubtel_transaction_id = coalesce(p_hubtel_id, hubtel_transaction_id), updated_at = now()
   where id = t.id;
  return jsonb_build_object('status', 'posted', 'receipt_id', r.id, 'receipt_no', r.doc_no);
end $$;
