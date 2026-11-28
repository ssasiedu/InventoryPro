-- 0005_finance_core.sql
-- Chart of accounts, fiscal periods, journals, posting rules and the internal gl_post() routine.
set search_path to public, extensions;

create table accounts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  code text not null,
  name text not null,
  account_type account_type not null,
  sub_type text,
  parent_id uuid references accounts(id),
  is_cash_bank boolean not null default false,
  control_type text check (control_type in ('AR', 'AP', 'INVENTORY')),
  is_postable boolean not null default true,
  is_memo boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, code)
);
create index accounts_parent on accounts(parent_id);

alter table tax_rates add constraint tax_rates_output_acc_fk foreign key (output_account_id) references accounts(id);
alter table tax_rates add constraint tax_rates_input_acc_fk foreign key (input_account_id) references accounts(id);
alter table vendors add constraint vendors_default_acc_fk foreign key (default_account_id) references accounts(id);

-- Role → account map used by every auto-posting (editable under Settings → Posting rules).
create table posting_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  role text not null,      -- AR, AP, SALES, SALES_RETURNS, COGS, INVENTORY, INV_ADJ, GRNI, CUSTOMER_ADVANCES, ...
  account_id uuid not null references accounts(id),
  description text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (org_id, role)
);

create table fiscal_years (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  name text not null,
  start_date date not null,
  end_date date not null,
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (end_date > start_date)
);

create table fiscal_periods (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  fiscal_year_id uuid not null references fiscal_years(id) on delete cascade,
  name text not null,
  start_date date not null,
  end_date date not null,
  status text not null default 'open' check (status in ('open', 'soft_closed', 'locked')),
  closed_by uuid,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index fiscal_periods_lookup on fiscal_periods(org_id, start_date, end_date);

-- Cash, bank and MoMo accounts (each tied to a GL cash/bank account).
create table bank_accounts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid references branches(id),
  name text not null,
  kind text not null check (kind in ('cash', 'bank', 'momo', 'card_clearing', 'petty_cash')),
  bank_name text,
  account_no text,
  gl_account_id uuid not null references accounts(id),
  is_default_for text[] not null default '{}',     -- payment methods this is the default deposit account for
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index bank_accounts_branch on bank_accounts(branch_id);
create index bank_accounts_gl on bank_accounts(gl_account_id);

create table journals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references branches(id),
  doc_no text,
  doc_date date not null,
  period_id uuid references fiscal_periods(id),
  source_type text not null default 'manual',     -- manual, sales_invoice, receipt, grn, ...
  source_id uuid,
  source_no text,
  memo text,
  status doc_status not null default 'draft',
  is_recurring_template boolean not null default false,
  auto_reverse_on date,
  reversal_of_id uuid references journals(id),
  reversed_by_id uuid references journals(id),
  total_debit numeric(18,2) not null default 0,
  total_credit numeric(18,2) not null default 0,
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
create index journals_branch_date on journals(branch_id, doc_date);
create index journals_source on journals(source_type, source_id);
create index journals_status on journals(status);
create unique index journals_doc_no on journals(org_id, doc_no) where doc_no is not null;

create table journal_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  journal_id uuid not null references journals(id) on delete cascade,
  line_no integer not null default 1,
  account_id uuid not null references accounts(id),
  branch_id uuid not null references branches(id),
  debit numeric(18,2) not null default 0 check (debit >= 0),
  credit numeric(18,2) not null default 0 check (credit >= 0),
  customer_id uuid references customers(id),
  vendor_id uuid references vendors(id),
  memo text,
  doc_date date,
  created_at timestamptz not null default now(),
  created_by uuid,
  check (not (debit > 0 and credit > 0))
);
create index journal_lines_journal on journal_lines(journal_id);
create index journal_lines_account on journal_lines(account_id, doc_date);
create index journal_lines_branch_date on journal_lines(branch_id, doc_date);
create index journal_lines_customer on journal_lines(customer_id) where customer_id is not null;
create index journal_lines_vendor on journal_lines(vendor_id) where vendor_id is not null;

-- Balanced-journal check, deferred to commit so lines can be inserted one by one.
create or replace function trg_journal_balanced() returns trigger
language plpgsql as $$
declare v_id uuid; v_status doc_status; d numeric; c numeric; n integer;
begin
  if tg_table_name = 'journals' then v_id := new.id; else v_id := coalesce(new.journal_id, old.journal_id); end if;
  select status into v_status from journals where id = v_id;
  if v_status in ('validated', 'posted') then
    select coalesce(sum(debit), 0), coalesce(sum(credit), 0), count(*) into d, c, n from journal_lines where journal_id = v_id;
    if n < 2 or d <> c or d = 0 then
      raise exception 'Journal % is not balanced (debit %, credit %, lines %)', v_id, d, c, n using errcode = '23514';
    end if;
  end if;
  return null;
end $$;

create constraint trigger journal_lines_balanced after insert or update or delete on journal_lines
  deferrable initially deferred for each row execute function trg_journal_balanced();
create constraint trigger journals_balanced after insert or update of status on journals
  deferrable initially deferred for each row execute function trg_journal_balanced();

create trigger journals_immutable before update or delete on journals
  for each row execute function trg_block_posted_header('reversed_by_id', 'reversal_of_id');
create trigger journal_lines_immutable before update or delete on journal_lines
  for each row execute function trg_block_posted_lines('journals', 'journal_id');

-- ---------------------------------------------------------------- period control
create or replace function period_for(p_org uuid, p_date date) returns fiscal_periods
language sql stable as $$
  select * from fiscal_periods where org_id = p_org and p_date between start_date and end_date limit 1;
$$;

create or replace function assert_period_open(p_org uuid, p_date date) returns uuid
language plpgsql stable security definer set search_path = public, extensions as $$
declare p fiscal_periods%rowtype;
begin
  select * into p from fiscal_periods where org_id = p_org and p_date between start_date and end_date limit 1;
  if not found then
    raise exception 'No fiscal period covers %; create it under Finance → Periods', to_char(p_date, 'DD/MM/YYYY') using errcode = '55000';
  end if;
  if p.status = 'locked' then
    raise exception 'Period % is locked; posting is not allowed', p.name using errcode = '55000';
  end if;
  if p.status = 'soft_closed' and not has_permission('finance.post_closed_period') then
    raise exception 'Period % is soft-closed; only users with finance.post_closed_period may post', p.name using errcode = '55000';
  end if;
  return p.id;
end $$;

create or replace function account_for(p_org uuid, p_role text) returns uuid
language plpgsql stable security definer set search_path = public, extensions as $$
declare v uuid;
begin
  select account_id into v from posting_rules where org_id = p_org and role = p_role;
  if v is null then
    raise exception 'Posting rule % is not configured (Settings → Posting rules)', p_role using errcode = '55000';
  end if;
  return v;
end $$;

-- Internal: create and post a balanced journal from a jsonb array of lines:
-- [{"account_id":..,"debit":..,"credit":..,"customer_id":..,"vendor_id":..,"memo":..,"branch_id":..}]
-- Zero lines are skipped. Not exposed to API roles (revoked in 0017).
create or replace function gl_post(
  p_org uuid, p_branch uuid, p_date date, p_source_type text, p_source_id uuid, p_source_no text,
  p_memo text, p_lines jsonb
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid; v_period uuid; l jsonb; i integer := 0; d numeric := 0; c numeric := 0;
  v_debit numeric; v_credit numeric;
begin
  v_period := assert_period_open(p_org, p_date);
  insert into journals(org_id, branch_id, doc_date, period_id, source_type, source_id, source_no, memo, status)
  values (p_org, p_branch, p_date, v_period, p_source_type, p_source_id, p_source_no, p_memo, 'draft')
  returning id into v_id;

  for l in select * from jsonb_array_elements(p_lines) loop
    v_debit := round(coalesce((l ->> 'debit')::numeric, 0), 2);
    v_credit := round(coalesce((l ->> 'credit')::numeric, 0), 2);
    -- normalise negative amounts to the opposite side
    if v_debit < 0 then v_credit := v_credit - v_debit; v_debit := 0; end if;
    if v_credit < 0 then v_debit := v_debit - v_credit; v_credit := 0; end if;
    if v_debit = v_credit then continue; end if;
    if v_debit > 0 and v_credit > 0 then
      if v_debit > v_credit then v_debit := v_debit - v_credit; v_credit := 0;
      else v_credit := v_credit - v_debit; v_debit := 0; end if;
    end if;
    i := i + 1;
    insert into journal_lines(org_id, journal_id, line_no, account_id, branch_id, debit, credit, customer_id, vendor_id, memo, doc_date)
    values (p_org, v_id, i, (l ->> 'account_id')::uuid, coalesce((l ->> 'branch_id')::uuid, p_branch),
            v_debit, v_credit, (l ->> 'customer_id')::uuid, (l ->> 'vendor_id')::uuid, coalesce(l ->> 'memo', p_memo), p_date);
    d := d + v_debit; c := c + v_credit;
  end loop;

  if i = 0 then
    delete from journals where id = v_id;
    return null;
  end if;
  if d <> c then
    raise exception 'Auto-posting for % % is unbalanced (debit %, credit %)', p_source_type, p_source_no, d, c using errcode = '23514';
  end if;

  update journals set status = 'posted', doc_no = next_doc_number(p_org, p_branch, 'JV', p_date),
         total_debit = d, total_credit = c, posted_at = now(), posted_by = auth.uid()
   where id = v_id;
  return v_id;
end $$;

-- Reverse a posted journal (used by reverse_document and auto-reversing journals).
create or replace function gl_reverse(p_journal uuid, p_date date, p_memo text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare j journals%rowtype; v_new uuid;
begin
  select * into j from journals where id = p_journal for update;
  if j.status <> 'posted' then raise exception 'Only posted journals can be reversed'; end if;
  if j.reversed_by_id is not null then raise exception 'Journal % is already reversed', j.doc_no; end if;
  v_new := gl_post(j.org_id, j.branch_id, p_date, j.source_type || '_reversal', j.source_id, j.source_no,
    coalesce(p_memo, 'Reversal of ' || j.doc_no),
    (select jsonb_agg(jsonb_build_object('account_id', account_id, 'debit', credit, 'credit', debit,
       'customer_id', customer_id, 'vendor_id', vendor_id, 'branch_id', branch_id, 'memo', 'Reversal: ' || coalesce(memo, '')) order by line_no)
       from journal_lines where journal_id = p_journal));
  update journals set reversal_of_id = p_journal where id = v_new;
  update journals set reversed_by_id = v_new where id = p_journal;
  return v_new;
end $$;
