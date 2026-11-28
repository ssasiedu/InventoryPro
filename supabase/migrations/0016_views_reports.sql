-- 0016_views_reports.sql
-- Views (security_invoker, so RLS applies) and report functions (SECURITY INVOKER: RLS scopes every row to the
-- caller's org and branches). p_branch = null means "all branches I can see".
set search_path to public, extensions;

-- ---------------------------------------------------------------- core views
create or replace view v_stock_on_hand with (security_invoker = true) as
select sb.org_id, sb.branch_id, br.code as branch_code, w.id as warehouse_id, w.name as warehouse_name, b.id as bin_id, b.code as bin_code,
       b.bin_type, b.is_sellable, p.id as product_id, p.sku, p.name as product_name, p.category_id, c.name as category_name,
       sb.qty, sb.reserved_qty, sb.qty - sb.reserved_qty as available_qty, p.avg_cost, sb.value, sb.last_moved_at
from stock_balances sb
join bins b on b.id = sb.bin_id join warehouses w on w.id = b.warehouse_id join branches br on br.id = sb.branch_id
join products p on p.id = sb.product_id left join product_categories c on c.id = p.category_id
where sb.qty <> 0 or sb.reserved_qty <> 0;

create or replace view v_available_by_branch with (security_invoker = true) as
select sb.org_id, sb.branch_id, sb.product_id,
       sum(sb.qty) as on_hand,
       sum(sb.qty) filter (where b.is_sellable) as sellable_qty,
       sum(sb.reserved_qty) as reserved_qty,
       coalesce(sum(sb.qty - sb.reserved_qty) filter (where b.is_sellable), 0) as available_qty,
       sum(sb.value) as value
from stock_balances sb join bins b on b.id = sb.bin_id
where b.bin_type <> 'in_transit'
group by sb.org_id, sb.branch_id, sb.product_id;

-- Customer balance from documents (independent of the GL; the data-health check compares the two).
create or replace view v_customer_balances with (security_invoker = true) as
select c.id as customer_id, c.org_id, c.code, c.display_name, c.credit_limit, c.home_branch_id,
       coalesce(inv.open_total, 0) as invoices_open,
       coalesce(unalloc.amount, 0) as unallocated_credit,
       coalesce(inv.open_total, 0) - coalesce(unalloc.amount, 0) as balance,
       coalesce(inv.overdue, 0) as overdue,
       coalesce(adv.balance, 0) as advance_balance,
       coalesce(chq.pending, 0) as pending_cheques,
       c.credit_limit - (coalesce(inv.open_total, 0) - coalesce(unalloc.amount, 0)) as available_credit
from customers c
left join lateral (
  select sum(balance_due) as open_total, sum(balance_due) filter (where due_date < local_today(c.org_id)) as overdue
  from v_invoice_balances where customer_id = c.id) inv on true
left join lateral (
  select sum(r.amount - coalesce((select sum(amount) from receipt_allocations a where a.receipt_id = r.id and not a.is_reversed), 0)) as amount
  from receipts r where r.customer_id = c.id and r.status = 'posted' and r.receipt_type = 'payment' and r.reversed_by_id is null) unalloc on true
left join lateral (select sum(balance) as balance from v_customer_advances where customer_id = c.id) adv on true
left join lateral (select sum(amount) as pending from cheques where customer_id = c.id and status in ('received', 'deposited')) chq on true;

create or replace view v_customer_aging with (security_invoker = true) as
select b.org_id, b.branch_id, b.customer_id, c.display_name,
       sum(b.balance_due) filter (where b.due_date >= local_today(b.org_id)) as current,
       sum(b.balance_due) filter (where local_today(b.org_id) - b.due_date between 1 and 30) as d1_30,
       sum(b.balance_due) filter (where local_today(b.org_id) - b.due_date between 31 and 60) as d31_60,
       sum(b.balance_due) filter (where local_today(b.org_id) - b.due_date between 61 and 90) as d61_90,
       sum(b.balance_due) filter (where local_today(b.org_id) - b.due_date > 90) as d90_plus,
       sum(b.balance_due) as total
from v_invoice_balances b join customers c on c.id = b.customer_id
where b.balance_due > 0
group by b.org_id, b.branch_id, b.customer_id, c.display_name;

create or replace view v_vendor_aging with (security_invoker = true) as
select b.org_id, b.branch_id, b.vendor_id, v.name as vendor_name,
       sum(b.balance_due) filter (where b.due_date >= local_today(b.org_id)) as current,
       sum(b.balance_due) filter (where local_today(b.org_id) - b.due_date between 1 and 30) as d1_30,
       sum(b.balance_due) filter (where local_today(b.org_id) - b.due_date between 31 and 60) as d31_60,
       sum(b.balance_due) filter (where local_today(b.org_id) - b.due_date between 61 and 90) as d61_90,
       sum(b.balance_due) filter (where local_today(b.org_id) - b.due_date > 90) as d90_plus,
       sum(b.balance_due) as total
from v_bill_balances b join vendors v on v.id = b.vendor_id
where b.balance_due > 0
group by b.org_id, b.branch_id, b.vendor_id, v.name;

create or replace view v_daily_cash with (security_invoker = true) as
select r.org_id, r.branch_id, r.doc_date,
       case when r.receipt_type = 'advance' then 'advance' when r.method = 'cheque' then 'cleared_cheque' else r.method::text end as method,
       r.till_session_id, r.created_by as cashier_id,
       count(*) as receipts, sum(r.amount) as amount
from receipts r
where r.status = 'posted' and r.receipt_type in ('payment', 'advance') and r.reversed_by_id is null
group by 1, 2, 3, 4, 5, 6;

create or replace view v_sales_profitability with (security_invoker = true) as
select i.org_id, i.branch_id, i.doc_date, i.id as invoice_id, i.doc_no, i.customer_id, i.price_tier_id, i.sales_rep_id,
       l.product_id, p.category_id, l.qty, l.taxable as revenue,
       round(l.qty * coalesce(l.unit_cost, 0), 2) as cogs,
       l.taxable - round(l.qty * coalesce(l.unit_cost, 0), 2) as gross_profit
from sales_invoices i join sales_invoice_lines l on l.invoice_id = i.id left join products p on p.id = l.product_id
where i.status = 'posted' and i.voided_at is null and i.doc_no not like '%OPN%';

create or replace view v_upcoming_payments with (security_invoker = true) as
select 'cheque'::text as kind, ch.id, ch.org_id, ch.branch_id, ch.customer_id, c.display_name, ch.cheque_no as ref, ch.amount, ch.clearing_due_on as due_on,
       case when ch.clearing_due_on < local_today(ch.org_id) then 'overdue' when ch.clearing_due_on = local_today(ch.org_id) then 'today'
            when ch.clearing_due_on <= local_today(ch.org_id) + 7 then 'next_7' when ch.clearing_due_on <= local_today(ch.org_id) + 14 then 'next_14' else 'later' end as bucket,
       ch.status::text as status, ch.drawer_bank as detail
from cheques ch join customers c on c.id = ch.customer_id where ch.status in ('received', 'deposited')
union all
select 'invoice', b.invoice_id, b.org_id, b.branch_id, b.customer_id, c.display_name, b.doc_no, b.balance_due, b.due_date,
       case when b.due_date < local_today(b.org_id) then 'overdue' when b.due_date <= local_today(b.org_id) + 7 then 'this_week'
            when b.due_date <= local_today(b.org_id) + 30 then 'next_30' else 'later' end,
       'open', c.phone
from v_invoice_balances b join customers c on c.id = b.customer_id where b.balance_due > 0 and b.voided_at is null;

create or replace view v_trial_balance with (security_invoker = true) as
select a.org_id, jl.branch_id, a.id as account_id, a.code, a.name, a.account_type,
       sum(jl.debit) as debit, sum(jl.credit) as credit, sum(jl.debit - jl.credit) as balance
from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted' join accounts a on a.id = jl.account_id
group by a.org_id, jl.branch_id, a.id, a.code, a.name, a.account_type;

create or replace view v_invoice_register with (security_invoker = true) as
select i.id, i.org_id, i.branch_id, br.code as branch_code, i.doc_no, i.doc_date, i.due_date, i.status, i.customer_id, c.display_name as customer_name,
       t.name as tier_name, i.subtotal, i.invoice_discount + i.line_discount_total as discount, i.taxable_total, i.tax_total, i.grand_total,
       coalesce(b.balance_due, case when i.status = 'posted' then 0 else i.grand_total end) as balance_due, i.is_pos, i.voided_at,
       pr.full_name as sales_rep, i.created_at
from sales_invoices i join customers c on c.id = i.customer_id join branches br on br.id = i.branch_id
left join price_tiers t on t.id = i.price_tier_id left join profiles pr on pr.id = i.sales_rep_id
left join v_invoice_balances b on b.invoice_id = i.id;

create or replace view v_product_list with (security_invoker = true) as
select p.*, c.name as category_name, u.code as unit_code,
       (select price from product_prices pp join price_tiers t on t.id = pp.price_tier_id where pp.product_id = p.id and t.code = 'GENERAL') as general_price,
       (select coalesce(sum(qty), 0) from stock_balances sb where sb.product_id = p.id) as total_on_hand
from products p left join product_categories c on c.id = p.category_id left join units u on u.id = p.unit_id;

-- ---------------------------------------------------------------- sales reports
create or replace function rpt_sales_daily(p_branch uuid, p_from date, p_to date)
returns table (doc_date date, branch_id uuid, invoices bigint, gross numeric, discounts numeric, taxable numeric, tax numeric, total numeric,
               cogs numeric, gross_profit numeric, gp_pct numeric, avg_basket numeric)
language sql stable as $$
  select i.doc_date, i.branch_id, count(*), sum(i.subtotal + i.line_discount_total), sum(i.invoice_discount + i.line_discount_total),
         sum(i.taxable_total), sum(i.tax_total), sum(i.grand_total), sum(i.cogs_total), sum(i.taxable_total - i.cogs_total),
         round(case when sum(i.taxable_total) = 0 then 0 else sum(i.taxable_total - i.cogs_total) / sum(i.taxable_total) * 100 end, 2),
         round(avg(i.grand_total), 2)
  from sales_invoices i
  where i.status = 'posted' and i.voided_at is null and i.doc_date between p_from and p_to and (p_branch is null or i.branch_id = p_branch)
    and coalesce(i.doc_no, '') not like '%-OPN-%'
    and (not has_permission('reports.own_sales_only') or has_permission('reports.sales') or i.sales_rep_id = auth.uid() or i.created_by = auth.uid())
  group by i.doc_date, i.branch_id order by i.doc_date;
$$;

-- p_dim: product | category | customer | sales_rep | tier | branch | invoice | day
create or replace function rpt_sales_by(p_dim text, p_branch uuid, p_from date, p_to date)
returns table (key text, label text, qty numeric, revenue numeric, cogs numeric, gross_profit numeric, gp_pct numeric, invoices bigint)
language sql stable as $$
  select k.key, k.label, sum(s.qty), sum(s.revenue), sum(s.cogs), sum(s.gross_profit),
         round(case when sum(s.revenue) = 0 then 0 else sum(s.gross_profit) / sum(s.revenue) * 100 end, 2), count(distinct s.invoice_id)
  from v_sales_profitability s
  cross join lateral (
    select case p_dim
             when 'product' then s.product_id::text when 'category' then s.category_id::text when 'customer' then s.customer_id::text
             when 'sales_rep' then s.sales_rep_id::text when 'tier' then s.price_tier_id::text when 'branch' then s.branch_id::text
             when 'invoice' then s.invoice_id::text else s.doc_date::text end as key,
           case p_dim
             when 'product' then coalesce((select sku || ' – ' || name from products where id = s.product_id), 'Services / other')
             when 'category' then coalesce((select name from product_categories where id = s.category_id), 'Uncategorised')
             when 'customer' then (select display_name from customers where id = s.customer_id)
             when 'sales_rep' then coalesce((select full_name from profiles where id = s.sales_rep_id), '—')
             when 'tier' then (select name from price_tiers where id = s.price_tier_id)
             when 'branch' then (select name from branches where id = s.branch_id)
             when 'invoice' then s.doc_no
             else to_char(s.doc_date, 'DD/MM/YYYY') end as label
  ) k
  where s.doc_date between p_from and p_to and (p_branch is null or s.branch_id = p_branch)
    and (not has_permission('reports.own_sales_only') or has_permission('reports.sales') or s.sales_rep_id = auth.uid())
  group by k.key, k.label order by sum(s.revenue) desc nulls last;
$$;

create or replace function rpt_discounts(p_branch uuid, p_from date, p_to date)
returns table (invoice_id uuid, doc_no text, doc_date date, branch_id uuid, cashier text, customer text, tier text, is_walk_in boolean,
               subtotal_before numeric, discount numeric, discount_pct numeric, limit_pct numeric, override_method text, override_by text, within_cashier_rule boolean)
language sql stable as $$
  select i.id, i.doc_no, i.doc_date, i.branch_id, pr.full_name, c.display_name, t.name, c.is_walk_in,
         i.subtotal + i.line_discount_total, i.invoice_discount + i.line_discount_total,
         round((i.invoice_discount + i.line_discount_total) / nullif(i.subtotal + i.line_discount_total, 0) * 100, 2),
         o.limit_pct, o.method, ap.full_name,
         (c.is_walk_in or t.code = 'GENERAL') and (i.invoice_discount + i.line_discount_total)
            <= round((i.subtotal + i.line_discount_total) * setting_num(i.org_id, 'cashier_discount_pct', 3) / 100, 2)
  from sales_invoices i join customers c on c.id = i.customer_id left join price_tiers t on t.id = i.price_tier_id
  left join profiles pr on pr.id = i.posted_by
  left join lateral (select * from discount_overrides d where d.invoice_id = i.id order by created_at desc limit 1) o on true
  left join profiles ap on ap.id = o.approved_by
  where i.status = 'posted' and (i.invoice_discount + i.line_discount_total) > 0 and i.doc_date between p_from and p_to
    and (p_branch is null or i.branch_id = p_branch)
  order by i.doc_date desc, i.doc_no;
$$;

create or replace function rpt_proforma_conversion(p_branch uuid, p_from date, p_to date)
returns table (branch_id uuid, issued bigint, accepted bigint, declined bigint, converted bigint, conversion_pct numeric, issued_value numeric, converted_value numeric)
language sql stable as $$
  select branch_id, count(*) filter (where status <> 'draft' and status <> 'cancelled'), count(*) filter (where response = 'accepted'),
         count(*) filter (where response = 'declined'), count(*) filter (where converted_invoice_id is not null),
         round(count(*) filter (where converted_invoice_id is not null) * 100.0 / nullif(count(*) filter (where status not in ('draft', 'cancelled')), 0), 2),
         sum(grand_total) filter (where status not in ('draft', 'cancelled')), sum(grand_total) filter (where converted_invoice_id is not null)
  from proformas where doc_date between p_from and p_to and (p_branch is null or branch_id = p_branch)
  group by branch_id;
$$;

-- Daily cash report: per day, branch, cashier and till, by method, with Z-report expected vs counted.
create or replace function rpt_daily_cash(p_branch uuid, p_from date, p_to date)
returns table (doc_date date, branch_id uuid, cashier text, till_session_id uuid, till_no text, cash numeric, momo numeric, card numeric, bank_transfer numeric,
               cleared_cheques numeric, advances numeric, total numeric, expected_cash numeric, counted_cash numeric, variance numeric)
language sql stable as $$
  select d.doc_date, d.branch_id, pr.full_name, d.till_session_id, ts.doc_no,
         coalesce(sum(d.amount) filter (where d.method = 'cash'), 0), coalesce(sum(d.amount) filter (where d.method = 'momo'), 0),
         coalesce(sum(d.amount) filter (where d.method = 'card'), 0), coalesce(sum(d.amount) filter (where d.method = 'bank_transfer'), 0),
         coalesce(sum(d.amount) filter (where d.method = 'cleared_cheque'), 0), coalesce(sum(d.amount) filter (where d.method = 'advance'), 0),
         coalesce(sum(d.amount), 0), ts.expected_cash, ts.counted_cash, ts.variance
  from v_daily_cash d left join profiles pr on pr.id = d.cashier_id left join till_sessions ts on ts.id = d.till_session_id
  where d.doc_date between p_from and p_to and (p_branch is null or d.branch_id = p_branch)
  group by d.doc_date, d.branch_id, pr.full_name, d.till_session_id, ts.doc_no, ts.expected_cash, ts.counted_cash, ts.variance
  order by d.doc_date, d.branch_id, pr.full_name;
$$;

-- ---------------------------------------------------------------- receivables
create or replace function rpt_customer_statement(p_customer uuid, p_from date, p_to date, p_branch uuid default null)
returns table (line_date date, doc_type text, doc_no text, description text, debit numeric, credit numeric, balance numeric)
language sql stable as $$
  with lines as (
    select jl.doc_date, j.source_type, coalesce(j.source_no, j.doc_no) as doc_no, coalesce(jl.memo, j.memo) as memo, jl.debit, jl.credit, jl.created_at, jl.id
    from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted' join accounts a on a.id = jl.account_id and a.control_type = 'AR'
    where jl.customer_id = p_customer and (p_branch is null or jl.branch_id = p_branch)
  ),
  opening as (select coalesce(sum(debit - credit), 0) as bal from lines where doc_date < p_from)
  select p_from, 'opening', null, 'Opening balance', null::numeric, null::numeric, (select bal from opening)
  union all
  select * from (
    select l.doc_date, l.source_type, l.doc_no, l.memo, nullif(l.debit, 0), nullif(l.credit, 0),
           (select bal from opening) + sum(l.debit - l.credit) over (order by l.doc_date, l.created_at, l.id)
    from lines l where l.doc_date between p_from and p_to order by l.doc_date, l.created_at, l.id
  ) x;
$$;

-- Detailed statement: each invoice with its payments/allocations and remaining balance.
create or replace function rpt_customer_statement_detailed(p_customer uuid, p_from date, p_to date)
returns table (invoice_id uuid, doc_no text, doc_date date, due_date date, grand_total numeric, allocations jsonb, paid numeric, balance_due numeric, days_overdue integer)
language sql stable as $$
  select b.invoice_id, b.doc_no, b.doc_date, b.due_date, b.grand_total,
         coalesce((select jsonb_agg(jsonb_build_object('date', a.allocated_on, 'amount', a.amount,
                     'doc_no', coalesce(r.doc_no, cn.doc_no), 'type', case when a.credit_note_id is not null then 'credit_note' when a.is_advance_application then 'advance' else coalesce(r.method::text, 'receipt') end)
                     order by a.allocated_on, a.created_at)
                   from receipt_allocations a left join receipts r on r.id = a.receipt_id left join credit_notes cn on cn.id = a.credit_note_id
                   where a.invoice_id = b.invoice_id and not a.is_reversed), '[]'::jsonb),
         b.paid + b.credited, b.balance_due, b.days_overdue
  from v_invoice_balances b
  where b.customer_id = p_customer and (b.doc_date between p_from and p_to or b.balance_due > 0)
  order by b.doc_date, b.doc_no;
$$;

create or replace function rpt_invoice_aging(p_branch uuid)
returns table (invoice_id uuid, doc_no text, customer text, doc_date date, due_date date, days_overdue integer, bucket text, balance_due numeric)
language sql stable as $$
  select b.invoice_id, b.doc_no, c.display_name, b.doc_date, b.due_date, b.days_overdue,
         case when b.days_overdue = 0 then 'Current' when b.days_overdue <= 30 then '1–30' when b.days_overdue <= 60 then '31–60'
              when b.days_overdue <= 90 then '61–90' else '90+' end, b.balance_due
  from v_invoice_balances b join customers c on c.id = b.customer_id
  where b.balance_due > 0 and (p_branch is null or b.branch_id = p_branch) order by b.days_overdue desc, b.balance_due desc;
$$;

create or replace function rpt_credit_utilisation(p_branch uuid default null)
returns table (customer_id uuid, code text, customer text, credit_limit numeric, balance numeric, available numeric, utilisation_pct numeric, overdue numeric)
language sql stable as $$
  select v.customer_id, v.code, v.display_name, v.credit_limit, v.balance, v.available_credit,
         round(v.balance / nullif(v.credit_limit, 0) * 100, 2), v.overdue
  from v_customer_balances v where v.credit_limit > 0 and (p_branch is null or v.home_branch_id = p_branch)
  order by v.balance / nullif(v.credit_limit, 0) desc nulls last;
$$;

create or replace function rpt_collections_forecast(p_branch uuid, p_weeks integer default 8)
returns table (week_start date, invoices_due numeric, cheques_clearing numeric, total numeric)
language sql stable as $$
  with w as (select generate_series(date_trunc('week', current_date)::date, (date_trunc('week', current_date) + (p_weeks - 1) * interval '1 week')::date, interval '1 week')::date as ws)
  select w.ws,
         coalesce((select sum(balance_due) from v_invoice_balances b where b.balance_due > 0 and (p_branch is null or b.branch_id = p_branch)
                   and greatest(b.due_date, current_date) between w.ws and w.ws + 6), 0),
         coalesce((select sum(amount) from cheques c where c.status in ('received', 'deposited') and (p_branch is null or c.branch_id = p_branch)
                   and greatest(c.clearing_due_on, current_date) between w.ws and w.ws + 6), 0),
         0::numeric
  from w;
$$;

-- ---------------------------------------------------------------- payables
create or replace function rpt_vendor_statement(p_vendor uuid, p_from date, p_to date)
returns table (line_date date, doc_type text, doc_no text, description text, debit numeric, credit numeric, balance numeric)
language sql stable as $$
  with lines as (
    select jl.doc_date, j.source_type, coalesce(j.source_no, j.doc_no) as doc_no, coalesce(jl.memo, j.memo) as memo, jl.debit, jl.credit, jl.created_at, jl.id
    from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted' join accounts a on a.id = jl.account_id and a.control_type = 'AP'
    where jl.vendor_id = p_vendor
  ), opening as (select coalesce(sum(credit - debit), 0) as bal from lines where doc_date < p_from)
  select p_from, 'opening', null, 'Opening balance', null::numeric, null::numeric, (select bal from opening)
  union all
  select * from (select l.doc_date, l.source_type, l.doc_no, l.memo, nullif(l.debit, 0), nullif(l.credit, 0),
                        (select bal from opening) + sum(l.credit - l.debit) over (order by l.doc_date, l.created_at, l.id)
                 from lines l where l.doc_date between p_from and p_to order by l.doc_date, l.created_at, l.id) x;
$$;

create or replace function rpt_payment_schedule(p_branch uuid)
returns table (week_start date, vendor text, bill_no text, due_date date, balance_due numeric)
language sql stable as $$
  select date_trunc('week', greatest(b.due_date, current_date))::date, v.name, coalesce(b.vendor_bill_no, b.doc_no), b.due_date, b.balance_due
  from v_bill_balances b join vendors v on v.id = b.vendor_id
  where b.balance_due > 0 and (p_branch is null or b.branch_id = p_branch) order by b.due_date;
$$;

-- p_dim: vendor | product | branch | category
create or replace function rpt_purchase_analysis(p_dim text, p_branch uuid, p_from date, p_to date)
returns table (key text, label text, qty numeric, value numeric, grns bigint)
language sql stable as $$
  select case p_dim when 'vendor' then g.vendor_id::text when 'product' then l.product_id::text when 'branch' then g.branch_id::text else p.category_id::text end,
         case p_dim when 'vendor' then (select name from vendors where id = g.vendor_id) when 'product' then p.sku || ' – ' || p.name
              when 'branch' then (select name from branches where id = g.branch_id) else coalesce((select name from product_categories where id = p.category_id), 'Uncategorised') end,
         sum(l.qty), sum(round(l.qty * l.unit_cost, 2)), count(distinct g.id)
  from grns g join grn_lines l on l.grn_id = g.id join products p on p.id = l.product_id
  where g.status = 'posted' and g.doc_date between p_from and p_to and (p_branch is null or g.branch_id = p_branch)
  group by 1, 2 order by 4 desc;
$$;

create or replace function rpt_grni(p_branch uuid)
returns table (grn_id uuid, doc_no text, doc_date date, vendor text, total_value numeric, billed_value numeric, unbilled numeric, age_days integer)
language sql stable as $$
  select g.id, g.doc_no, g.doc_date, v.name, g.total_value, g.billed_value, g.total_value - g.billed_value, current_date - g.doc_date
  from grns g join vendors v on v.id = g.vendor_id
  where g.status = 'posted' and g.reversed_by_id is null and g.total_value > g.billed_value and (p_branch is null or g.branch_id = p_branch)
  order by g.doc_date;
$$;

-- ---------------------------------------------------------------- inventory
create or replace function rpt_stock_valuation(p_branch uuid, p_group text default 'product')
returns table (key text, label text, qty numeric, value numeric, avg_cost numeric)
language sql stable as $$
  select case p_group when 'category' then coalesce(s.category_id::text, '-') when 'bin' then s.bin_id::text when 'warehouse' then s.warehouse_id::text
              when 'branch' then s.branch_id::text else s.product_id::text end,
         case p_group when 'category' then coalesce(s.category_name, 'Uncategorised') when 'bin' then s.branch_code || ' / ' || s.bin_code
              when 'warehouse' then s.branch_code || ' / ' || s.warehouse_name when 'branch' then s.branch_code else s.sku || ' – ' || s.product_name end,
         sum(s.qty), sum(s.value), round(sum(s.value) / nullif(sum(s.qty), 0), 4)
  from v_stock_on_hand s where (p_branch is null or s.branch_id = p_branch) and s.bin_type <> 'in_transit'
  group by 1, 2 order by 4 desc;
$$;

create or replace function rpt_stock_movement(p_branch uuid, p_from date, p_to date)
returns table (product_id uuid, sku text, product text, opening_qty numeric, in_grn numeric, in_transfer numeric, in_adjust numeric, in_return numeric,
               out_sale numeric, out_transfer numeric, out_adjust numeric, out_vendor_return numeric, closing_qty numeric, closing_value numeric)
language sql stable as $$
  select p.id, p.sku, p.name,
         coalesce(sum(l.qty_in - l.qty_out) filter (where l.doc_date < p_from), 0),
         coalesce(sum(l.qty_in) filter (where l.doc_date between p_from and p_to and l.move = 'grn'), 0),
         coalesce(sum(l.qty_in) filter (where l.doc_date between p_from and p_to and l.move in ('transfer_in', 'in_transit')), 0),
         coalesce(sum(l.qty_in) filter (where l.doc_date between p_from and p_to and l.move in ('positive_adj', 'count')), 0),
         coalesce(sum(l.qty_in) filter (where l.doc_date between p_from and p_to and l.move = 'return'), 0),
         coalesce(sum(l.qty_out) filter (where l.doc_date between p_from and p_to and l.move = 'sale'), 0),
         coalesce(sum(l.qty_out) filter (where l.doc_date between p_from and p_to and l.move in ('transfer_out', 'in_transit')), 0),
         coalesce(sum(l.qty_out) filter (where l.doc_date between p_from and p_to and l.move in ('negative_adj', 'count', 'grn')), 0),
         coalesce(sum(l.qty_out) filter (where l.doc_date between p_from and p_to and l.move = 'vendor_return'), 0),
         coalesce(sum(l.qty_in - l.qty_out) filter (where l.doc_date <= p_to), 0),
         coalesce(sum(l.value) filter (where l.doc_date <= p_to), 0)
  from stock_ledger l join products p on p.id = l.product_id
  where (p_branch is null or l.branch_id = p_branch)
  group by p.id, p.sku, p.name order by p.sku;
$$;

create or replace function rpt_stock_card(p_product uuid, p_branch uuid, p_from date, p_to date, p_bin uuid default null)
returns table (id bigint, moved_at timestamptz, doc_date date, branch_code text, bin_code text, bin_from text, bin_to text, move text, qty_in numeric, qty_out numeric,
               unit_cost numeric, value numeric, running_qty numeric, running_value numeric, doc_type text, doc_id uuid, doc_no text, user_name text, notes text)
language sql stable as $$
  select l.id, l.moved_at, l.doc_date, br.code, b.code, bf.code, bt.code, l.move::text, l.qty_in, l.qty_out, l.unit_cost, l.value, l.running_qty, l.running_value,
         l.doc_type, l.doc_id, l.doc_no, pr.full_name, l.notes
  from stock_ledger l join bins b on b.id = l.bin_id join branches br on br.id = l.branch_id
  left join bins bf on bf.id = l.bin_from_id left join bins bt on bt.id = l.bin_to_id left join profiles pr on pr.id = l.user_id
  where l.product_id = p_product and (p_branch is null or l.branch_id = p_branch) and (p_bin is null or l.bin_id = p_bin)
    and l.doc_date between p_from and p_to
  order by l.id;
$$;

create or replace function rpt_transfers_open(p_branch uuid)
returns table (id uuid, doc_no text, doc_date date, from_branch text, to_branch text, stage text, dispatched_at timestamptz, lines bigint, qty numeric,
               value numeric, received_qty numeric, discrepancy_qty numeric)
language sql stable as $$
  select d.id, d.doc_no, d.doc_date, fb.name, tb.name, d.transfer_stage::text, d.dispatched_at, count(l.id), sum(l.qty), d.total_value,
         sum(l.received_qty), sum(l.damaged_qty + l.short_qty)
  from stock_documents d join branches fb on fb.id = d.branch_id join branches tb on tb.id = d.dest_branch_id
  join stock_document_lines l on l.doc_id = d.id
  where d.doc_type = 'branch_transfer' and d.transfer_stage in ('validated', 'dispatched', 'partially_received')
    and (p_branch is null or d.branch_id = p_branch or d.dest_branch_id = p_branch)
  group by d.id, fb.name, tb.name order by d.doc_date;
$$;

create or replace function rpt_adjustments(p_branch uuid, p_from date, p_to date)
returns table (reason text, user_name text, documents bigint, qty_in numeric, qty_out numeric, value numeric)
language sql stable as $$
  select coalesce(l.notes, 'unspecified'), pr.full_name, count(distinct l.doc_id), sum(l.qty_in), sum(l.qty_out), sum(l.value)
  from stock_ledger l left join profiles pr on pr.id = l.user_id
  where l.move in ('positive_adj', 'negative_adj') and l.doc_date between p_from and p_to and (p_branch is null or l.branch_id = p_branch)
  group by 1, 2 order by 6;
$$;

create or replace function rpt_below_reorder(p_branch uuid)
returns table (product_id uuid, sku text, product text, branch_id uuid, available numeric, reorder_level numeric, reorder_qty numeric, suggested_qty numeric, last_cost numeric)
language sql stable as $$
  select p.id, p.sku, p.name, br.id, coalesce(a.available_qty, 0),
         coalesce(rl.reorder_level, p.default_reorder_level), coalesce(rl.reorder_qty, p.default_reorder_qty),
         greatest(coalesce(rl.reorder_qty, p.default_reorder_qty), coalesce(rl.reorder_level, p.default_reorder_level) - coalesce(a.available_qty, 0)),
         coalesce(p.last_cost, p.avg_cost)
  from products p cross join branches br
  left join product_reorder_levels rl on rl.product_id = p.id and rl.branch_id = br.id
  left join v_available_by_branch a on a.product_id = p.id and a.branch_id = br.id
  where p.is_active and not p.is_service and br.org_id = p.org_id and (p_branch is null or br.id = p_branch) and can_access_branch(br.id)
    and coalesce(rl.reorder_level, p.default_reorder_level) > 0
    and coalesce(a.available_qty, 0) < coalesce(rl.reorder_level, p.default_reorder_level)
  order by p.sku;
$$;

create or replace function rpt_slow_moving(p_branch uuid, p_days integer default 90)
returns table (product_id uuid, sku text, product text, on_hand numeric, value numeric, last_sale date, days_since_sale integer, dead boolean)
language sql stable as $$
  select p.id, p.sku, p.name, sum(sb.qty), sum(sb.value), ls.last_sale, current_date - ls.last_sale, ls.last_sale is null
  from products p join stock_balances sb on sb.product_id = p.id and sb.qty > 0 and (p_branch is null or sb.branch_id = p_branch)
  left join lateral (select max(doc_date) as last_sale from stock_ledger l where l.product_id = p.id and l.move = 'sale'
                     and (p_branch is null or l.branch_id = p_branch)) ls on true
  where ls.last_sale is null or ls.last_sale < current_date - p_days
  group by p.id, p.sku, p.name, ls.last_sale order by sum(sb.value) desc;
$$;

create or replace function rpt_abc_analysis(p_branch uuid, p_from date, p_to date)
returns table (product_id uuid, sku text, product text, revenue numeric, share_pct numeric, cumulative_pct numeric, abc_class text)
language sql stable as $$
  with s as (select product_id, sum(revenue) as revenue from v_sales_profitability
             where product_id is not null and doc_date between p_from and p_to and (p_branch is null or branch_id = p_branch) group by product_id),
       t as (select sum(revenue) as total from s),
       r as (select s.*, sum(s.revenue) over (order by s.revenue desc, s.product_id) as cum from s)
  select r.product_id, p.sku, p.name, r.revenue, round(r.revenue / nullif(t.total, 0) * 100, 2), round(r.cum / nullif(t.total, 0) * 100, 2),
         case when r.cum - r.revenue < 0.8 * t.total then 'A' when r.cum - r.revenue < 0.95 * t.total then 'B' else 'C' end
  from r cross join t join products p on p.id = r.product_id order by r.revenue desc;
$$;

create or replace function rpt_inventory_turnover(p_branch uuid, p_from date, p_to date)
returns table (product_id uuid, sku text, product text, cogs numeric, opening_value numeric, closing_value numeric, avg_inventory numeric, turnover numeric, days_of_stock numeric)
language sql stable as $$
  with v as (
    select l.product_id,
           coalesce(sum(l.value) filter (where l.doc_date < p_from), 0) as opening,
           coalesce(sum(l.value) filter (where l.doc_date <= p_to), 0) as closing,
           coalesce(-sum(l.value) filter (where l.move = 'sale' and l.doc_date between p_from and p_to), 0) as cogs
    from stock_ledger l where (p_branch is null or l.branch_id = p_branch) group by l.product_id)
  select v.product_id, p.sku, p.name, v.cogs, v.opening, v.closing, round((v.opening + v.closing) / 2, 2),
         round(v.cogs / nullif((v.opening + v.closing) / 2, 0), 2),
         round(((v.opening + v.closing) / 2) / nullif(v.cogs / greatest(p_to - p_from + 1, 1), 0), 1)
  from v join products p on p.id = v.product_id order by 8 desc nulls last;
$$;

-- ---------------------------------------------------------------- finance
create or replace function rpt_trial_balance(p_branch uuid, p_from date, p_to date)
returns table (account_id uuid, code text, name text, account_type account_type, opening numeric, debit numeric, credit numeric, closing numeric)
language sql stable as $$
  select a.id, a.code, a.name, a.account_type,
         coalesce(sum(jl.debit - jl.credit) filter (where jl.doc_date < p_from and a.account_type in ('asset', 'liability', 'equity')), 0),
         coalesce(sum(jl.debit) filter (where jl.doc_date between p_from and p_to), 0),
         coalesce(sum(jl.credit) filter (where jl.doc_date between p_from and p_to), 0),
         coalesce(sum(jl.debit - jl.credit) filter (where jl.doc_date <= p_to and (a.account_type in ('asset', 'liability', 'equity') or jl.doc_date >= p_from)), 0)
  from accounts a
  left join journal_lines jl on jl.account_id = a.id and (p_branch is null or jl.branch_id = p_branch)
       and exists (select 1 from journals j where j.id = jl.journal_id and j.status = 'posted')
  where not a.is_memo
  group by a.id, a.code, a.name, a.account_type
  having coalesce(sum(jl.debit), 0) <> 0 or coalesce(sum(jl.credit), 0) <> 0
  order by a.code;
$$;

create or replace function rpt_profit_and_loss(p_branch uuid, p_from date, p_to date, p_cmp_from date default null, p_cmp_to date default null)
returns table (section text, account_id uuid, code text, name text, amount numeric, compare_amount numeric, pct_of_sales numeric)
language sql stable as $$
  with x as (
    select a.id, a.code, a.name, a.account_type,
           coalesce(sum(case when a.account_type = 'income' then jl.credit - jl.debit else jl.debit - jl.credit end) filter (where jl.doc_date between p_from and p_to), 0) as amt,
           coalesce(sum(case when a.account_type = 'income' then jl.credit - jl.debit else jl.debit - jl.credit end) filter (where jl.doc_date between p_cmp_from and p_cmp_to), 0) as cmp
    from accounts a join journal_lines jl on jl.account_id = a.id and (p_branch is null or jl.branch_id = p_branch)
    join journals j on j.id = jl.journal_id and j.status = 'posted'
    where a.account_type in ('income', 'cost_of_sales', 'expense')
    group by a.id, a.code, a.name, a.account_type),
  sales as (select sum(amt) as s from x where account_type = 'income')
  select case x.account_type when 'income' then '1 Revenue' when 'cost_of_sales' then '2 Cost of sales' else '3 Expenses' end,
         x.id, x.code, x.name, x.amt, x.cmp, round(x.amt / nullif((select s from sales), 0) * 100, 2)
  from x where x.amt <> 0 or x.cmp <> 0 order by 1, x.code;
$$;

create or replace function rpt_balance_sheet(p_branch uuid, p_as_of date)
returns table (section text, account_id uuid, code text, name text, amount numeric)
language sql stable as $$
  with b as (
    select a.id, a.code, a.name, a.account_type, sum(jl.debit - jl.credit) as bal
    from accounts a join journal_lines jl on jl.account_id = a.id and (p_branch is null or jl.branch_id = p_branch) and jl.doc_date <= p_as_of
    join journals j on j.id = jl.journal_id and j.status = 'posted'
    where not a.is_memo group by a.id, a.code, a.name, a.account_type)
  select case account_type when 'asset' then '1 Assets' when 'liability' then '2 Liabilities' else '3 Equity' end, id, code, name,
         case when account_type = 'asset' then bal else -bal end
  from b where account_type in ('asset', 'liability', 'equity') and bal <> 0
  union all
  select '3 Equity', null, '9999', 'Current earnings (profit to date)', coalesce(-sum(bal), 0)
  from b where account_type in ('income', 'cost_of_sales', 'expense')
  order by 1, 3;
$$;

create or replace function rpt_general_ledger(p_account uuid, p_branch uuid, p_from date, p_to date)
returns table (line_date date, journal_no text, source_type text, source_no text, memo text, branch_code text, debit numeric, credit numeric, balance numeric, journal_id uuid, source_id uuid)
language sql stable as $$
  with l as (
    select jl.*, j.doc_no as jno, j.source_type, j.source_no, j.source_id, br.code as bcode
    from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted' join branches br on br.id = jl.branch_id
    where jl.account_id = p_account and (p_branch is null or jl.branch_id = p_branch)),
  o as (select coalesce(sum(debit - credit), 0) as bal from l where doc_date < p_from)
  select p_from, null, 'opening', null, 'Opening balance', null, null::numeric, null::numeric, (select bal from o), null::uuid, null::uuid
  union all
  select * from (select l.doc_date, l.jno, l.source_type, l.source_no, l.memo, l.bcode, l.debit, l.credit,
                        (select bal from o) + sum(l.debit - l.credit) over (order by l.doc_date, l.created_at, l.id), l.journal_id, l.source_id
                 from l where l.doc_date between p_from and p_to order by l.doc_date, l.created_at, l.id) x;
$$;

create or replace function rpt_cash_flow_indirect(p_branch uuid, p_from date, p_to date)
returns table (section text, item text, amount numeric)
language sql stable as $$
  with mv as (
    select a.account_type, a.control_type, a.is_cash_bank, a.sub_type, sum(jl.debit - jl.credit) as chg
    from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted' join accounts a on a.id = jl.account_id
    where jl.doc_date between p_from and p_to and (p_branch is null or jl.branch_id = p_branch) and not a.is_memo
    group by a.account_type, a.control_type, a.is_cash_bank, a.sub_type)
  select '1 Operating', 'Net profit', coalesce(-sum(chg) filter (where account_type in ('income', 'cost_of_sales', 'expense')), 0) from mv
  union all select '1 Operating', 'Change in receivables', coalesce(-sum(chg) filter (where control_type = 'AR'), 0) from mv
  union all select '1 Operating', 'Change in inventory', coalesce(-sum(chg) filter (where control_type = 'INVENTORY'), 0) from mv
  union all select '1 Operating', 'Change in payables', coalesce(-sum(chg) filter (where control_type = 'AP'), 0) from mv
  union all select '1 Operating', 'Change in other current items', coalesce(-sum(chg) filter (where control_type is null and not is_cash_bank
        and account_type in ('asset', 'liability') and coalesce(sub_type, '') not in ('fixed_asset', 'long_term_liability')), 0) from mv
  union all select '2 Investing', 'Fixed assets', coalesce(-sum(chg) filter (where sub_type = 'fixed_asset'), 0) from mv
  union all select '3 Financing', 'Loans and equity', coalesce(-sum(chg) filter (where sub_type = 'long_term_liability' or account_type = 'equity'), 0) from mv
  union all select '4 Net change', 'Net change in cash, bank and MoMo', coalesce(sum(chg) filter (where is_cash_bank), 0) from mv;
$$;

create or replace function rpt_cash_receipts_payments(p_branch uuid, p_from date, p_to date)
returns table (direction text, category text, amount numeric)
language sql stable as $$
  select case when jl.debit > 0 then 'Receipts' else 'Payments' end,
         case j.source_type when 'receipt' then 'Customer receipts' when 'vendor_payment' then 'Supplier payments' when 'expense' then 'Expenses'
              when 'driver_payout_payment' then 'Driver payouts' when 'account_transfer' then 'Transfers between accounts' when 'hubtel_fee' then 'Hubtel charges'
              when 'credit_note_refund' then 'Customer refunds' when 'advance_refund' then 'Advance refunds' else initcap(replace(j.source_type, '_', ' ')) end,
         sum(jl.debit + jl.credit)
  from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted' join accounts a on a.id = jl.account_id and a.is_cash_bank
  where jl.doc_date between p_from and p_to and (p_branch is null or jl.branch_id = p_branch)
  group by 1, 2 order by 1 desc, 3 desc;
$$;

create or replace function rpt_expense_analysis(p_branch uuid, p_from date, p_to date)
returns table (account_id uuid, code text, name text, month date, amount numeric)
language sql stable as $$
  select a.id, a.code, a.name, date_trunc('month', jl.doc_date)::date, sum(jl.debit - jl.credit)
  from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted' join accounts a on a.id = jl.account_id and a.account_type = 'expense'
  where jl.doc_date between p_from and p_to and (p_branch is null or jl.branch_id = p_branch)
  group by 1, 2, 3, 4 order by 2, 4;
$$;

create or replace function rpt_budget_vs_actual(p_branch uuid, p_year integer)
returns table (account_id uuid, code text, name text, month integer, budget numeric, actual numeric, variance numeric)
language sql stable as $$
  with m as (select generate_series(1, 12) as month),
       act as (select jl.account_id, extract(month from jl.doc_date)::int as month,
                      sum(case when a.account_type = 'income' then jl.credit - jl.debit else jl.debit - jl.credit end) as actual
               from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted' join accounts a on a.id = jl.account_id
               where extract(year from jl.doc_date) = p_year and (p_branch is null or jl.branch_id = p_branch) group by 1, 2),
       bud as (select account_id, month, sum(amount) as budget from budgets where year = p_year and (p_branch is null or branch_id = p_branch or branch_id is null) group by 1, 2)
  select a.id, a.code, a.name, m.month, coalesce(b.budget, 0), coalesce(x.actual, 0), coalesce(x.actual, 0) - coalesce(b.budget, 0)
  from accounts a cross join m left join bud b on b.account_id = a.id and b.month = m.month left join act x on x.account_id = a.id and x.month = m.month
  where a.account_type in ('income', 'cost_of_sales', 'expense') and (b.budget is not null or x.actual is not null)
  order by a.code, m.month;
$$;

-- ---------------------------------------------------------------- taxes (GRA filing helpers)
create or replace function rpt_output_tax_register(p_branch uuid, p_from date, p_to date)
returns table (doc_date date, doc_no text, doc_type text, customer text, buyer_tin text, taxable numeric, nhil numeric, getfund numeric, vat numeric, total_tax numeric, exempt boolean)
language sql stable as $$
  select i.doc_date, i.doc_no, 'invoice', c.display_name, i.buyer_tin, i.taxable_total,
         coalesce(sum(t.amount) filter (where t.code = 'NHIL'), 0), coalesce(sum(t.amount) filter (where t.code = 'GETFUND'), 0),
         coalesce(sum(t.amount) filter (where t.code = 'VAT'), 0), i.tax_total, i.is_tax_exempt
  from sales_invoices i join customers c on c.id = i.customer_id left join sales_invoice_taxes t on t.invoice_id = i.id
  where i.status = 'posted' and i.doc_date between p_from and p_to and (p_branch is null or i.branch_id = p_branch) and coalesce(i.doc_no, '') not like '%-OPN-%'
  group by i.id, c.display_name
  union all
  select cn.doc_date, cn.doc_no, 'credit_note', c.display_name, c.tin, -cn.taxable_total,
         -coalesce((select sum((t ->> 'amount')::numeric) from jsonb_array_elements(cn.taxes) t where t ->> 'code' = 'NHIL'), 0),
         -coalesce((select sum((t ->> 'amount')::numeric) from jsonb_array_elements(cn.taxes) t where t ->> 'code' = 'GETFUND'), 0),
         -coalesce((select sum((t ->> 'amount')::numeric) from jsonb_array_elements(cn.taxes) t where t ->> 'code' = 'VAT'), 0),
         -cn.tax_total, false
  from credit_notes cn join customers c on c.id = cn.customer_id
  where cn.status = 'posted' and cn.doc_date between p_from and p_to and (p_branch is null or cn.branch_id = p_branch)
  order by 1, 2;
$$;

create or replace function rpt_input_tax_register(p_branch uuid, p_from date, p_to date)
returns table (doc_date date, doc_no text, doc_type text, vendor text, vendor_tin text, vendor_ref text, taxable numeric, nhil numeric, getfund numeric, vat numeric, total_tax numeric)
language sql stable as $$
  select b.doc_date, b.doc_no, 'bill', v.name, v.tin, b.vendor_bill_no, b.subtotal,
         coalesce((select sum((t ->> 'amount')::numeric) from jsonb_array_elements(b.taxes) t where t ->> 'code' = 'NHIL'), 0),
         coalesce((select sum((t ->> 'amount')::numeric) from jsonb_array_elements(b.taxes) t where t ->> 'code' = 'GETFUND'), 0),
         coalesce((select sum((t ->> 'amount')::numeric) from jsonb_array_elements(b.taxes) t where t ->> 'code' = 'VAT'), 0), b.tax_total
  from vendor_bills b join vendors v on v.id = b.vendor_id
  where b.status = 'posted' and b.tax_total <> 0 and b.doc_date between p_from and p_to and (p_branch is null or b.branch_id = p_branch)
  union all
  select e.doc_date, e.doc_no, 'expense', coalesce(v.name, e.payee), v.tin, null, e.amount,
         coalesce(sum(t.amount) filter (where t.code = 'NHIL'), 0), coalesce(sum(t.amount) filter (where t.code = 'GETFUND'), 0),
         coalesce(sum(t.amount) filter (where t.code = 'VAT'), 0), e.tax_amount
  from expenses e left join vendors v on v.id = e.vendor_id
  left join lateral calc_tax_breakdown(e.org_id, e.doc_date, jsonb_build_array(jsonb_build_object('tax_class', e.tax_class, 'taxable', e.amount))) t on true
  where e.status = 'posted' and e.tax_amount <> 0 and e.doc_date between p_from and p_to and (p_branch is null or e.branch_id = p_branch)
  group by e.id, v.name, v.tin
  order by 1, 2;
$$;

-- Monthly VAT / NHIL / GETFund return summary from the GL tax accounts (output − input = payable).
create or replace function rpt_tax_return(p_branch uuid, p_from date, p_to date)
returns table (month date, branch_code text, tax_code text, output_tax numeric, input_tax numeric, net_payable numeric, taxable_sales numeric, exempt_sales numeric)
language sql stable as $$
  with t as (select distinct on (code) code, output_account_id, input_account_id from tax_rates order by code, effective_from desc),
  g as (
    select date_trunc('month', jl.doc_date)::date as month, br.code as bcode, jl.branch_id, t.code,
           sum(jl.credit - jl.debit) filter (where jl.account_id = t.output_account_id) as output_tax,
           sum(jl.debit - jl.credit) filter (where jl.account_id = t.input_account_id) as input_tax
    from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted' join branches br on br.id = jl.branch_id
    join t on jl.account_id in (t.output_account_id, t.input_account_id)
    where jl.doc_date between p_from and p_to and (p_branch is null or jl.branch_id = p_branch) and j.source_type <> 'tax_settlement'
    group by 1, 2, 3, 4)
  select g.month, g.bcode, g.code, coalesce(g.output_tax, 0), coalesce(g.input_tax, 0), coalesce(g.output_tax, 0) - coalesce(g.input_tax, 0),
         (select coalesce(sum(i.taxable_total), 0) from sales_invoices i where i.status = 'posted' and i.branch_id = g.branch_id and not i.is_tax_exempt
            and date_trunc('month', i.doc_date) = g.month and i.tax_total > 0),
         (select coalesce(sum(i.taxable_total), 0) from sales_invoices i where i.status = 'posted' and i.branch_id = g.branch_id
            and date_trunc('month', i.doc_date) = g.month and (i.is_tax_exempt or i.tax_total = 0) and coalesce(i.doc_no, '') not like '%-OPN-%')
  from g order by 1, 2, 3;
$$;
