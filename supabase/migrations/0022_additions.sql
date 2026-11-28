-- Small additions used by the web app and Edge Functions.
set search_path to public, extensions;

-- Re-issue a driver's waybill link (old links stay valid until they expire) and SMS it again.
create or replace function resend_waybill_link(p_job uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare j job_orders%rowtype; dr drivers%rowtype; v_token text; v_link text;
begin
  select * into j from job_orders where id = p_job;
  if not found or j.org_id <> auth_org_id() then raise exception 'Job not found'; end if;
  perform require_permission('fleet.edit');
  perform require_branch(j.branch_id);
  if j.status not in ('assigned', 'accepted', 'in_transit') then raise exception 'Only assigned or active jobs have a waybill link'; end if;
  select * into dr from drivers where id = j.driver_id;
  v_token := issue_waybill(p_job);
  v_link := setting_text(j.org_id, 'app_base_url', '') || '/driver/w/' || v_token;
  perform enqueue_sms(j.org_id, j.branch_id, 'waybill_link', dr.phone,
    jsonb_build_object('driver', dr.full_name, 'doc_no', j.doc_no, 'destination', coalesce(j.destination, ''), 'link', v_link,
                       'scheduled', coalesce(to_char(j.scheduled_at at time zone 'Africa/Accra', 'DD/MM HH24:MI'), 'today')),
    'job_order', j.id, null);
  return jsonb_build_object('status', 'sent', 'waybill_link', v_link);
end $$;

-- Lets the app embed the staff author's name on ticket messages.
alter table ticket_messages add constraint ticket_messages_author_user_fkey foreign key (author_user) references profiles(id);

-- One product for the online store page, with its gallery (public data only; price is the visitor's tier price).
create or replace function shop_product(p_id uuid, p_branch uuid default null) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select to_jsonb(x) || jsonb_build_object(
           'images', coalesce((select jsonb_agg(coalesce(i.path, i.thumb_path) order by i.is_primary desc, i.sort_order) from product_images i where i.product_id = x.id), '[]'::jsonb))
  from (
    select pr.id, pr.sku, pr.name, pr.description, pc.name as category, pr.category_id, pr.brand, coalesce(pr.primary_image_path, pr.thumb_path) as image,
           tier_price(pr.id, t.id) as price, t.tax_inclusive as price_includes_tax,
           case when coalesce((select sum(sb.qty - sb.reserved_qty) from stock_balances sb join bins b on b.id = sb.bin_id and b.is_sellable
                               where sb.product_id = pr.id and (p_branch is null or sb.branch_id = p_branch)), 0) <= 0 then 'out' else 'in_stock' end as availability
    from products pr
    left join product_categories pc on pc.id = pr.category_id
    cross join lateral (select coalesce((select c2.price_tier_id from customers c2 where c2.id = auth_customer_id()),
                                        (select t2.id from price_tiers t2 where t2.org_id = pr.org_id and t2.code = 'GENERAL')) as tid) tt
    join price_tiers t on t.id = tt.tid
    where pr.id = p_id and pr.is_active and pr.show_in_store and not pr.is_service
      and pr.org_id = (select id from organizations order by created_at limit 1)
  ) x where x.price is not null
  limit 1;
$$;

-- Fuel request from the driver app (or a fleet officer). Approval and posting stay with issue_fuel().
create or replace function request_fuel(p_vehicle uuid, p_litres numeric, p_unit_price numeric, p_odometer numeric default null,
                                        p_station text default null, p_notes text default null, p_job uuid default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v vehicles%rowtype; v_driver uuid := auth_driver_id(); v_id uuid;
begin
  select * into v from vehicles where id = p_vehicle;
  if not found or v.org_id <> coalesce(auth_org_id(), (select org_id from drivers where id = v_driver)) then raise exception 'Vehicle not found'; end if;
  if v_driver is not null then
    if not exists (select 1 from drivers where id = v_driver and (assigned_vehicle_id = p_vehicle
                   or exists (select 1 from job_orders where driver_id = v_driver and vehicle_id = p_vehicle and status in ('assigned', 'accepted', 'in_transit')))) then
      raise exception 'You can only request fuel for your own vehicle';
    end if;
  else
    perform require_permission('fleet.edit');
    perform require_branch(v.branch_id);
  end if;
  if coalesce(p_litres, 0) <= 0 then raise exception 'Enter the litres'; end if;
  if coalesce(p_unit_price, -1) < 0 then raise exception 'Enter the price per litre'; end if;
  insert into fuel_logs(org_id, branch_id, vehicle_id, driver_id, job_id, status, litres, unit_price, station, odometer_km, filled_on, notes, created_by)
  values (v.org_id, v.branch_id, p_vehicle, v_driver, p_job, 'requested', p_litres, p_unit_price, p_station, p_odometer, local_today(v.org_id), p_notes, auth.uid())
  returning id into v_id;
  perform notify_permission(v.org_id, v.branch_id, 'fleet.edit', 'fuel.requested', 'Fuel request: ' || v.registration_no,
    p_litres::text || ' litres', '/app/fleet/fuel');
  return v_id;
end $$;

-- Drivers can see the waybill numbers of their own jobs (token hashes stay hidden by column grants).
create policy portal_driver on waybills for select to authenticated
  using (exists (select 1 from job_orders j where j.id = waybills.job_id and j.driver_id = auth_driver_id()));

-- Staff app check-in selfies: <org>/<branch>/selfie/<employee_id>/<file>
create policy "employee selfies" on storage.objects for insert to authenticated
  with check (bucket_id = 'employee-docs' and (string_to_array(name, '/'))[3] = 'selfie'
              and (string_to_array(name, '/'))[4] = auth_employee_id()::text);

-- Service-role only: a payment started from the public "pay this invoice" link (no login; the token is the secret).
create or replace function hubtel_create_public(p_token text, p_kind text, p_amount numeric, p_phone text, p_network text default null)
returns hubtel_transactions
language plpgsql security definer set search_path = public, extensions as $$
declare inv record; t hubtel_transactions%rowtype;
begin
  if p_kind not in ('checkout', 'receive_money') then raise exception 'Invalid kind'; end if;
  select i.id, i.org_id, i.branch_id, i.customer_id, coalesce(b.balance_due, 0) as balance into inv
    from sales_invoices i left join v_invoice_balances b on b.invoice_id = i.id
   where i.public_token = p_token and i.status = 'posted';
  if inv.id is null then raise exception 'Invoice not found'; end if;
  if p_amount <= 0 or round(p_amount, 2) > inv.balance then raise exception 'Amount must be between 0.01 and %', inv.balance; end if;
  insert into hubtel_transactions(org_id, branch_id, client_reference, kind, invoice_id, customer_id, phone, network, amount)
  values (inv.org_id, inv.branch_id, 'IP' || to_char(now(), 'YYMMDDHH24MISS') || upper(encode(gen_random_bytes(4), 'hex')), p_kind, inv.id,
          inv.customer_id, normalize_gh_phone(p_phone), p_network, round(p_amount, 2))
  returning * into t;
  return t;
end $$;

create or replace function write_import_log(p_entity text, p_file text, p_dry_run boolean, p_total int, p_inserted int, p_updated int, p_failed int, p_errors jsonb)
returns void language sql security definer set search_path = public, extensions as $$
  insert into import_logs(org_id, entity, file_name, dry_run, total_rows, inserted, updated, failed, errors, created_by)
  select auth_org_id(), p_entity, p_file, p_dry_run, p_total, p_inserted, p_updated, p_failed, p_errors, auth.uid() where auth_org_id() is not null;
$$;

-- Master-data import in ONE transaction. Runs as the caller (security invoker) so RLS write policies and
-- permissions apply; org_id is forced server-side. Dry run validates every row against the real constraints
-- and rolls back; commit is all-or-nothing (any row error rolls back the whole file). Upsert by the natural key.
create or replace function import_rows(p_table text, p_rows jsonb, p_upsert boolean default false, p_dry_run boolean default true, p_file text default null)
returns jsonb
language plpgsql security invoker set search_path = public, extensions as $$
declare
  v_org uuid := auth_org_id(); v_key text; v_conflict text; r jsonb; i bigint; v_cols text; v_set text; v_sql text;
  v_inserted int := 0; v_updated int := 0; v_errors jsonb := '[]'::jsonb; v_is_new boolean; v_id uuid; v_rolled boolean := false;
begin
  if v_org is null then raise exception 'Please sign in'; end if;
  v_key := case p_table
    when 'customers' then 'code' when 'vendors' then 'code' when 'products' then 'sku' when 'employees' then 'staff_id'
    when 'product_categories' then 'code' when 'units' then 'code' when 'accounts' then 'code' when 'vehicles' then 'registration_no'
    when 'drivers' then 'licence_no' when 'bins' then 'branch_id,code' when 'warehouses' then 'branch_id,code'
    when 'customer_contacts' then null when 'vendor_contacts' then null when 'crm_leads' then null when 'rate_cards' then null
    else '-' end;
  if v_key = '-' then raise exception 'Importing % is not supported', p_table; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'The file has no rows'; end if;
  if jsonb_array_length(p_rows) > 20000 then raise exception 'Import at most 20,000 rows at a time'; end if;
  begin
    for r, i in select value, ordinality from jsonb_array_elements(p_rows) with ordinality loop
      begin
        r := (r - 'id' - 'org_id' - 'created_at' - 'created_by' - 'updated_at' - 'updated_by') || jsonb_build_object('org_id', v_org);
        select string_agg(quote_ident(k), ', ') into v_cols from jsonb_object_keys(r) k
          where exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = p_table and c.column_name = k
                        and c.is_generated = 'NEVER');
        v_sql := format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)', p_table, v_cols, v_cols, p_table);
        if p_upsert and v_key is not null then
          select string_agg(format('%I = excluded.%I', k, k), ', ') into v_set from jsonb_object_keys(r) k
            where k not in ('org_id', 'branch_id', 'code', 'sku', 'staff_id', 'registration_no', 'licence_no')
              and exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = p_table and c.column_name = k and c.is_generated = 'NEVER');
          v_conflict := 'org_id, ' || v_key;
          v_sql := v_sql || format(' on conflict (%s) do %s', v_conflict, case when v_set is null then 'nothing' else 'update set ' || v_set end);
        end if;
        execute v_sql || ' returning id, (xmax = 0)' into v_id, v_is_new using r;
        if v_is_new then v_inserted := v_inserted + 1; elsif v_id is not null then v_updated := v_updated + 1; end if;
        if p_table = 'products' and coalesce(r ->> '_barcode', '') <> '' and v_id is not null then
          insert into product_barcodes(org_id, product_id, barcode) values (v_org, v_id, r ->> '_barcode') on conflict (org_id, barcode) do nothing;
        end if;
      exception when others then
        v_errors := v_errors || jsonb_build_object('row', i + 1, 'error', sqlerrm);   -- +1 for the header row in the file
      end;
    end loop;
    if p_dry_run or jsonb_array_length(v_errors) > 0 then raise exception using errcode = 'IP001', message = 'rollback'; end if;
  exception when sqlstate 'IP001' then v_rolled := true;
  end;
  perform write_import_log(p_table, p_file, p_dry_run, jsonb_array_length(p_rows), case when v_rolled then 0 else v_inserted end,
                           case when v_rolled then 0 else v_updated end, jsonb_array_length(v_errors), v_errors);
  return jsonb_build_object('committed', not v_rolled, 'dry_run', p_dry_run, 'inserted', v_inserted, 'updated', v_updated, 'errors', v_errors);
end $$;

-- @mentions in comments notify the mentioned colleagues (in-app; respects their notification preferences).
create or replace function trg_comment_mentions() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare u uuid; v_link text;
begin
  v_link := case new.entity_type
    when 'sales_invoice' then '/app/sales/invoices/' when 'proforma' then '/app/sales/proformas/' when 'receipt' then '/app/payments/receipts/'
    when 'stock_document' then '/app/inventory/documents/' when 'purchase_order' then '/app/purchasing/orders/' when 'grn' then '/app/purchasing/grns/'
    when 'vendor_bill' then '/app/purchasing/bills/' when 'vendor_payment' then '/app/purchasing/payments/' when 'journal' then '/app/finance/journals/'
    when 'expense' then '/app/finance/expenses/' when 'job_order' then '/app/fleet/jobs/' when 'customer' then '/app/customers/'
    when 'ticket' then '/app/tickets/' else null end;
  foreach u in array coalesce(new.mentions, '{}') loop
    if u is distinct from new.created_by and exists (select 1 from profiles where id = u and org_id = new.org_id and is_active) then
      perform notify_user(u, 'mention', coalesce((select full_name from profiles where id = new.created_by), 'A colleague') || ' mentioned you',
                          left(new.body, 140), case when v_link is null then null else v_link || new.entity_id end, new.branch_id);
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists comments_mentions on comments;
create trigger comments_mentions after insert on comments for each row execute function trg_comment_mentions();
