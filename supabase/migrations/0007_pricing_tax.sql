-- 0007_pricing_tax.sql
-- Tier price computation (from cost), automatic recalculation, and the date-effective tax engine.
set search_path to public, extensions;

create or replace function apply_rounding(p_value numeric, p_rule rounding_rule) returns numeric
language sql immutable as $$
  select case p_rule
    when 'none' then round(p_value, 2)
    when 'nearest_0_10' then round(round(p_value / 0.10) * 0.10, 2)
    when 'nearest_0_50' then round(round(p_value / 0.50) * 0.50, 2)
    when 'nearest_1_00' then round(round(p_value / 1.00) * 1.00, 2)
    when 'up_0_10' then round(ceil(round(p_value, 4) / 0.10) * 0.10, 2)
    when 'up_0_50' then round(ceil(round(p_value, 4) / 0.50) * 0.50, 2)
    when 'up_1_00' then round(ceil(round(p_value, 4) / 1.00) * 1.00, 2)
  end;
$$;

-- Price from cost: markup  cost × (1 + v%), margin  cost ÷ (1 − v%), add-on  cost + v. Manual → null.
create or replace function compute_tier_price(p_cost numeric, p_method price_method, p_value numeric, p_rounding rounding_rule)
returns numeric
language plpgsql immutable as $$
declare v numeric;
begin
  if p_method = 'manual' then return null; end if;
  v := case p_method
    when 'markup' then p_cost * (1 + p_value / 100)
    when 'margin' then p_cost / (1 - p_value / 100)
    when 'addon' then p_cost + p_value
  end;
  return apply_rounding(v, coalesce(p_rounding, 'none'));
end $$;

-- ---------------------------------------------------------------- tax engine
create or replace function effective_tax_rates(p_org uuid, p_class tax_class, p_date date)
returns table (code text, name text, rate numeric, output_account_id uuid, input_account_id uuid, sort_order integer)
language sql stable security definer set search_path = public, extensions as $$
  select tr.code, tr.name, tr.rate, tr.output_account_id, tr.input_account_id, tr.sort_order
  from tax_groups g
  join tax_group_rates gr on gr.tax_group_id = g.id
  join tax_rates tr on tr.org_id = g.org_id and tr.code = gr.tax_code
   and p_date >= tr.effective_from and (tr.effective_to is null or p_date <= tr.effective_to)
  where g.org_id = p_org and g.tax_class = p_class and tr.rate > 0
  order by tr.sort_order, tr.code;
$$;

create or replace function tax_rate_sum(p_org uuid, p_class tax_class, p_date date) returns numeric
language sql stable as $$
  select coalesce(sum(rate), 0) from effective_tax_rates(p_org, p_class, p_date);
$$;

-- Tax on taxable values grouped by class. p_lines: [{"tax_class":"standard","taxable":123.45}, ...]
-- Rounding 'invoice': each tax code rounded once on the summed taxable; 'line': rounded per line and summed.
create or replace function calc_tax_breakdown(p_org uuid, p_date date, p_lines jsonb, p_rounding text default 'invoice')
returns table (code text, name text, rate numeric, taxable numeric, amount numeric, output_account_id uuid, input_account_id uuid)
language sql stable security definer set search_path = public, extensions as $$
  with lines as (
    select (l ->> 'tax_class')::tax_class as tax_class, (l ->> 'taxable')::numeric as taxable
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l
  ),
  expanded as (
    select r.code, r.name, r.rate, r.output_account_id, r.input_account_id, r.sort_order, l.taxable
    from lines l cross join lateral effective_tax_rates(p_org, l.tax_class, p_date) r
  )
  select code, name, rate,
         round(sum(taxable), 2) as taxable,
         case when p_rounding = 'line' then sum(round(taxable * rate, 2)) else round(sum(taxable) * rate, 2) end as amount,
         output_account_id, input_account_id
  from expanded
  group by code, name, rate, output_account_id, input_account_id, sort_order
  order by sort_order, code;
$$;

-- ---------------------------------------------------------------- pricing
create or replace function resolve_price_rule(p_product uuid, p_tier uuid)
returns table (method price_method, value numeric, rounding rounding_rule, tax_inclusive boolean)
language sql stable security definer set search_path = public, extensions as $$
  with p as (select id, category_id from products where id = p_product),
       t as (select * from price_tiers where id = p_tier),
       pr as (select * from price_rules where price_tier_id = p_tier and product_id = p_product),
       cr as (select r.* from price_rules r, p where r.price_tier_id = p_tier and r.category_id = p.category_id)
  select coalesce(pr.method, cr.method, t.method),
         coalesce(pr.value, cr.value, t.value),
         coalesce(pr.rounding, cr.rounding, t.rounding),
         t.tax_inclusive
  from t left join pr on true left join cr on true;
$$;

-- Proposed price for a product in a tier from its current average cost (null when manual).
create or replace function proposed_price(p_product uuid, p_tier uuid, p_cost numeric default null) returns numeric
language plpgsql stable security definer set search_path = public, extensions as $$
declare r record; p products%rowtype; v numeric; v_rates numeric;
begin
  select * into p from products where id = p_product;
  select * into r from resolve_price_rule(p_product, p_tier);
  v := compute_tier_price(coalesce(p_cost, p.avg_cost), r.method, r.value, 'none');
  if v is null then return null; end if;
  if r.tax_inclusive then
    v_rates := tax_rate_sum(p.org_id, p.tax_class, local_today(p.org_id));
    v := v * (1 + v_rates);
  end if;
  return apply_rounding(v, coalesce(r.rounding, 'none'));
end $$;

-- Recalculate computed (non-manual) prices. Mode 'auto' writes prices; 'approval' queues them.
create or replace function recalculate_prices(p_product uuid default null, p_force_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_org uuid := coalesce(auth_org_id(), (select org_id from products where id = p_product));
  v_mode text; r record; v_new numeric; v_applied integer := 0; v_queued integer := 0;
begin
  -- called directly by a user (not from the cost-change trigger): needs pricing rights
  if auth.uid() is not null and pg_trigger_depth() = 0 and not (has_permission('pricing.edit') or has_permission('pricing.override')) then
    raise exception 'Permission denied: pricing.edit is required' using errcode = '42501';
  end if;
  v_mode := case when p_force_apply then 'auto' else setting_text(v_org, 'price_recalc_mode', 'auto') end;
  for r in
    select p.id as product_id, p.avg_cost, t.id as tier_id, pp.price as current_price, pp.is_manual
    from products p cross join price_tiers t
    left join product_prices pp on pp.product_id = p.id and pp.price_tier_id = t.id
    where p.org_id = v_org and t.org_id = v_org and p.is_active and not p.is_service
      and (p_product is null or p.id = p_product)
  loop
    if coalesce(r.is_manual, false) then continue; end if;
    v_new := proposed_price(r.product_id, r.tier_id, r.avg_cost);
    if v_new is null or v_new = r.current_price then continue; end if;
    if v_mode = 'approval' and r.current_price is not null then
      insert into price_recalc_queue(org_id, product_id, price_tier_id, current_price, proposed_price, cost_basis)
      values (v_org, r.product_id, r.tier_id, r.current_price, v_new, r.avg_cost)
      on conflict (product_id, price_tier_id) where status = 'pending'
      do update set proposed_price = excluded.proposed_price, cost_basis = excluded.cost_basis, created_at = now();
      v_queued := v_queued + 1;
    else
      insert into product_prices(org_id, product_id, price_tier_id, price, is_manual, computed_from_cost)
      values (v_org, r.product_id, r.tier_id, v_new, false, r.avg_cost)
      on conflict (product_id, price_tier_id) do update set price = excluded.price, computed_from_cost = excluded.computed_from_cost,
        effective_from = now(), is_manual = false;
      insert into price_history(org_id, product_id, price_tier_id, old_price, new_price, cost_basis, reason, changed_by)
      values (v_org, r.product_id, r.tier_id, r.current_price, v_new, r.avg_cost, 'Recalculated from cost', auth.uid());
      v_applied := v_applied + 1;
    end if;
  end loop;
  return jsonb_build_object('applied', v_applied, 'queued', v_queued);
end $$;

create or replace function decide_price_changes(p_ids uuid[], p_approve boolean) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare q record; n integer := 0;
begin
  perform require_permission('pricing.approve');
  for q in select * from price_recalc_queue where id = any(p_ids) and status = 'pending' and org_id = auth_org_id() for update loop
    if p_approve then
      insert into product_prices(org_id, product_id, price_tier_id, price, is_manual, computed_from_cost)
      values (q.org_id, q.product_id, q.price_tier_id, q.proposed_price, false, q.cost_basis)
      on conflict (product_id, price_tier_id) do update set price = excluded.price, computed_from_cost = excluded.computed_from_cost, effective_from = now();
      insert into price_history(org_id, product_id, price_tier_id, old_price, new_price, cost_basis, reason, changed_by)
      values (q.org_id, q.product_id, q.price_tier_id, q.current_price, q.proposed_price, q.cost_basis, 'Approved recalculation', auth.uid());
    end if;
    update price_recalc_queue set status = case when p_approve then 'approved'::approval_status else 'rejected'::approval_status end,
           decided_by = auth.uid(), decided_at = now() where id = q.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function set_manual_price(p_product uuid, p_tier uuid, p_price numeric, p_reason text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_old numeric; v_org uuid := auth_org_id();
begin
  perform require_permission('pricing.override');
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required for manual prices'; end if;
  if p_price is not null and p_price < 0 then raise exception 'Price cannot be negative'; end if;
  select price into v_old from product_prices where product_id = p_product and price_tier_id = p_tier;
  if p_price is null then
    -- clear the override and go back to the computed price
    update product_prices set is_manual = false where product_id = p_product and price_tier_id = p_tier;
    perform recalculate_prices(p_product, true);
    return;
  end if;
  insert into product_prices(org_id, product_id, price_tier_id, price, is_manual)
  values (v_org, p_product, p_tier, round(p_price, 2), true)
  on conflict (product_id, price_tier_id) do update set price = excluded.price, is_manual = true, effective_from = now();
  insert into price_history(org_id, product_id, price_tier_id, old_price, new_price, reason, changed_by)
  values (v_org, p_product, p_tier, v_old, round(p_price, 2), 'Manual: ' || p_reason, auth.uid());
end $$;

-- Cost change → recalculation (auto or queued, per setting).
create or replace function trg_product_cost_changed() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.avg_cost is distinct from old.avg_cost then
    perform recalculate_prices(new.id, false);
  end if;
  return new;
end $$;
create trigger products_cost_changed after update of avg_cost on products for each row execute function trg_product_cost_changed();

-- Price of a product for a tier on a date, applying active promotions (lowest wins).
create or replace function tier_price(p_product uuid, p_tier uuid, p_at timestamptz default now()) returns numeric
language sql stable security definer set search_path = public, extensions as $$
  with base as (select price from product_prices where product_id = p_product and price_tier_id = p_tier),
       promo as (
         select min(coalesce(pr.fixed_price, round((select price from base) * (1 - pr.discount_pct / 100), 2))) as price
         from promotions pr join products p on p.id = p_product
         where pr.is_active and p_at between pr.starts_at and pr.ends_at
           and (pr.price_tier_id is null or pr.price_tier_id = p_tier)
           and (pr.product_id = p_product or (pr.product_id is null and (pr.category_id is null or pr.category_id = p.category_id)))
       )
  select case when (select price from promo) is not null and (select price from promo) < (select price from base)
              then (select price from promo) else (select price from base) end;
$$;
