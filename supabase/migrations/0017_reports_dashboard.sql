-- 0017_reports_dashboard.sql
-- Fleet, HR, CRM, director insights, login dashboard, data-health checks and global search.
set search_path to public, extensions;

-- ---------------------------------------------------------------- fleet
create or replace function rpt_jobs(p_branch uuid, p_from date, p_to date, p_group text default 'driver')
returns table (key text, label text, jobs bigint, verified bigint, cancelled bigint, driver_amount numeric, customer_charges numeric, avg_hours numeric)
language sql stable as $$
  select case when p_group = 'vehicle' then j.vehicle_id::text else j.driver_id::text end,
         case when p_group = 'vehicle' then (select registration_no from vehicles where id = j.vehicle_id) else (select full_name from drivers where id = j.driver_id) end,
         count(*), count(*) filter (where j.status = 'verified'), count(*) filter (where j.status = 'cancelled'),
         coalesce(sum(j.driver_amount) filter (where j.status = 'verified'), 0), coalesce(sum(j.customer_charge) filter (where j.status <> 'cancelled'), 0),
         round(avg(extract(epoch from (j.delivered_at - j.started_at)) / 3600)::numeric, 2)
  from job_orders j
  where coalesce(j.scheduled_at, j.created_at)::date between p_from and p_to and (p_branch is null or j.branch_id = p_branch) and j.driver_id is not null
  group by 1, 2 order by 3 desc;
$$;

create or replace function rpt_fuel_efficiency(p_branch uuid, p_from date, p_to date, p_anomaly_pct numeric default 20)
returns table (vehicle_id uuid, registration_no text, litres numeric, amount numeric, km numeric, km_per_litre numeric, cost_per_km numeric,
               norm_km_per_l numeric, deviation_pct numeric, anomaly boolean)
language sql stable as $$
  with f as (select vehicle_id, sum(litres) as litres, sum(amount) as amount, max(odometer_km) - min(odometer_km) as km
             from fuel_logs where status = 'issued' and filled_on between p_from and p_to and (p_branch is null or branch_id = p_branch) group by vehicle_id)
  select v.id, v.registration_no, f.litres, f.amount, f.km, round(f.km / nullif(f.litres, 0), 2), round(f.amount / nullif(f.km, 0), 2), v.fuel_norm_km_per_l,
         round((v.fuel_norm_km_per_l - f.km / nullif(f.litres, 0)) / nullif(v.fuel_norm_km_per_l, 0) * 100, 1),
         coalesce((v.fuel_norm_km_per_l - f.km / nullif(f.litres, 0)) / nullif(v.fuel_norm_km_per_l, 0) * 100 > p_anomaly_pct, false)
  from f join vehicles v on v.id = f.vehicle_id order by 10 desc, 2;
$$;

create or replace function rpt_maintenance_cost(p_branch uuid, p_from date, p_to date)
returns table (vehicle_id uuid, registration_no text, work_orders bigint, cost numeric, downtime_days bigint, open_issues bigint, status text, current_issue text)
language sql stable as $$
  select v.id, v.registration_no, count(w.id), coalesce(sum(w.total_cost), 0), coalesce(sum(w.downtime_days), 0),
         (select count(*) from vehicle_issues i where i.vehicle_id = v.id and i.status <> 'resolved'), v.status::text,
         (select description from vehicle_issues i where i.id = v.current_issue_id)
  from vehicles v left join work_orders w on w.vehicle_id = v.id and w.status = 'completed' and w.end_date between p_from and p_to
  where v.is_active and (p_branch is null or v.branch_id = p_branch)
  group by v.id order by 4 desc;
$$;

create or replace function rpt_vehicle_utilisation(p_branch uuid, p_from date, p_to date)
returns table (vehicle_id uuid, registration_no text, jobs bigint, active_days bigint, period_days integer, utilisation_pct numeric)
language sql stable as $$
  select v.id, v.registration_no, count(j.id), count(distinct j.started_at::date), p_to - p_from + 1,
         round(count(distinct j.started_at::date) * 100.0 / (p_to - p_from + 1), 1)
  from vehicles v left join job_orders j on j.vehicle_id = v.id and j.status in ('delivered', 'verified') and j.started_at::date between p_from and p_to
  where v.is_active and (p_branch is null or v.branch_id = p_branch) group by v.id order by 6 desc;
$$;

-- ---------------------------------------------------------------- HR
create or replace function rpt_lateness_ranking(p_branch uuid, p_from date, p_to date)
returns table (employee_id uuid, staff_id text, full_name text, late_days bigint, late_minutes bigint, early_leaves bigint, missed_checkouts bigint)
language sql stable as $$
  select e.id, e.staff_id, e.full_name, count(*) filter (where a.is_late), coalesce(sum(a.late_minutes) filter (where a.is_late), 0),
         count(*) filter (where a.is_early_leave), count(*) filter (where a.missed_checkout)
  from attendance_logs a join employees e on e.id = a.employee_id
  where a.work_date between p_from and p_to and (p_branch is null or a.branch_id = p_branch)
  group by e.id order by 5 desc;
$$;

create or replace function rpt_absence_trend(p_branch uuid, p_months integer default 6)
returns table (month date, scheduled bigint, present bigint, absent bigint, absence_pct numeric)
language plpgsql stable as $$
declare m date; r record; s bigint; pr bigint; ab bigint; b uuid;
begin
  for i in reverse (p_months - 1)..0 loop
    m := (date_trunc('month', current_date) - (i || ' months')::interval)::date;
    s := 0; pr := 0; ab := 0;
    for b in select id from branches where org_id = auth_org_id() and (p_branch is null or id = p_branch) and can_access_branch(id) loop
      for r in select * from rpt_attendance_month(b, extract(year from m)::int, extract(month from m)::int) loop
        s := s + r.days_scheduled; pr := pr + r.days_present; ab := ab + r.days_absent;
      end loop;
    end loop;
    month := m; scheduled := s; present := pr; absent := ab; absence_pct := round(ab * 100.0 / nullif(s, 0), 1);
    return next;
  end loop;
end $$;

-- ---------------------------------------------------------------- CRM, tickets, surveys, SMS
create or replace function rpt_pipeline(p_branch uuid)
returns table (stage_id uuid, stage text, sort_order integer, leads bigint, value numeric, weighted_value numeric)
language sql stable as $$
  select s.id, s.name, s.sort_order, count(l.id), coalesce(sum(l.estimated_value), 0),
         coalesce(sum(l.estimated_value * coalesce(l.probability, s.probability, 0)), 0)
  from crm_stages s left join crm_leads l on l.stage_id = s.id and (p_branch is null or l.branch_id = p_branch)
  where s.org_id = auth_org_id() group by s.id order by s.sort_order;
$$;

-- p_group: source | owner
create or replace function rpt_crm_conversion(p_branch uuid, p_from date, p_to date, p_group text default 'source')
returns table (key text, label text, leads bigint, won bigint, lost bigint, conversion_pct numeric, won_value numeric, avg_days_to_close numeric)
language sql stable as $$
  select case when p_group = 'owner' then l.owner_id::text else l.source end,
         case when p_group = 'owner' then coalesce((select full_name from profiles where id = l.owner_id), 'Unassigned') else initcap(replace(l.source, '_', ' ')) end,
         count(*), count(*) filter (where l.won_at is not null), count(*) filter (where l.lost_at is not null),
         round(count(*) filter (where l.won_at is not null) * 100.0 / nullif(count(*), 0), 1),
         coalesce(sum(l.estimated_value) filter (where l.won_at is not null), 0),
         round(avg(extract(epoch from (coalesce(l.won_at, l.lost_at) - l.created_at)) / 86400) filter (where l.won_at is not null or l.lost_at is not null)::numeric, 1)
  from crm_leads l where l.created_at::date between p_from and p_to and (p_branch is null or l.branch_id = p_branch)
  group by 1, 2 order by 7 desc;
$$;

create or replace function rpt_win_loss_reasons(p_branch uuid, p_from date, p_to date)
returns table (reason text, leads bigint, value numeric)
language sql stable as $$
  select coalesce(lost_reason, '(no reason)'), count(*), sum(estimated_value) from crm_leads
  where lost_at::date between p_from and p_to and (p_branch is null or branch_id = p_branch) group by 1 order by 2 desc;
$$;

create or replace function rpt_ticket_sla(p_branch uuid, p_from date, p_to date)
returns table (branch_id uuid, category text, tickets bigint, open_now bigint, first_response_met_pct numeric, resolution_met_pct numeric,
               avg_first_response_hours numeric, avg_resolution_hours numeric, avg_rating numeric, escalated bigint)
language sql stable as $$
  select t.branch_id, t.category, count(*), count(*) filter (where t.status not in ('resolved', 'closed')),
         round(count(*) filter (where t.first_response_at <= t.first_response_due) * 100.0 / nullif(count(*) filter (where t.first_response_at is not null), 0), 1),
         round(count(*) filter (where t.resolved_at <= t.resolution_due) * 100.0 / nullif(count(*) filter (where t.resolved_at is not null), 0), 1),
         round(avg(extract(epoch from (t.first_response_at - t.created_at)) / 3600)::numeric, 1),
         round(avg(extract(epoch from (t.resolved_at - t.created_at)) / 3600)::numeric, 1),
         round(avg(t.rating)::numeric, 2), count(*) filter (where t.escalated_at is not null)
  from tickets t where t.created_at::date between p_from and p_to and (p_branch is null or t.branch_id = p_branch)
  group by t.branch_id, t.category order by 3 desc;
$$;

create or replace function rpt_nps(p_from date, p_to date, p_survey uuid default null)
returns table (month date, responses bigint, promoters bigint, passives bigint, detractors bigint, nps numeric)
language sql stable as $$
  select date_trunc('month', created_at)::date, count(*), count(*) filter (where nps >= 9), count(*) filter (where nps between 7 and 8),
         count(*) filter (where nps <= 6),
         round((count(*) filter (where nps >= 9) - count(*) filter (where nps <= 6)) * 100.0 / nullif(count(*), 0), 1)
  from survey_responses where created_at::date between p_from and p_to and (p_survey is null or survey_id = p_survey)
  group by 1 order by 1;
$$;

create or replace function rpt_sms_usage(p_branch uuid, p_from date, p_to date)
returns table (month date, event text, messages bigint, segments bigint, delivered bigint, failed bigint, cost numeric)
language sql stable as $$
  select date_trunc('month', sent_at)::date, event, count(*), sum(segments), count(*) filter (where status = 'delivered'),
         count(*) filter (where status in ('failed', 'dead')), round(sum(cost), 2)
  from sms_log where sent_at::date between p_from and p_to and (p_branch is null or branch_id = p_branch)
  group by 1, 2 order by 1, 3 desc;
$$;

-- ---------------------------------------------------------------- director insights
create or replace function rpt_revenue_trend(p_branch uuid, p_months integer default 12)
returns table (month date, revenue numeric, gross_profit numeric, gp_pct numeric, moving_avg_3 numeric, forecast boolean)
language sql stable as $$
  with m as (select generate_series(date_trunc('month', current_date) - ((p_months - 1) || ' months')::interval, date_trunc('month', current_date), interval '1 month')::date as month),
  s as (select m.month, coalesce(sum(v.revenue), 0) as revenue, coalesce(sum(v.gross_profit), 0) as gp
        from m left join v_sales_profitability v on date_trunc('month', v.doc_date) = m.month and (p_branch is null or v.branch_id = p_branch)
        group by m.month),
  a as (select s.*, round(avg(revenue) over (order by month rows between 2 preceding and current row), 2) as ma from s)
  select month, revenue, gp, round(gp / nullif(revenue, 0) * 100, 2), ma, false from a
  union all
  -- 3-month moving-average forecast for the next three months
  select (date_trunc('month', current_date) + (i || ' months')::interval)::date, (select round(avg(revenue), 2) from (select revenue from s order by month desc limit 3) x),
         null, null, null, true
  from generate_series(1, 3) i
  order by 1;
$$;

create or replace function rpt_dso(p_branch uuid, p_from date, p_to date)
returns table (branch_id uuid, credit_sales numeric, collections numeric, ar_balance numeric, dso_days numeric, collection_efficiency_pct numeric)
language sql stable as $$
  select b.id,
         coalesce((select sum(grand_total) from sales_invoices i where i.branch_id = b.id and i.status = 'posted' and i.doc_date between p_from and p_to and not i.is_pos), 0),
         coalesce((select sum(amount) from receipts r where r.branch_id = b.id and r.status = 'posted' and r.receipt_type = 'payment' and r.reversed_by_id is null and r.doc_date between p_from and p_to), 0),
         coalesce((select sum(balance_due) from v_invoice_balances v where v.branch_id = b.id), 0),
         round(coalesce((select sum(balance_due) from v_invoice_balances v where v.branch_id = b.id), 0)
               / nullif((select sum(grand_total) from sales_invoices i where i.branch_id = b.id and i.status = 'posted' and i.doc_date between p_from and p_to), 0)
               * (p_to - p_from + 1), 1),
         round(coalesce((select sum(amount) from receipts r where r.branch_id = b.id and r.status = 'posted' and r.receipt_type = 'payment' and r.reversed_by_id is null and r.doc_date between p_from and p_to), 0) * 100
               / nullif(coalesce((select sum(balance_due) from v_invoice_balances v where v.branch_id = b.id), 0)
                        + coalesce((select sum(amount) from receipts r where r.branch_id = b.id and r.status = 'posted' and r.receipt_type = 'payment' and r.reversed_by_id is null and r.doc_date between p_from and p_to), 0), 0), 1)
  from branches b where b.org_id = auth_org_id() and (p_branch is null or b.id = p_branch) and can_access_branch(b.id);
$$;

create or replace function rpt_rfm(p_branch uuid, p_risk_days integer default 60)
returns table (customer_id uuid, customer text, last_purchase date, recency_days integer, frequency bigint, monetary numeric,
               r_score integer, f_score integer, m_score integer, segment text, at_risk boolean)
language sql stable as $$
  with s as (
    select i.customer_id, max(i.doc_date) as last_purchase, count(*) as frequency, sum(i.grand_total) as monetary
    from sales_invoices i join customers c on c.id = i.customer_id and not c.is_walk_in
    where i.status = 'posted' and i.voided_at is null and i.doc_date >= current_date - 365 and (p_branch is null or i.branch_id = p_branch)
    group by i.customer_id),
  q as (select s.*, ntile(5) over (order by last_purchase) as r, ntile(5) over (order by frequency) as f, ntile(5) over (order by monetary) as m from s)
  select q.customer_id, c.display_name, q.last_purchase, current_date - q.last_purchase, q.frequency, q.monetary, q.r, q.f, q.m,
         case when q.r >= 4 and q.f >= 4 then 'Champions' when q.r >= 3 and q.f >= 3 then 'Loyal' when q.r >= 4 then 'Recent'
              when q.r <= 2 and q.f >= 3 then 'At risk' when q.r <= 2 then 'Hibernating' else 'Needs attention' end,
         current_date - q.last_purchase > p_risk_days
  from q join customers c on c.id = q.customer_id order by q.monetary desc;
$$;

create or replace function rpt_branch_league(p_from date, p_to date)
returns table (branch_id uuid, branch text, sales numeric, gross_profit numeric, gp_pct numeric, collections numeric, dso_days numeric, stock_value numeric)
language sql stable as $$
  select b.id, b.name,
         coalesce((select sum(revenue) from v_sales_profitability v where v.branch_id = b.id and v.doc_date between p_from and p_to), 0),
         coalesce((select sum(gross_profit) from v_sales_profitability v where v.branch_id = b.id and v.doc_date between p_from and p_to), 0),
         round(coalesce((select sum(gross_profit) from v_sales_profitability v where v.branch_id = b.id and v.doc_date between p_from and p_to), 0) * 100
               / nullif((select sum(revenue) from v_sales_profitability v where v.branch_id = b.id and v.doc_date between p_from and p_to), 0), 2),
         coalesce((select sum(amount) from receipts r where r.branch_id = b.id and r.status = 'posted' and r.receipt_type in ('payment', 'advance') and r.reversed_by_id is null and r.doc_date between p_from and p_to), 0),
         (select dso_days from rpt_dso(b.id, p_from, p_to)),
         coalesce((select sum(value) from stock_balances sb where sb.branch_id = b.id), 0)
  from branches b where b.org_id = auth_org_id() and can_access_branch(b.id) and b.is_active order by 3 desc;
$$;

create or replace function rpt_cash_position(p_branch uuid default null)
returns table (bank_account_id uuid, name text, kind text, branch_code text, balance numeric)
language sql stable as $$
  select ba.id, ba.name, ba.kind, br.code,
         coalesce((select sum(jl.debit - jl.credit) from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted'
                   where jl.account_id = ba.gl_account_id and (ba.branch_id is null or jl.branch_id = ba.branch_id)), 0)
  from bank_accounts ba left join branches br on br.id = ba.branch_id
  where ba.is_active and (p_branch is null or ba.branch_id = p_branch or ba.branch_id is null) order by ba.kind, ba.name;
$$;

-- ---------------------------------------------------------------- login dashboard (role-aware; RLS scopes the data)
create or replace function dashboard_summary(p_branch uuid default null) returns jsonb
language plpgsql stable as $$
declare v_today date := local_today(auth_org_id()); v jsonb := '{}'::jsonb;
begin
  if has_permission('cheques.manage') or has_permission('payments.view') or has_permission('sales.view') then
    v := v || jsonb_build_object('upcoming', (
      select jsonb_build_object(
        'cheques', jsonb_build_object(
          'overdue', jsonb_build_object('count', count(*) filter (where kind = 'cheque' and bucket = 'overdue'), 'amount', coalesce(sum(amount) filter (where kind = 'cheque' and bucket = 'overdue'), 0)),
          'today', jsonb_build_object('count', count(*) filter (where kind = 'cheque' and bucket = 'today'), 'amount', coalesce(sum(amount) filter (where kind = 'cheque' and bucket = 'today'), 0)),
          'next_7', jsonb_build_object('count', count(*) filter (where kind = 'cheque' and bucket = 'next_7'), 'amount', coalesce(sum(amount) filter (where kind = 'cheque' and bucket = 'next_7'), 0)),
          'next_14', jsonb_build_object('count', count(*) filter (where kind = 'cheque' and bucket = 'next_14'), 'amount', coalesce(sum(amount) filter (where kind = 'cheque' and bucket = 'next_14'), 0))),
        'invoices', jsonb_build_object(
          'overdue', jsonb_build_object('count', count(*) filter (where kind = 'invoice' and bucket = 'overdue'), 'amount', coalesce(sum(amount) filter (where kind = 'invoice' and bucket = 'overdue'), 0)),
          'this_week', jsonb_build_object('count', count(*) filter (where kind = 'invoice' and bucket = 'this_week'), 'amount', coalesce(sum(amount) filter (where kind = 'invoice' and bucket = 'this_week'), 0)),
          'next_30', jsonb_build_object('count', count(*) filter (where kind = 'invoice' and bucket = 'next_30'), 'amount', coalesce(sum(amount) filter (where kind = 'invoice' and bucket = 'next_30'), 0))))
      from v_upcoming_payments where p_branch is null or branch_id = p_branch));
  end if;
  if has_permission('sales.view') then
    v := v || jsonb_build_object('today', (
      select jsonb_build_object('sales', coalesce(sum(grand_total), 0), 'invoices', count(*), 'gross_profit', coalesce(sum(taxable_total - cogs_total), 0),
                                'transactions', count(*) filter (where is_pos), 'avg_basket', coalesce(round(avg(grand_total), 2), 0))
      from sales_invoices where status = 'posted' and voided_at is null and doc_date = v_today and (p_branch is null or branch_id = p_branch)
        and coalesce(doc_no, '') not like '%-OPN-%'));
    v := v || jsonb_build_object('cash_by_method', (
      select coalesce(jsonb_object_agg(method, amount), '{}'::jsonb) from (
        select method, sum(amount) as amount from v_daily_cash where doc_date = v_today and (p_branch is null or branch_id = p_branch) group by method) x));
    v := v || jsonb_build_object('sales_trend', (
      select jsonb_agg(jsonb_build_object('date', d::date, 'sales', coalesce((select sum(grand_total) from sales_invoices i where i.status = 'posted' and i.voided_at is null
                 and i.doc_date = d::date and (p_branch is null or i.branch_id = p_branch) and coalesce(i.doc_no, '') not like '%-OPN-%'), 0)) order by d)
      from generate_series(v_today - 29, v_today, interval '1 day') d));
    v := v || jsonb_build_object('sales_by_branch', (
      select coalesce(jsonb_agg(jsonb_build_object('branch', b.code, 'sales', coalesce(s.total, 0)) order by b.code), '[]'::jsonb)
      from branches b left join (select branch_id, sum(grand_total) as total from sales_invoices where status = 'posted' and voided_at is null
                                  and doc_date > v_today - 30 and coalesce(doc_no, '') not like '%-OPN-%' group by branch_id) s on s.branch_id = b.id
      where b.org_id = auth_org_id() and can_access_branch(b.id)));
    v := v || jsonb_build_object('top_products', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (select label, revenue, qty from rpt_sales_by('product', p_branch, v_today - 29, v_today) limit 10) x));
    v := v || jsonb_build_object('top_customers', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (select label, revenue from rpt_sales_by('customer', p_branch, v_today - 29, v_today) limit 10) x));
    v := v || jsonb_build_object('ar_aging', (
      select jsonb_build_object('current', coalesce(sum(current), 0), 'd1_30', coalesce(sum(d1_30), 0), 'd31_60', coalesce(sum(d31_60), 0),
                                'd61_90', coalesce(sum(d61_90), 0), 'd90_plus', coalesce(sum(d90_plus), 0))
      from v_customer_aging where p_branch is null or branch_id = p_branch));
  end if;
  v := v || jsonb_build_object('alerts', jsonb_build_object(
    'pending_transfers', (select count(*) from stock_documents where doc_type = 'branch_transfer' and transfer_stage in ('dispatched', 'partially_received')
                           and (p_branch is null or dest_branch_id = p_branch) and dest_branch_id = any(user_branch_ids())),
    'new_online_orders', (select count(*) from online_orders where status = 'new' and (p_branch is null or branch_id = p_branch)),
    'low_stock', (select count(*) from rpt_below_reorder(p_branch)),
    'tickets_past_sla', (select count(*) from tickets where status not in ('resolved', 'closed') and (resolution_due < now() or (first_response_at is null and first_response_due < now()))
                          and (p_branch is null or branch_id = p_branch)),
    'vehicles_off_road', (select count(*) from vehicles where status in ('off_road', 'in_maintenance') and (p_branch is null or branch_id = p_branch)),
    'expiring_documents', (select count(*) from (
        select licence_expiry as d, branch_id from drivers where status = 'active'
        union all select insurance_expiry, branch_id from vehicles where is_active
        union all select roadworthy_expiry, branch_id from vehicles where is_active) x
        where d between v_today and v_today + 30 and (p_branch is null or branch_id = p_branch)),
    'approvals_waiting', (select count(*) from approvals a join approval_rules r on r.org_id = a.org_id and r.code = a.rule_code
                           where a.status = 'pending' and has_permission(r.approver_permission) and a.requested_by is distinct from auth.uid()
                             and (a.branch_id is null or can_access_branch(a.branch_id)))));
  if has_permission('reports.director') then
    v := v || jsonb_build_object('league', (select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) from rpt_branch_league(v_today - 29, v_today) l));
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------- data health checks
create or replace function data_health_checks() returns table (check_name text, ok boolean, difference numeric, details jsonb)
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_org uuid := auth_org_id(); v_gl numeric; v_sub numeric; v jsonb;
begin
  perform require_permission('finance.view');
  -- 1. stock ledger vs balances (quantity and value)
  select coalesce(jsonb_agg(jsonb_build_object('product', p.sku, 'bin', b.code, 'ledger_qty', x.lq, 'balance_qty', x.bq, 'ledger_value', x.lv, 'balance_value', x.bv)), '[]'::jsonb)
    into v
    from (select coalesce(l.product_id, sb.product_id) as product_id, coalesce(l.bin_id, sb.bin_id) as bin_id, coalesce(l.q, 0) as lq, coalesce(sb.qty, 0) as bq,
                 coalesce(l.v, 0) as lv, coalesce(sb.value, 0) as bv
          from (select product_id, bin_id, sum(qty_in - qty_out) as q, sum(value) as v from stock_ledger where org_id = v_org group by 1, 2) l
          full join (select * from stock_balances where org_id = v_org) sb on sb.product_id = l.product_id and sb.bin_id = l.bin_id) x
    join products p on p.id = x.product_id join bins b on b.id = x.bin_id
   where x.lq <> x.bq or x.lv <> x.bv;
  check_name := 'Stock ledger = stock balances'; ok := jsonb_array_length(v) = 0; difference := jsonb_array_length(v); details := v; return next;

  -- 2. inventory sub-ledger (stock value) vs GL inventory control
  select coalesce(sum(value), 0) into v_sub from stock_ledger where org_id = v_org;
  select coalesce(sum(jl.debit - jl.credit), 0) into v_gl from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted'
    join accounts a on a.id = jl.account_id and a.control_type = 'INVENTORY' where jl.org_id = v_org;
  check_name := 'Stock value = Inventory control account'; ok := v_sub = v_gl; difference := v_gl - v_sub;
  details := jsonb_build_object('stock_value', v_sub, 'gl_inventory', v_gl); return next;

  -- 3. AR sub-ledger (documents) vs GL AR control
  select coalesce(sum(balance), 0) into v_sub from v_customer_balances where org_id = v_org;
  select coalesce(sum(jl.debit - jl.credit), 0) into v_gl from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted'
    join accounts a on a.id = jl.account_id and a.control_type = 'AR' where jl.org_id = v_org;
  select coalesce(jsonb_agg(jsonb_build_object('customer', x.display_name, 'documents', x.balance, 'gl', x.gl)), '[]'::jsonb) into v
    from (select vb.display_name, vb.balance, customer_ar_balance(vb.customer_id) as gl from v_customer_balances vb where vb.org_id = v_org) x
   where x.balance <> x.gl;
  check_name := 'AR sub-ledger = AR control account'; ok := v_sub = v_gl and jsonb_array_length(v) = 0; difference := v_gl - v_sub;
  details := jsonb_build_object('documents', v_sub, 'gl_ar', v_gl, 'customers_out_of_balance', v); return next;

  -- 4. Customer advances (documents) vs GL Customer Advances
  select coalesce(sum(balance), 0) into v_sub from v_customer_advances where org_id = v_org;
  select coalesce(sum(jl.credit - jl.debit), 0) into v_gl from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted'
   where jl.org_id = v_org and jl.account_id = (select account_id from posting_rules where org_id = v_org and role = 'CUSTOMER_ADVANCES');
  check_name := 'Customer advances = Customer Advances account'; ok := v_sub = v_gl; difference := v_gl - v_sub;
  details := jsonb_build_object('documents', v_sub, 'gl', v_gl); return next;

  -- 5. AP sub-ledger vs GL AP control
  select coalesce(sum(balance_due), 0) into v_sub from v_bill_balances where org_id = v_org;
  select coalesce(sum(credit), 0) - coalesce(sum(debit), 0) into v_gl from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted'
    join accounts a on a.id = jl.account_id and a.control_type = 'AP' where jl.org_id = v_org;
  -- unallocated vendor payments sit in AP as debits
  v_sub := v_sub - coalesce((select sum(vp.gross_amount - coalesce((select sum(amount) from vendor_payment_allocations a where a.payment_id = vp.id and not a.is_reversed), 0))
                             from vendor_payments vp where vp.org_id = v_org and vp.status = 'posted' and vp.reversed_by_id is null), 0)
                 - coalesce((select sum(dn.grand_total - coalesce((select sum(amount) from vendor_payment_allocations a where a.debit_note_id = dn.id), 0))
                             from debit_notes dn where dn.org_id = v_org and dn.status = 'posted'), 0);
  check_name := 'AP sub-ledger = AP control account'; ok := v_sub = v_gl; difference := v_gl - v_sub;
  details := jsonb_build_object('documents', v_sub, 'gl_ap', v_gl); return next;

  -- 6. unbalanced posted journals
  select coalesce(jsonb_agg(jsonb_build_object('journal', j.doc_no, 'debit', s.d, 'credit', s.c)), '[]'::jsonb) into v
    from journals j join (select journal_id, sum(debit) as d, sum(credit) as c from journal_lines group by journal_id) s on s.journal_id = j.id
   where j.org_id = v_org and j.status = 'posted' and s.d <> s.c;
  check_name := 'All posted journals balance'; ok := jsonb_array_length(v) = 0; difference := jsonb_array_length(v); details := v; return next;

  -- 7. trial balance nets to zero
  select coalesce(sum(debit - credit), 0) into v_gl from journal_lines jl join journals j on j.id = jl.journal_id and j.status = 'posted' where jl.org_id = v_org;
  check_name := 'Trial balance nets to zero'; ok := v_gl = 0; difference := v_gl; details := '{}'::jsonb; return next;

  -- 8. unallocated receipts (informational)
  select coalesce(jsonb_agg(jsonb_build_object('receipt', r.doc_no, 'customer', c.display_name, 'unallocated', r.amount - coalesce(a.s, 0))), '[]'::jsonb) into v
    from receipts r join customers c on c.id = r.customer_id
    left join (select receipt_id, sum(amount) as s from receipt_allocations where not is_reversed group by receipt_id) a on a.receipt_id = r.id
   where r.org_id = v_org and r.status = 'posted' and r.receipt_type = 'payment' and r.reversed_by_id is null and r.amount - coalesce(a.s, 0) > 0;
  check_name := 'Unallocated receipts (review)'; ok := true; difference := jsonb_array_length(v); details := v; return next;

  -- 9. posted invoices without a journal
  select coalesce(jsonb_agg(doc_no), '[]'::jsonb) into v from sales_invoices where org_id = v_org and status = 'posted' and journal_id is null;
  check_name := 'Every posted invoice has a journal'; ok := jsonb_array_length(v) = 0; difference := jsonb_array_length(v); details := v; return next;
end $$;

-- ---------------------------------------------------------------- global search (Ctrl/Cmd+K)
create or replace function global_search(p_q text, p_limit integer default 20)
returns table (kind text, id uuid, title text, subtitle text, link text, rank real)
language sql stable as $$
  with q as (select trim(p_q) as t)
  select * from (
    select 'customer' as kind, c.id as id, c.display_name as title, coalesce(c.code || ' · ' || c.phone, c.code) as subtitle, '/app/customers/' || c.id as link,
           greatest(similarity(c.display_name, (select t from q)), case when c.phone like '%' || (select t from q) || '%' or c.code ilike (select t from q) then 1 else 0 end)::real as rank
    from customers c where c.display_name % (select t from q) or c.display_name ilike '%' || (select t from q) || '%' or c.phone like '%' || (select t from q) || '%' or c.code ilike (select t from q)
    union all
    select 'product', p.id, p.name, p.sku, '/app/products/' || p.id,
           greatest(similarity(p.name, (select t from q)), case when p.sku ilike (select t from q) then 1 else 0 end)::real
    from products p where p.name % (select t from q) or p.name ilike '%' || (select t from q) || '%' or p.sku ilike (select t from q) || '%'
       or exists (select 1 from product_barcodes b where b.product_id = p.id and b.barcode = (select t from q))
    union all
    select 'invoice', i.id, i.doc_no, (select display_name from customers where id = i.customer_id) || ' · GHS ' || to_char(i.grand_total, 'FM999,999,990.00'),
           '/app/sales/invoices/' || i.id, 1 from sales_invoices i where i.doc_no ilike '%' || (select t from q) || '%'
    union all
    select 'proforma', p.id, p.doc_no, to_char(p.grand_total, 'FM999,999,990.00'), '/app/sales/proformas/' || p.id, 1 from proformas p where p.doc_no ilike '%' || (select t from q) || '%'
    union all
    select 'serial', s.id, s.serial_no, (select sku from products where id = s.product_id) || ' · ' || s.status, '/app/inventory/serials?q=' || s.serial_no, 1
    from serial_register s where s.serial_no ilike (select t from q) || '%'
    union all
    select 'cheque', ch.id, 'Chq ' || ch.cheque_no, ch.drawer_bank || ' · ' || ch.status, '/app/cheques/' || ch.id, 1 from cheques ch where ch.cheque_no ilike (select t from q) || '%'
    union all
    select 'vehicle', v.id, v.registration_no, coalesce(v.make || ' ' || v.model, v.vehicle_type), '/app/fleet/vehicles/' || v.id, 1
    from vehicles v where v.registration_no ilike '%' || (select t from q) || '%'
    union all
    select 'employee', e.id, e.full_name, e.staff_id || coalesce(' · ' || e.job_title, ''), '/app/hr/employees/' || e.id, similarity(e.full_name, (select t from q))::real
    from employees e where e.full_name % (select t from q) or e.full_name ilike '%' || (select t from q) || '%' or e.staff_id ilike (select t from q)
    union all
    select 'vendor', v.id, v.name, v.code, '/app/vendors/' || v.id, similarity(v.name, (select t from q))::real
    from vendors v where v.name % (select t from q) or v.name ilike '%' || (select t from q) || '%'
  ) r order by rank desc, title limit p_limit;
$$;
