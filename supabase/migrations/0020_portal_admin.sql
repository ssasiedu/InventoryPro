-- 0020_portal_admin.sql
-- First admin bootstrap, user administration, session helpers, public shop/portal endpoints, demo reset, backup list.
set search_path to public, extensions;

-- ---------------------------------------------------------------- bootstrap and users
-- Run once from the SQL editor after signing up: select bootstrap_super_admin('you@company.com');
create or replace function bootstrap_super_admin(p_email text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_user uuid; v_org uuid; v_role uuid; v_default uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(p_email);
  if v_user is null then raise exception 'No Supabase Auth user with email %; sign up or invite the user first', p_email; end if;
  select id into v_org from organizations order by created_at limit 1;
  if v_org is null then
    insert into organizations(legal_name, trading_name) values ('My Company Ltd', 'My Company') returning id into v_org;
    perform seed_org_defaults(v_org);
  end if;
  select id into v_role from roles where org_id = v_org and code = 'SUPER_ADMIN';
  select id into v_default from branches where org_id = v_org order by code limit 1;
  insert into profiles(id, org_id, full_name, email, default_branch_id, selected_branch_id, must_change_password, is_active)
  values (v_user, v_org, coalesce((select raw_user_meta_data ->> 'full_name' from auth.users where id = v_user), split_part(p_email, '@', 1)),
          p_email, v_default, null, false, true)
  on conflict (id) do update set org_id = excluded.org_id, is_active = true;
  insert into user_roles(user_id, role_id, org_id) values (v_user, v_role, v_org) on conflict do nothing;
  insert into user_branches(user_id, branch_id, org_id, is_default, is_manager)
  select v_user, b.id, v_org, b.id = v_default, true from branches b where b.org_id = v_org on conflict do nothing;
  insert into audit_log(org_id, table_name, record_id, action, new_values) values (v_org, 'profiles', v_user, 'BOOTSTRAP_ADMIN', jsonb_build_object('email', p_email));
  return jsonb_build_object('user_id', v_user, 'org_id', v_org, 'role', 'SUPER_ADMIN');
end $$;
revoke execute on function bootstrap_super_admin(text) from public, anon, authenticated;

-- Sets up (or updates) a staff profile for an existing Auth user. Called by the admin-users Edge Function with the admin's JWT.
-- p: {"user_id","full_name","email","phone","role_codes":[..],"branch_ids":[..],"default_branch_id","manager_branch_ids":[..],"max_discount_pct","is_active","employee_id"}
create or replace function upsert_staff_user(p jsonb) returns profiles
language plpgsql security definer set search_path = public, extensions as $$
declare v_org uuid := auth_org_id(); v_user uuid := (p ->> 'user_id')::uuid; pr profiles%rowtype; r text; b text;
begin
  perform require_permission('users.manage');
  if exists (select 1 from profiles where id = v_user and org_id <> v_org) then raise exception 'User belongs to another organisation'; end if;
  if (p -> 'role_codes') ? 'SUPER_ADMIN' and not has_permission('admin.all') then raise exception 'Only a Super Admin can grant Super Admin'; end if;
  insert into profiles(id, org_id, full_name, email, phone, default_branch_id, selected_branch_id, max_discount_pct, is_active, employee_id, must_change_password)
  values (v_user, v_org, p ->> 'full_name', p ->> 'email', p ->> 'phone', (p ->> 'default_branch_id')::uuid, (p ->> 'default_branch_id')::uuid,
          coalesce((p ->> 'max_discount_pct')::numeric, 0), coalesce((p ->> 'is_active')::boolean, true), nullif(p ->> 'employee_id', '')::uuid, true)
  on conflict (id) do update set full_name = excluded.full_name, email = excluded.email, phone = excluded.phone,
    default_branch_id = excluded.default_branch_id, max_discount_pct = excluded.max_discount_pct, is_active = excluded.is_active,
    employee_id = excluded.employee_id
  returning * into pr;
  if p ? 'role_codes' then
    delete from user_roles where user_id = v_user;
    for r in select jsonb_array_elements_text(p -> 'role_codes') loop
      insert into user_roles(user_id, role_id, org_id) select v_user, id, v_org from roles where org_id = v_org and code = r;
    end loop;
  end if;
  if p ? 'branch_ids' then
    delete from user_branches where user_id = v_user;
    for b in select jsonb_array_elements_text(p -> 'branch_ids') loop
      insert into user_branches(user_id, branch_id, org_id, is_default, is_manager)
      values (v_user, b::uuid, v_org, b::uuid = (p ->> 'default_branch_id')::uuid,
              coalesce((p -> 'manager_branch_ids') ? b, false));
    end loop;
  end if;
  return pr;
end $$;

create or replace function set_selected_branch(p_branch uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_branch is null and not has_all_branches() then raise exception 'Only all-branch users can view the consolidated company'; end if;
  if p_branch is not null and not can_access_branch(p_branch) then raise exception 'Branch access denied' using errcode = '42501'; end if;
  update profiles set selected_branch_id = p_branch where id = auth.uid();
end $$;

create or replace function update_my_profile(p jsonb) returns profiles
language plpgsql security definer set search_path = public, extensions as $$
declare pr profiles%rowtype;
begin
  update profiles set full_name = coalesce(nullif(p ->> 'full_name', ''), full_name), phone = coalesce(p ->> 'phone', phone),
         print_format = coalesce(p ->> 'print_format', print_format), ui_prefs = ui_prefs || coalesce(p -> 'ui_prefs', '{}'::jsonb)
   where id = auth.uid() returning * into pr;
  return pr;
end $$;

create or replace function mark_password_changed() returns void
language sql security definer set search_path = public, extensions as $$
  update profiles set must_change_password = false where id = auth.uid();
$$;

create or replace function record_login(p_ip text default null, p_agent text default null, p_method text default 'password') returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare pr profiles%rowtype;
begin
  select * into pr from profiles where id = auth.uid();
  insert into login_history(org_id, user_id, ip, user_agent, method) values (coalesce(pr.org_id, auth_org_id()), auth.uid(), p_ip, p_agent, p_method);
  update profiles set last_login_at = now() where id = auth.uid();
  return jsonb_build_object('must_change_password', coalesce(pr.must_change_password, false), 'is_active', coalesce(pr.is_active, true));
end $$;

-- Everything the shell needs after login, in one call.
create or replace function my_session() returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare pr profiles%rowtype; v jsonb; pi portal_identities%rowtype;
begin
  select * into pi from portal_identities where user_id = auth.uid();
  select * into pr from profiles where id = auth.uid();
  if pr.id is null and pi.user_id is null then return jsonb_build_object('kind', 'none'); end if;
  v := jsonb_build_object(
    'kind', case when pr.id is not null then 'staff' else pi.kind::text end,
    'profile', case when pr.id is not null then to_jsonb(pr) - 'pin_hash' end,
    'portal', to_jsonb(pi),
    'org', (select to_jsonb(o) from organizations o where o.id = coalesce(pr.org_id, pi.org_id)),
    'permissions', coalesce((select jsonb_agg(distinct rp.permission_code) from user_roles ur join role_permissions rp on rp.role_id = ur.role_id where ur.user_id = auth.uid()), '[]'::jsonb),
    'roles', coalesce((select jsonb_agg(r.code) from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = auth.uid()), '[]'::jsonb),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'code', b.code, 'name', b.name, 'is_default', coalesce(ub.is_default, false),
                                                              'is_manager', coalesce(ub.is_manager, false)) order by b.code)
                          from branches b left join user_branches ub on ub.branch_id = b.id and ub.user_id = auth.uid()
                          where b.org_id = coalesce(pr.org_id, pi.org_id) and b.is_active and b.id = any(user_branch_ids())), '[]'::jsonb),
    'all_branches', has_all_branches(),
    'settings', coalesce((select jsonb_object_agg(key, value) from settings where org_id = coalesce(pr.org_id, pi.org_id) and branch_id is null
                          and key not like 'secret%'), '{}'::jsonb),
    'has_pin', pr.pin_hash is not null);
  return v;
end $$;

create or replace function mark_printed(p_doc_type text, p_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_doc_type = 'sales_invoice' then
    update sales_invoices set print_count = print_count + 1 where id = p_id and org_id = auth_org_id() and can_access_branch(branch_id);
  end if;
  insert into audit_log(org_id, table_name, record_id, action, actor) values (auth_org_id(), p_doc_type, p_id, 'PRINT', auth.uid());
end $$;

create or replace function warranty_lookup(p_serial text) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('serial', s.serial_no, 'product', p.sku || ' – ' || p.name, 'status', s.status, 'sold_on', s.sold_on,
           'warranty_until', s.warranty_until, 'in_warranty', s.warranty_until >= current_date, 'customer', c.display_name,
           'invoice', i.doc_no, 'branch', b.code, 'duplicate_warning', s.duplicate_warning) order by s.created_at desc), '[]'::jsonb)
  from serial_register s join products p on p.id = s.product_id left join customers c on c.id = s.customer_id
  left join sales_invoices i on i.id = s.invoice_id left join branches b on b.id = s.branch_id
  where s.org_id = auth_org_id() and s.serial_no ilike p_serial and has_permission('sales.view');
$$;

create or replace function check_serials(p_product uuid, p_serials text[]) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('serial', s.serial_no, 'status', s.status, 'invoice', i.doc_no, 'sold_on', s.sold_on)), '[]'::jsonb)
  from serial_register s left join sales_invoices i on i.id = s.invoice_id
  where s.org_id = auth_org_id() and s.product_id = p_product and s.serial_no = any(p_serials) and s.status = 'sold';
$$;

-- ---------------------------------------------------------------- public shop (anon)
create or replace function shop_company() returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('name', coalesce(o.trading_name, o.legal_name), 'logo', o.logo_light_path, 'logo_dark', o.logo_dark_path, 'phone', o.phone,
           'email', o.email, 'currency', o.base_currency,
           'theme', (select value from settings where org_id = o.id and branch_id is null and key = 'theme'),
           'store_enabled', coalesce((select (value #>> '{}')::boolean from settings where org_id = o.id and branch_id is null and key = 'store_enabled'), true),
           'branches', (select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'name', name, 'address', address, 'phone', phone) order by code)
                        from branches where org_id = o.id and is_active))
  from organizations o order by o.created_at limit 1;
$$;

create or replace function shop_catalog(p_branch uuid default null, p_search text default null, p_category uuid default null,
                                        p_limit integer default 24, p_offset integer default 0)
returns table (id uuid, sku text, name text, description text, category text, category_id uuid, brand text, image text, price numeric,
               price_includes_tax boolean, availability text, total_count bigint)
language sql stable security definer set search_path = public, extensions as $$
  with org as (select id from organizations order by created_at limit 1),
  tier as (select coalesce((select c.price_tier_id from customers c where c.id = auth_customer_id()),
                           (select t.id from price_tiers t where t.org_id = (select id from org) and t.code = 'GENERAL')) as id),
  p as (
    select pr.*, pc.name as cat_name,
           (select coalesce(sum(sb.qty - sb.reserved_qty), 0) from stock_balances sb join bins b on b.id = sb.bin_id and b.is_sellable
             where sb.product_id = pr.id and (p_branch is null or sb.branch_id = p_branch)) as avail,
           coalesce((select rl.reorder_level from product_reorder_levels rl where rl.product_id = pr.id and rl.branch_id = p_branch), pr.default_reorder_level) as low
    from products pr left join product_categories pc on pc.id = pr.category_id
    where pr.org_id = (select id from org) and pr.is_active and pr.show_in_store and not pr.is_service
      and (p_category is null or pr.category_id = p_category)
      and (p_search is null or pr.name ilike '%' || p_search || '%' or pr.sku ilike p_search || '%' or pr.brand ilike '%' || p_search || '%'))
  select p.id, p.sku, p.name, p.description, p.cat_name, p.category_id, p.brand, coalesce(p.thumb_path, p.primary_image_path),
         tier_price(p.id, (select id from tier)), (select tax_inclusive from price_tiers where id = (select id from tier)),
         case when p.avail <= 0 then 'out' when p.avail <= greatest(p.low, 3) then 'low' else 'in_stock' end,
         count(*) over ()
  from p where tier_price(p.id, (select id from tier)) is not null
  order by (p.avail > 0) desc, p.name limit least(p_limit, 100) offset p_offset;
$$;

create or replace function shop_categories() returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name), '[]'::jsonb)
  from product_categories c where c.org_id = (select id from organizations order by created_at limit 1)
    and exists (select 1 from products p where p.category_id = c.id and p.is_active and p.show_in_store);
$$;

-- Portal customers place orders; prices come from their tier, never the client.
-- p: {"branch_id","fulfilment":"pickup|delivery","delivery_address","pay_method":"online|on_delivery","notes","lines":[{"product_id","qty"}]}
create or replace function place_online_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c customers%rowtype; o online_orders%rowtype; l jsonb; i integer := 0; pr products%rowtype; v_price numeric; v_incl boolean;
        v_lines jsonb := '[]'::jsonb; v_calc jsonb; v_branch uuid := (p ->> 'branch_id')::uuid; v_charge numeric := 0; r record; v_link text;
begin
  select * into c from customers where id = auth_customer_id();
  if not found then raise exception 'Please log in to place an order'; end if;
  if not exists (select 1 from branches where id = v_branch and org_id = c.org_id and is_active) then raise exception 'Choose a branch'; end if;
  if jsonb_array_length(coalesce(p -> 'lines', '[]'::jsonb)) = 0 then raise exception 'Your cart is empty'; end if;
  select tax_inclusive into v_incl from price_tiers where id = c.price_tier_id;
  if p ->> 'fulfilment' = 'delivery' then
    if coalesce(trim(p ->> 'delivery_address'), '') = '' then raise exception 'Enter a delivery address'; end if;
    v_charge := setting_num(c.org_id, 'store_delivery_charge', 0, v_branch);
  end if;
  insert into online_orders(org_id, branch_id, doc_no, customer_id, contact_name, contact_phone, fulfilment, delivery_address, pay_method, notes, delivery_charge,
                            status_history, created_by)
  values (c.org_id, v_branch, next_doc_number(c.org_id, v_branch, 'ORD'), c.id, c.display_name,
          coalesce((select phone from portal_identities where user_id = auth.uid()), c.phone), coalesce(p ->> 'fulfilment', 'pickup'),
          p ->> 'delivery_address', coalesce(p ->> 'pay_method', 'on_delivery'), p ->> 'notes', v_charge,
          jsonb_build_array(jsonb_build_object('status', 'new', 'at', now())), auth.uid())
  returning * into o;
  for l in select * from jsonb_array_elements(p -> 'lines') loop
    i := i + 1;
    select * into pr from products where id = (l ->> 'product_id')::uuid and org_id = c.org_id and is_active and show_in_store;
    if not found then raise exception 'A product in your cart is no longer available'; end if;
    v_price := tier_price(pr.id, c.price_tier_id);
    if v_price is null then raise exception '% is not available online', pr.name; end if;
    if (l ->> 'qty')::numeric <= 0 or (l ->> 'qty')::numeric > 1000 then raise exception 'Invalid quantity for %', pr.name; end if;
    insert into online_order_lines(org_id, order_id, line_no, product_id, qty, unit_price, price_includes_tax)
    values (c.org_id, o.id, i, pr.id, (l ->> 'qty')::numeric, v_price, v_incl);
    v_lines := v_lines || jsonb_build_object('qty', (l ->> 'qty')::numeric, 'unit_price', v_price, 'tax_class', pr.tax_class, 'price_includes_tax', v_incl);
  end loop;
  if v_charge > 0 then v_lines := v_lines || jsonb_build_object('qty', 1, 'unit_price', v_charge, 'tax_class', 'standard', 'price_includes_tax', false); end if;
  v_calc := calc_document(c.org_id, local_today(c.org_id), c.is_tax_exempt, v_lines, 0);
  update online_orders set subtotal = (v_calc ->> 'subtotal')::numeric, tax_total = (v_calc ->> 'tax_total')::numeric,
         grand_total = (v_calc ->> 'grand_total')::numeric where id = o.id returning * into o;
  v_link := setting_text(c.org_id, 'app_base_url', '') || '/app/sales/online-orders/' || o.id;
  perform notify_permission(c.org_id, v_branch, 'sales.online_orders', 'online_order.new', 'New online order ' || o.doc_no,
    c.display_name || ' – GHS ' || to_char(o.grand_total, 'FM999,999,990.00'), '/app/sales/online-orders/' || o.id);
  for r in select distinct pf.phone from user_branches ub join profiles pf on pf.id = ub.user_id
           where ub.branch_id = v_branch and ub.is_manager and pf.is_active and pf.phone is not null loop
    perform enqueue_sms(c.org_id, v_branch, 'online_order_new', r.phone,
      jsonb_build_object('doc_no', o.doc_no, 'customer', c.display_name, 'amount', to_char(o.grand_total, 'FM999,999,990.00'), 'link', v_link),
      'online_order', o.id, null);
  end loop;
  perform enqueue_sms(c.org_id, v_branch, 'order_status', o.contact_phone,
    jsonb_build_object('doc_no', o.doc_no, 'status', 'received', 'customer', c.display_name), 'online_order', o.id, c.id);
  return jsonb_build_object('id', o.id, 'doc_no', o.doc_no, 'grand_total', o.grand_total, 'pay_method', o.pay_method);
end $$;

-- ---------------------------------------------------------------- customer portal
create or replace function portal_summary() returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('customer', jsonb_build_object('id', c.id, 'name', c.display_name, 'code', c.code, 'tier', t.name, 'loyalty_points', c.loyalty_points),
           'balance', v.balance, 'overdue', v.overdue, 'credit_limit', v.credit_limit, 'available_credit', v.available_credit,
           'advance_balance', v.advance_balance, 'pending_cheques', v.pending_cheques,
           'open_invoices', (select count(*) from v_invoice_balances b where b.customer_id = c.id and b.balance_due > 0))
  from customers c join price_tiers t on t.id = c.price_tier_id join v_customer_balances v on v.customer_id = c.id
  where c.id = auth_customer_id();
$$;

create or replace function portal_statement(p_from date, p_to date) returns setof jsonb
language sql stable security definer set search_path = public, extensions as $$
  select to_jsonb(s) from rpt_customer_statement(auth_customer_id(), p_from, p_to) s where auth_customer_id() is not null;
$$;
create or replace function portal_statement_detailed(p_from date, p_to date) returns setof jsonb
language sql stable security definer set search_path = public, extensions as $$
  select to_jsonb(s) from rpt_customer_statement_detailed(auth_customer_id(), p_from, p_to) s where auth_customer_id() is not null;
$$;
create or replace function portal_invoices() returns setof jsonb
language sql stable security definer set search_path = public, extensions as $$
  select to_jsonb(b) || jsonb_build_object('public_token', i.public_token, 'branch', br.name)
  from v_invoice_balances b join sales_invoices i on i.id = b.invoice_id join branches br on br.id = b.branch_id
  where b.customer_id = auth_customer_id() order by b.doc_date desc;
$$;

-- Public "pay this invoice" page behind the printed QR code / SMS link (token = unguessable public_token).
create or replace function public_invoice(p_token text) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('invoice_id', i.id, 'doc_no', i.doc_no, 'doc_date', i.doc_date, 'due_date', i.due_date, 'customer', c.display_name,
           'grand_total', i.grand_total, 'balance_due', coalesce(b.balance_due, 0), 'status', i.status,
           'company', (select coalesce(trading_name, legal_name) from organizations where id = i.org_id),
           'branch', (select name from branches where id = i.branch_id),
           'lines', (select jsonb_agg(jsonb_build_object('description', description, 'qty', qty, 'unit_price', unit_price)) from sales_invoice_lines where invoice_id = i.id))
  from sales_invoices i join customers c on c.id = i.customer_id left join v_invoice_balances b on b.invoice_id = i.id
  where i.public_token = p_token and i.status = 'posted';
$$;

grant execute on function shop_company() to anon;
grant execute on function shop_catalog(uuid, text, uuid, integer, integer) to anon;
grant execute on function shop_categories() to anon;
grant execute on function public_invoice(text) to anon;

-- ---------------------------------------------------------------- demo reset and backup
-- Wipes transactions (keeps masters, settings, users) and re-creates the demo set. Only when demo mode is on.
create or replace function reset_demo() returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_org uuid := auth_org_id();
begin
  perform require_permission('admin.all');
  if not setting_bool(v_org, 'demo_mode', false) then raise exception 'Demo reset is only available when demo mode is on (Settings → Business rules)'; end if;
  if (select count(*) from organizations) > 1 then raise exception 'Demo reset is disabled on multi-company deployments'; end if;
  -- vehicles is the only master that points at a transaction table; detach it so TRUNCATE (no CASCADE) can run
  alter table vehicles drop constraint vehicles_issue_fk;
  update vehicles set current_issue_id = null where org_id = v_org;
  truncate table stock_ledger, stock_balances, journal_lines, journals, receipt_allocations, receipts, customer_refunds, cheque_events, cheques,
    hubtel_transactions, sales_invoices, job_orders, sales_invoice_line_serials, sales_invoice_taxes, sales_invoice_lines, discount_overrides, credit_note_lines, credit_notes,
    delivery_notes, online_order_lines, online_orders, proforma_lines, proformas, till_sessions, stock_document_lines, transfer_receipts,
    transfer_discrepancies, stock_count_lines, stock_counts, stock_documents, serial_register, grn_lines, grns, landed_costs, vendor_payment_allocations,
    wht_certificates, issued_cheques, vendor_payments, vendor_bill_lines, vendor_bills, debit_note_lines, debit_notes, purchase_order_lines,
    purchase_orders, purchase_requisition_lines, purchase_requisitions, expenses, account_transfers, bank_statement_lines, bank_statements,
    reconciliations, proof_of_delivery, waybills, job_order_items, driver_earnings, driver_payout_lines, driver_payouts, fuel_logs, work_order_lines,
    work_orders, vehicle_issues, attendance_corrections, attendance_logs, attendance_months, approvals, approval_log, sms_queue, sms_log,
    notifications, ticket_messages, tickets, survey_responses, survey_invitations, crm_activities, crm_stage_history, cost_history, price_history,
    price_recalc_queue
    restart identity;
  alter table vehicles add constraint vehicles_issue_fk foreign key (current_issue_id) references vehicle_issues(id);
  update number_sequences set next_no = 1 where org_id = v_org;
  update customers set bounced_cheque_count = 0, loyalty_points = 0 where org_id = v_org;
  update vehicles set status = 'available', current_issue_id = null where org_id = v_org;
  perform load_demo_opening_stock(v_org);
  perform load_demo_transactions(v_org);
  return jsonb_build_object('status', 'reset');
end $$;

-- Placeholders replaced by seed.sql with the real demo loaders (keeps reset_demo working without seed data).
create or replace function load_demo_opening_stock(p_org uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  raise notice 'Demo opening-stock loader not installed; run supabase/seed.sql';
end $$;

create or replace function load_demo_transactions(p_org uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  raise notice 'Demo loader not installed; run supabase/seed.sql';
end $$;
revoke execute on function load_demo_transactions(uuid) from authenticated;

-- Tables an admin can export for a full backup (everything with org_id; RLS limits rows to the caller's org).
create or replace function backup_tables() returns setof text
language sql stable security definer set search_path = public, extensions as $$
  select c.table_name::text from information_schema.columns c join information_schema.tables t on t.table_name = c.table_name and t.table_schema = c.table_schema
  where c.table_schema = 'public' and c.column_name = 'org_id' and t.table_type = 'BASE TABLE' and has_permission('backup.export')
    and c.table_name not in ('otp_requests')
  order by 1;
$$;

-- Generic cancel with permission mapping (overrides the 0006 version).
create or replace function cancel_document(p_table text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_perm text;
begin
  v_perm := case p_table
    when 'stock_documents' then 'inventory.edit' when 'stock_counts' then 'inventory.count'
    when 'sales_invoices' then 'sales.edit' when 'proformas' then 'sales.edit' when 'credit_notes' then 'sales.returns'
    when 'receipts' then 'payments.edit' when 'journals' then 'finance.edit' when 'expenses' then 'expenses.edit'
    when 'purchase_orders' then 'purchasing.edit' when 'purchase_requisitions' then 'purchasing.edit' when 'grns' then 'purchasing.grn'
    when 'landed_costs' then 'purchasing.grn' when 'vendor_bills' then 'purchasing.bill' when 'vendor_payments' then 'purchasing.pay'
    when 'debit_notes' then 'purchasing.bill' when 'job_orders' then 'fleet.edit' when 'driver_payouts' then 'fleet.payout.run'
    when 'account_transfers' then 'finance.edit'
    else null end;
  if v_perm is null then raise exception 'Unsupported document type %', p_table; end if;
  perform require_permission(v_perm);
  if p_table = 'job_orders' then
    update job_orders set status = 'cancelled', cancel_reason = p_reason
     where id = p_id and org_id = auth_org_id() and status in ('draft', 'assigned', 'accepted') and can_access_branch(branch_id);
    if not found then raise exception 'Only jobs that have not started can be cancelled'; end if;
    return;
  end if;
  if p_table = 'purchase_orders' then
    if coalesce(trim(p_reason), '') = '' then raise exception 'A cancellation reason is required'; end if;
    update purchase_orders set status = 'cancelled', cancel_reason = p_reason
     where id = p_id and org_id = auth_org_id() and status in ('draft', 'approved', 'sent') and can_access_branch(branch_id)
       and not exists (select 1 from purchase_order_lines where po_id = p_id and received_qty > 0);
    if not found then raise exception 'Only POs with nothing received can be cancelled'; end if;
    return;
  end if;
  perform cancel_document_generic(p_table, p_id, p_reason);
end $$;
revoke execute on function cancel_document_generic(text, uuid, text) from authenticated;
alter table stock_counts add column if not exists cancel_reason text;

grant execute on function upsert_staff_user(jsonb), set_selected_branch(uuid), update_my_profile(jsonb), mark_password_changed(),
  record_login(text, text, text), my_session(), mark_printed(text, uuid), warranty_lookup(text), check_serials(uuid, text[]),
  place_online_order(jsonb), portal_summary(), portal_statement(date, date), portal_statement_detailed(date, date), portal_invoices(),
  reset_demo(), backup_tables(), cancel_document(text, uuid, text) to authenticated;
