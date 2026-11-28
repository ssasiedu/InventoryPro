-- 0011_finance_ops.sql
-- Manual/recurring/reversing journals, opening balances, expenses, petty cash, transfers, bank reconciliation, budgets, periods.
set search_path to public, extensions;

-- ---------------------------------------------------------------- periods
create or replace function create_fiscal_year(p_name text, p_start date, p_org uuid default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_org uuid := coalesce(p_org, auth_org_id()); v_id uuid; i integer; d date;
begin
  if auth.uid() is not null then
    perform require_permission('periods.lock');
    if v_org is distinct from auth_org_id() then raise exception 'Wrong organisation'; end if;
  end if;
  if v_org is null then raise exception 'Organisation is required'; end if;
  if exists (select 1 from fiscal_years where org_id = v_org and daterange(start_date, end_date, '[]') && daterange(p_start, (p_start + interval '1 year' - interval '1 day')::date, '[]')) then
    raise exception 'A fiscal year already covers part of that range';
  end if;
  insert into fiscal_years(org_id, name, start_date, end_date) values (v_org, p_name, p_start, (p_start + interval '1 year' - interval '1 day')::date) returning id into v_id;
  for i in 0..11 loop
    d := (p_start + (i || ' months')::interval)::date;
    insert into fiscal_periods(org_id, fiscal_year_id, name, start_date, end_date)
    values (v_org, v_id, to_char(d, 'Mon YYYY'), d, (d + interval '1 month' - interval '1 day')::date);
  end loop;
  return v_id;
end $$;

create or replace function set_period_status(p_id uuid, p_status text) returns fiscal_periods
language plpgsql security definer set search_path = public, extensions as $$
declare p fiscal_periods%rowtype;
begin
  perform require_permission('periods.lock');
  if p_status not in ('open', 'soft_closed', 'locked') then raise exception 'Invalid status'; end if;
  select * into p from fiscal_periods where id = p_id and org_id = auth_org_id() for update;
  if not found then raise exception 'Period not found'; end if;
  if p.status = 'locked' and p_status <> 'locked' and not has_permission('admin.all') then
    raise exception 'Only a Super Admin can unlock a hard-locked period';
  end if;
  update fiscal_periods set status = p_status, closed_by = auth.uid(), closed_at = now() where id = p_id returning * into p;
  insert into audit_log(org_id, table_name, record_id, action, actor, new_values)
  values (p.org_id, 'fiscal_periods', p.id, 'PERIOD_' || upper(p_status), auth.uid(), jsonb_build_object('period', p.name));
  return p;
end $$;

-- ---------------------------------------------------------------- manual journals
create or replace function validate_journal(p_id uuid) returns journals
language plpgsql security definer set search_path = public, extensions as $$
declare j journals%rowtype; d numeric; c numeric;
begin
  select * into j from journals where id = p_id for update;
  if not found or j.org_id <> auth_org_id() then raise exception 'Journal not found'; end if;
  perform require_permission('finance.edit');
  perform require_branch(j.branch_id);
  if j.source_type <> 'manual' then raise exception 'Only manual journals are validated by hand'; end if;
  if j.status <> 'draft' then raise exception 'Journal is %', j.status; end if;
  select coalesce(sum(debit), 0), coalesce(sum(credit), 0) into d, c from journal_lines where journal_id = p_id;
  if d <> c or d = 0 then raise exception 'Journal does not balance: debits % vs credits %', d, c; end if;
  if exists (select 1 from journal_lines jl join accounts a on a.id = jl.account_id where jl.journal_id = p_id and (not a.is_postable or not a.is_active)) then
    raise exception 'A line uses a header or inactive account';
  end if;
  update journals set status = 'validated', validated_at = now(), validated_by = auth.uid(), total_debit = d, total_credit = c where id = p_id returning * into j;
  return j;
end $$;

create or replace function post_journal(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare j journals%rowtype; v_appr jsonb;
begin
  select * into j from journals where id = p_id for update;
  if not found or j.org_id <> auth_org_id() then raise exception 'Journal not found'; end if;
  perform require_permission('finance.post');
  perform require_branch(j.branch_id);
  if j.source_type <> 'manual' then raise exception 'System journals post with their source document'; end if;
  if j.status <> 'validated' then raise exception 'Validate the journal before posting (current: %)', j.status; end if;
  if setting_bool(j.org_id, 'journal_segregation', true) and j.validated_by = auth.uid() and not has_permission('admin.all') then
    raise exception 'The user who validated a journal cannot also post it' using errcode = '42501';
  end if;
  v_appr := approval_check(j.org_id, j.branch_id, 'MANUAL_JOURNAL', 'journal', j.id, j.total_debit, j.doc_no, jsonb_build_object('memo', j.memo));
  if (v_appr ->> 'required')::boolean then return jsonb_build_object('status', 'approval_required') || v_appr; end if;
  j.period_id := assert_period_open(j.org_id, j.doc_date);
  perform begin_posting();
  update journal_lines set doc_date = j.doc_date where journal_id = p_id;
  update journals set status = 'posted', period_id = j.period_id, doc_no = next_doc_number(org_id, branch_id, 'JV', doc_date),
         posted_at = now(), posted_by = auth.uid() where id = p_id returning * into j;
  return jsonb_build_object('status', 'posted', 'doc_no', j.doc_no);
end $$;

create table recurring_journals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  name text not null,
  frequency text not null check (frequency in ('weekly', 'monthly', 'quarterly', 'yearly')),
  next_run_on date not null,
  end_on date,
  memo text,
  lines jsonb not null,        -- [{"account_id","debit","credit","memo"}]
  auto_reverse boolean not null default false,
  is_active boolean not null default true,
  last_run_on date,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index recurring_journals_due on recurring_journals(next_run_on) where is_active;

create or replace function run_recurring_journals(p_today date default null) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare r recurring_journals%rowtype; n integer := 0; v_j uuid; v_today date;
begin
  for r in select * from recurring_journals where is_active and next_run_on <= coalesce(p_today, local_today(org_id))
            and (end_on is null or next_run_on <= end_on) for update skip locked loop
    v_today := r.next_run_on;
    begin
      v_j := gl_post(r.org_id, r.branch_id, v_today, 'recurring_journal', r.id, r.name, coalesce(r.memo, r.name), r.lines);
      if r.auto_reverse then
        update journals set auto_reverse_on = (date_trunc('month', v_today) + interval '1 month')::date where id = v_j;
      end if;
      update recurring_journals set last_run_on = v_today,
        next_run_on = (v_today + case frequency when 'weekly' then interval '7 days' when 'monthly' then interval '1 month'
                                                when 'quarterly' then interval '3 months' else interval '1 year' end)::date
       where id = r.id;
      n := n + 1;
    exception when others then
      perform notify_permission(r.org_id, r.branch_id, 'finance.post', 'journal.recurring_failed', 'Recurring journal failed: ' || r.name, sqlerrm, '/app/finance/recurring');
    end;
  end loop;
  return n;
end $$;

create or replace function run_auto_reversals(p_today date default null) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare j record; n integer := 0;
begin
  for j in select id, org_id, auto_reverse_on from journals where status = 'posted' and auto_reverse_on <= coalesce(p_today, local_today(org_id))
            and reversed_by_id is null loop
    perform gl_reverse(j.id, j.auto_reverse_on, null);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- opening balances wizard
-- p_lines: [{"account_id","debit","credit"}] posted against OPENING_BALANCE equity for the remainder.
create or replace function post_opening_balances(p_branch uuid, p_date date, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_org uuid := auth_org_id(); d numeric; c numeric;
begin
  perform require_permission('finance.post');
  perform require_branch(p_branch);
  select coalesce(sum((l ->> 'debit')::numeric), 0), coalesce(sum((l ->> 'credit')::numeric), 0) into d, c from jsonb_array_elements(p_lines) l;
  if exists (select 1 from jsonb_array_elements(p_lines) l join accounts a on a.id = (l ->> 'account_id')::uuid where a.control_type is not null) then
    raise exception 'Use the customer, vendor and stock opening balance imports for AR, AP and Inventory control accounts';
  end if;
  return gl_post(v_org, p_branch, p_date, 'opening_balance', null, 'OPENING', 'Opening balances',
    p_lines || jsonb_build_array(jsonb_build_object('account_id', account_for(v_org, 'OPENING_BALANCE'), 'debit', greatest(c - d, 0), 'credit', greatest(d - c, 0))));
end $$;

-- Customer opening balance as an "opening invoice" so aging and statements work. No sales or tax is recognised.
create or replace function post_customer_opening_balance(p_customer uuid, p_branch uuid, p_amount numeric, p_date date, p_ref text, p_due date default null)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_org uuid := auth_org_id(); v_id uuid; v_no text; v_j uuid;
begin
  perform require_permission('finance.post');
  perform require_branch(p_branch);
  if p_amount = 0 then return null; end if;
  if p_amount < 0 then
    -- credit balance: record as an advance
    return (create_and_post_receipt(v_org, p_branch, p_customer, 'credit', -p_amount, p_ref, null, p_date, null, '[]'::jsonb, true, 'Opening credit balance', false)).id;
  end if;
  perform assert_period_open(v_org, p_date);
  perform begin_posting();
  v_no := next_doc_number(v_org, p_branch, 'OPN', p_date);
  insert into sales_invoices(org_id, branch_id, doc_no, doc_date, due_date, customer_id, price_tier_id, status, subtotal, taxable_total, grand_total,
                             notes, is_tax_exempt, posted_at, posted_by, created_by)
  select v_org, p_branch, v_no, p_date, coalesce(p_due, p_date), c.id, c.price_tier_id, 'draft', p_amount, p_amount, p_amount,
         'Opening balance ' || coalesce(p_ref, ''), true, now(), auth.uid(), auth.uid()
    from customers c where c.id = p_customer and c.org_id = v_org
  returning id into v_id;
  if v_id is null then raise exception 'Customer not found'; end if;
  insert into sales_invoice_lines(org_id, invoice_id, line_no, description, qty, unit_price, tax_class, net_amount, taxable)
  values (v_org, v_id, 1, 'Opening balance ' || coalesce(p_ref, ''), 1, p_amount, 'exempt', p_amount, p_amount);
  v_j := gl_post(v_org, p_branch, p_date, 'sales_invoice', v_id, v_no, 'Customer opening balance', jsonb_build_array(
    jsonb_build_object('account_id', account_for(v_org, 'AR'), 'debit', p_amount, 'customer_id', p_customer),
    jsonb_build_object('account_id', account_for(v_org, 'OPENING_BALANCE'), 'credit', p_amount)));
  update sales_invoices set status = 'posted', journal_id = v_j where id = v_id;
  return v_id;
end $$;

create or replace function post_vendor_opening_balance(p_vendor uuid, p_branch uuid, p_amount numeric, p_date date, p_ref text, p_due date default null)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_org uuid := auth_org_id(); v_id uuid; v_no text; v_j uuid;
begin
  perform require_permission('finance.post');
  perform require_branch(p_branch);
  if p_amount <= 0 then raise exception 'Vendor opening balance must be positive'; end if;
  perform assert_period_open(v_org, p_date);
  perform begin_posting();
  v_no := next_doc_number(v_org, p_branch, 'OPB', p_date);
  insert into vendor_bills(org_id, branch_id, doc_no, vendor_bill_no, doc_date, due_date, vendor_id, status, subtotal, grand_total, notes, created_by)
  values (v_org, p_branch, v_no, p_ref, p_date, coalesce(p_due, p_date), p_vendor, 'draft', p_amount, p_amount, 'Opening balance', auth.uid())
  returning id into v_id;
  insert into vendor_bill_lines(org_id, bill_id, line_no, account_id, description, qty, unit_cost, tax_class)
  values (v_org, v_id, 1, account_for(v_org, 'OPENING_BALANCE'), 'Opening balance', 1, p_amount, 'exempt');
  v_j := gl_post(v_org, p_branch, p_date, 'vendor_bill', v_id, v_no, 'Vendor opening balance', jsonb_build_array(
    jsonb_build_object('account_id', account_for(v_org, 'OPENING_BALANCE'), 'debit', p_amount),
    jsonb_build_object('account_id', account_for(v_org, 'AP'), 'credit', p_amount, 'vendor_id', p_vendor)));
  update vendor_bills set status = 'posted', journal_id = v_j, posted_at = now(), posted_by = auth.uid() where id = v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------- expenses and petty cash
create table expenses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  account_id uuid not null references accounts(id),
  vendor_id uuid references vendors(id),
  payee text,
  description text not null,
  amount numeric(18,2) not null check (amount > 0),          -- net of recoverable tax
  tax_class tax_class not null default 'exempt',            -- standard when a VAT invoice was received
  tax_amount numeric(18,2) not null default 0,
  total numeric(18,2) not null default 0,
  paid_from_id uuid not null references bank_accounts(id),
  receipt_path text,
  is_petty_cash boolean not null default false,
  vehicle_id uuid,
  job_order_id uuid,
  status doc_status not null default 'draft',
  journal_id uuid references journals(id),
  approved_by uuid,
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
create index expenses_branch_date on expenses(branch_id, doc_date);
create index expenses_account on expenses(account_id);
create index expenses_vendor on expenses(vendor_id);
create trigger expenses_immutable before update or delete on expenses for each row execute function trg_block_posted_header('reversed_by_id');

create or replace function trg_expense_totals() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.status = 'draft' then
    select coalesce(sum(amount), 0) into new.tax_amount
      from calc_tax_breakdown(new.org_id, new.doc_date, jsonb_build_array(jsonb_build_object('tax_class', new.tax_class, 'taxable', new.amount)));
    new.total := new.amount + new.tax_amount;
  end if;
  return new;
end $$;
create trigger expenses_totals before insert or update on expenses for each row execute function trg_expense_totals();

create or replace function post_expense(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare e expenses%rowtype; v_appr jsonb; v_lines jsonb; t record; v_journal uuid; v_bank uuid; v_bal numeric;
begin
  select * into e from expenses where id = p_id for update;
  if not found or e.org_id <> auth_org_id() then raise exception 'Expense not found'; end if;
  perform require_permission('expenses.edit');
  perform require_branch(e.branch_id);
  if e.status not in ('draft', 'validated') then raise exception 'Expense is %', e.status; end if;
  perform assert_period_open(e.org_id, e.doc_date);
  v_appr := approval_check(e.org_id, e.branch_id, 'EXPENSE', 'expense', e.id, e.total, e.doc_no, jsonb_build_object('description', e.description));
  if (v_appr ->> 'required')::boolean then return jsonb_build_object('status', 'approval_required') || v_appr; end if;
  select gl_account_id into v_bank from bank_accounts where id = e.paid_from_id;
  if e.is_petty_cash then
    select coalesce(sum(jl.debit - jl.credit), 0) into v_bal from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted'
     where jl.account_id = v_bank and jl.branch_id = e.branch_id;
    if v_bal < e.total then raise exception 'Petty cash balance % is less than the voucher %', v_bal, e.total; end if;
  end if;
  e.doc_no := next_doc_number(e.org_id, e.branch_id, case when e.is_petty_cash then 'PCV' else 'EXP' end, e.doc_date);
  v_lines := jsonb_build_array(jsonb_build_object('account_id', e.account_id, 'debit', e.amount, 'vendor_id', e.vendor_id, 'memo', e.description));
  for t in select * from calc_tax_breakdown(e.org_id, e.doc_date, jsonb_build_array(jsonb_build_object('tax_class', e.tax_class, 'taxable', e.amount))) loop
    if t.amount <> 0 then v_lines := v_lines || jsonb_build_object('account_id', t.input_account_id, 'debit', t.amount, 'memo', 'Input ' || t.name); end if;
  end loop;
  v_lines := v_lines || jsonb_build_object('account_id', v_bank, 'credit', e.total, 'memo', e.description);
  v_journal := gl_post(e.org_id, e.branch_id, e.doc_date, 'expense', e.id, e.doc_no, e.description, v_lines);
  update expenses set status = 'posted', doc_no = e.doc_no, journal_id = v_journal, approved_by = (v_appr ->> 'approval_id')::uuid,
         posted_at = now(), posted_by = auth.uid() where id = p_id;
  return jsonb_build_object('status', 'posted', 'doc_no', e.doc_no);
end $$;

create table account_transfers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null default current_date,
  from_account_id uuid not null references bank_accounts(id),
  to_account_id uuid not null references bank_accounts(id),
  amount numeric(18,2) not null check (amount > 0),
  charges numeric(18,2) not null default 0 check (charges >= 0),
  reference text,
  purpose text not null default 'transfer' check (purpose in ('transfer', 'petty_cash_topup', 'deposit', 'withdrawal')),
  status doc_status not null default 'draft',
  journal_id uuid references journals(id),
  posted_at timestamptz,
  posted_by uuid,
  reversal_of_id uuid,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (from_account_id <> to_account_id)
);
create index account_transfers_branch on account_transfers(branch_id, doc_date);
create trigger account_transfers_immutable before update or delete on account_transfers for each row execute function trg_block_posted_header();

create or replace function post_account_transfer(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare t account_transfers%rowtype; v_from uuid; v_to uuid; v_j uuid;
begin
  select * into t from account_transfers where id = p_id for update;
  if not found or t.org_id <> auth_org_id() then raise exception 'Transfer not found'; end if;
  perform require_permission('finance.post');
  perform require_branch(t.branch_id);
  if t.status not in ('draft', 'validated') then raise exception 'Transfer is %', t.status; end if;
  select gl_account_id into v_from from bank_accounts where id = t.from_account_id;
  select gl_account_id into v_to from bank_accounts where id = t.to_account_id;
  t.doc_no := next_doc_number(t.org_id, t.branch_id, 'BTX', t.doc_date);
  v_j := gl_post(t.org_id, t.branch_id, t.doc_date, 'account_transfer', t.id, t.doc_no, coalesce(t.reference, 'Account transfer'), jsonb_build_array(
    jsonb_build_object('account_id', v_to, 'debit', t.amount),
    jsonb_build_object('account_id', account_for(t.org_id, 'BANK_CHARGES'), 'debit', t.charges),
    jsonb_build_object('account_id', v_from, 'credit', t.amount + t.charges)));
  update account_transfers set status = 'posted', doc_no = t.doc_no, journal_id = v_j, posted_at = now(), posted_by = auth.uid() where id = p_id;
  return jsonb_build_object('status', 'posted', 'doc_no', t.doc_no);
end $$;

-- ---------------------------------------------------------------- bank reconciliation
create table bank_statements (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  bank_account_id uuid not null references bank_accounts(id),
  statement_from date not null,
  statement_to date not null,
  opening_balance numeric(18,2) not null default 0,
  closing_balance numeric(18,2) not null default 0,
  file_name text,
  status text not null default 'open' check (status in ('open', 'reconciled')),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index bank_statements_account on bank_statements(bank_account_id, statement_to);

create table bank_statement_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  statement_id uuid not null references bank_statements(id) on delete cascade,
  txn_date date not null,
  description text,
  reference text,
  debit numeric(18,2) not null default 0,      -- money out of the bank
  credit numeric(18,2) not null default 0,     -- money into the bank
  status text not null default 'unmatched' check (status in ('unmatched', 'matched', 'posted', 'ignored')),
  matched_journal_line_id uuid references journal_lines(id),
  posted_journal_id uuid references journals(id),
  match_score numeric(5,2)
);
create index bank_statement_lines_statement on bank_statement_lines(statement_id);
create unique index bank_statement_lines_match on bank_statement_lines(matched_journal_line_id) where matched_journal_line_id is not null;

create table reconciliations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  bank_account_id uuid not null references bank_accounts(id),
  statement_id uuid references bank_statements(id),
  as_of date not null,
  statement_balance numeric(18,2) not null,
  book_balance numeric(18,2) not null,
  uncleared_receipts numeric(18,2) not null default 0,
  uncleared_payments numeric(18,2) not null default 0,
  difference numeric(18,2) not null,
  completed_by uuid,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid
);

create or replace function auto_match_statement(p_statement uuid, p_days integer default 3) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare s bank_statements%rowtype; l record; v_gl uuid; m record; n integer := 0;
begin
  select * into s from bank_statements where id = p_statement and org_id = auth_org_id();
  if not found then raise exception 'Statement not found'; end if;
  perform require_permission('finance.bank_rec');
  select gl_account_id into v_gl from bank_accounts where id = s.bank_account_id;
  for l in select * from bank_statement_lines where statement_id = p_statement and status = 'unmatched' order by txn_date loop
    select jl.id, abs(jl.doc_date - l.txn_date) as dd,
           case when l.reference is not null and (j.source_no ilike '%' || l.reference || '%' or jl.memo ilike '%' || l.reference || '%') then 1 else 0 end as refhit
      into m
      from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted'
     where jl.account_id = v_gl and jl.debit = l.credit and jl.credit = l.debit
       and abs(jl.doc_date - l.txn_date) <= p_days
       and not exists (select 1 from bank_statement_lines x where x.matched_journal_line_id = jl.id)
     order by refhit desc, abs(jl.doc_date - l.txn_date) limit 1;
    if m.id is not null then
      update bank_statement_lines set status = 'matched', matched_journal_line_id = m.id, match_score = 100 - m.dd * 10 + m.refhit * 20 where id = l.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function match_statement_line(p_line uuid, p_journal_line uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform require_permission('finance.bank_rec');
  update bank_statement_lines set status = case when p_journal_line is null then 'unmatched' else 'matched' end,
         matched_journal_line_id = p_journal_line, match_score = case when p_journal_line is null then null else 100 end
   where id = p_line and org_id = auth_org_id();
end $$;

-- Post an unmatched statement line (bank charges, interest, unrecorded transfers) against an account.
create or replace function post_statement_line(p_line uuid, p_account uuid, p_memo text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare l bank_statement_lines%rowtype; s bank_statements%rowtype; ba bank_accounts%rowtype; v_j uuid; v_branch uuid;
begin
  perform require_permission('finance.bank_rec');
  select * into l from bank_statement_lines where id = p_line and org_id = auth_org_id() for update;
  if l.status <> 'unmatched' then raise exception 'Line is %', l.status; end if;
  select * into s from bank_statements where id = l.statement_id;
  select * into ba from bank_accounts where id = s.bank_account_id;
  v_branch := coalesce(ba.branch_id, s.branch_id, (select id from branches where org_id = s.org_id order by code limit 1));
  v_j := gl_post(s.org_id, v_branch, l.txn_date, 'bank_statement', l.id, l.reference, coalesce(p_memo, l.description), jsonb_build_array(
    jsonb_build_object('account_id', ba.gl_account_id, 'debit', l.credit, 'credit', l.debit),
    jsonb_build_object('account_id', p_account, 'debit', l.debit, 'credit', l.credit)));
  update bank_statement_lines set status = 'posted', posted_journal_id = v_j,
         matched_journal_line_id = (select id from journal_lines where journal_id = v_j and account_id = ba.gl_account_id limit 1)
   where id = p_line;
  return v_j;
end $$;

create or replace function complete_reconciliation(p_statement uuid) returns reconciliations
language plpgsql security definer set search_path = public, extensions as $$
declare s bank_statements%rowtype; v_gl uuid; v_book numeric; v_unrec_in numeric; v_unrec_out numeric; r reconciliations%rowtype;
begin
  perform require_permission('finance.bank_rec');
  select * into s from bank_statements where id = p_statement and org_id = auth_org_id() for update;
  select gl_account_id into v_gl from bank_accounts where id = s.bank_account_id;
  select coalesce(sum(jl.debit - jl.credit), 0) into v_book from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted'
   where jl.account_id = v_gl and jl.doc_date <= s.statement_to;
  select coalesce(sum(jl.debit), 0), coalesce(sum(jl.credit), 0) into v_unrec_in, v_unrec_out
    from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted'
   where jl.account_id = v_gl and jl.doc_date <= s.statement_to
     and not exists (select 1 from bank_statement_lines x where x.matched_journal_line_id = jl.id);
  -- statement balance should equal book balance minus deposits in transit plus outstanding payments
  insert into reconciliations(org_id, branch_id, bank_account_id, statement_id, as_of, statement_balance, book_balance, uncleared_receipts,
                              uncleared_payments, difference, completed_by, completed_at, created_by)
  values (s.org_id, s.branch_id, s.bank_account_id, s.id, s.statement_to, s.closing_balance, v_book, v_unrec_in, v_unrec_out,
          s.closing_balance - (v_book - v_unrec_in + v_unrec_out), auth.uid(), now(), auth.uid())
  returning * into r;
  if r.difference = 0 then update bank_statements set status = 'reconciled' where id = s.id; end if;
  return r;
end $$;

create table budgets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  account_id uuid not null references accounts(id),
  year integer not null,
  month integer not null check (month between 1 and 12),
  amount numeric(18,2) not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create unique index budgets_key on budgets(org_id, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid), account_id, year, month);

-- ---------------------------------------------------------------- generic reversal
create or replace function reverse_document(p_type text, p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_res jsonb; j journals%rowtype; d stock_documents%rowtype; v_new uuid; l record; e expenses%rowtype; g grns%rowtype;
        b vendor_bills%rowtype; vp vendor_payments%rowtype;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reversal reason is required'; end if;
  case p_type
  when 'sales_invoice' then return void_invoice(p_id, p_reason);
  when 'receipt' then return reverse_receipt(p_id, p_reason);
  when 'journal' then
    select * into j from journals where id = p_id and org_id = auth_org_id() for update;
    perform require_permission('finance.post');
    perform require_branch(j.branch_id);
    if j.source_type <> 'manual' then raise exception 'Reverse the source document instead of its journal'; end if;
    v_new := gl_reverse(p_id, local_today(j.org_id), 'Reversal of ' || j.doc_no || ': ' || p_reason);
    return jsonb_build_object('status', 'reversed', 'journal_id', v_new);
  when 'stock_document' then
    select * into d from stock_documents where id = p_id and org_id = auth_org_id() for update;
    if d.doc_type <> 'adjustment' or d.status <> 'posted' then raise exception 'Only posted adjustments can be reversed here'; end if;
    if d.reversed_by_id is not null then raise exception 'Already reversed'; end if;
    insert into stock_documents(org_id, branch_id, doc_type, doc_date, reason_code, notes, reversal_of_id, created_by)
    values (d.org_id, d.branch_id, 'adjustment', local_today(d.org_id), d.reason_code, 'Reversal of ' || d.doc_no || ': ' || p_reason, d.id, auth.uid())
    returning id into v_new;
    insert into stock_document_lines(org_id, doc_id, line_no, product_id, from_bin_id, to_bin_id, adj_sign, qty, unit_cost, reason_code)
    select org_id, v_new, line_no, product_id, to_bin_id, from_bin_id, -adj_sign, qty, unit_cost, reason_code from stock_document_lines where doc_id = p_id;
    v_res := post_stock_document(v_new);
    if v_res ->> 'status' = 'posted' then update stock_documents set reversed_by_id = v_new where id = p_id; end if;
    return v_res;
  when 'expense' then
    select * into e from expenses where id = p_id and org_id = auth_org_id() for update;
    perform require_permission('expenses.approve');
    if e.status <> 'posted' or e.reversed_by_id is not null then raise exception 'Only posted, unreversed expenses can be reversed'; end if;
    v_new := gl_reverse(e.journal_id, local_today(e.org_id), 'Reversal of ' || e.doc_no || ': ' || p_reason);
    update expenses set reversed_by_id = e.id where id = p_id;
    return jsonb_build_object('status', 'reversed', 'journal_id', v_new);
  when 'vendor_bill' then
    select * into b from vendor_bills where id = p_id and org_id = auth_org_id() for update;
    perform require_permission('purchasing.approve');
    if b.status <> 'posted' or b.reversed_by_id is not null then raise exception 'Only posted bills can be reversed'; end if;
    if exists (select 1 from vendor_payment_allocations where bill_id = p_id and not is_reversed) then raise exception 'Reverse the payments on this bill first'; end if;
    perform begin_posting();
    v_new := gl_reverse(b.journal_id, local_today(b.org_id), 'Reversal of ' || b.doc_no || ': ' || p_reason);
    for l in select * from vendor_bill_lines where bill_id = p_id and grn_line_id is not null loop
      update grn_lines set billed_qty = billed_qty - l.qty where id = l.grn_line_id;
    end loop;
    update vendor_bills set reversed_by_id = b.id where id = p_id;
    return jsonb_build_object('status', 'reversed', 'journal_id', v_new);
  when 'vendor_payment' then
    select * into vp from vendor_payments where id = p_id and org_id = auth_org_id() for update;
    perform require_permission('purchasing.pay.approve');
    if vp.status <> 'posted' or vp.reversed_by_id is not null then raise exception 'Only posted payments can be reversed'; end if;
    v_new := gl_reverse(vp.journal_id, local_today(vp.org_id), 'Reversal of ' || vp.doc_no || ': ' || p_reason);
    update vendor_payment_allocations set is_reversed = true where payment_id = p_id;
    update vendor_payments set reversed_by_id = vp.id where id = p_id;
    update issued_cheques set status = 'cancelled', return_reason = p_reason where vendor_payment_id = p_id and status in ('issued', 'presented');
    return jsonb_build_object('status', 'reversed', 'journal_id', v_new);
  when 'grn' then
    select * into g from grns where id = p_id and org_id = auth_org_id() for update;
    perform require_permission('purchasing.approve');
    if g.status <> 'posted' or g.reversed_by_id is not null then raise exception 'Only posted GRNs can be reversed'; end if;
    if g.billed_value > 0 then raise exception 'This GRN has been billed; raise a debit note instead'; end if;
    perform begin_posting();
    for l in select gl.*, p.avg_cost from grn_lines gl join products p on p.id = gl.product_id where gl.grn_id = p_id loop
      perform stock_move(g.org_id, g.branch_id, l.product_id, l.bin_id, -l.qty, l.unit_cost, 'grn', 'grn', g.id, g.doc_no || '-R', l.id,
                         local_today(g.org_id), l.bin_id, null, 'Reversal: ' || p_reason, l.serials);
      if l.po_line_id is not null then update purchase_order_lines set received_qty = received_qty - l.qty where id = l.po_line_id; end if;
      delete from serial_register where grn_id = g.id and product_id = l.product_id and status = 'in_stock';
    end loop;
    v_new := gl_reverse(g.journal_id, local_today(g.org_id), 'Reversal of ' || g.doc_no || ': ' || p_reason);
    update grns set reversed_by_id = g.id where id = p_id;
    if g.po_id is not null then
      update purchase_orders set status = case when (select sum(received_qty) from purchase_order_lines where po_id = g.po_id) = 0 then 'sent'::po_status
                                               else 'partially_received'::po_status end where id = g.po_id;
    end if;
    return jsonb_build_object('status', 'reversed', 'journal_id', v_new);
  else
    raise exception 'Reversal of % is not supported', p_type;
  end case;
end $$;
