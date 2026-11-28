-- seed.sql — InventoryPro demo company (Accra, Kumasi, Tamale).
-- Run after all migrations. To load masters only (no demo invoices, receipts, cheques, transfers or jobs),
-- change the next line to 'off'.
select set_config('inventorypro.seed_demo', 'on', false);

set search_path to public, extensions;

-- A system profile that owns seeded postings. It has no Auth user, so nobody can sign in as it; it is deactivated at the end.
do $$
declare v_org uuid; v_sys uuid := '00000000-0000-0000-0000-00000000a001';
begin
  if exists (select 1 from organizations) then
    raise notice 'Organisation already exists; seed skipped';
    return;
  end if;
  insert into organizations(id, legal_name, trading_name, tin, vat_number, registered_address, phone, email, website, bank_details, momo_details, onboarding_completed)
  values ('00000000-0000-0000-0000-0000000000a1', 'Adom Trading Company Limited', 'Adom Trading', 'C0012345678', 'C0012345678',
          'Plot 12, Spintex Road, Accra', '+233 30 290 1234', 'info@adomtrading.com.gh', 'www.adomtrading.com.gh',
          'GCB Bank, Spintex Branch – A/C 1021130045678 – Adom Trading Co. Ltd', 'MTN MoMo Merchant 555123 (Adom Trading)', true)
  returning id into v_org;
  perform seed_org_defaults(v_org);
  perform create_branch(v_org, 'ACC', 'Accra', 'Plot 12, Spintex Road, Accra (GA-123-4567)', '+233 30 290 1234', 5.6370, -0.1050);
  perform create_branch(v_org, 'KSI', 'Kumasi', 'Adum, Prempeh II Street, Kumasi (AK-039-5028)', '+233 32 202 4455', 6.6885, -1.6244);
  perform create_branch(v_org, 'TML', 'Tamale', 'Hospital Road, Tamale (NT-0012-3341)', '+233 37 202 7788', 9.4008, -0.8393);
  insert into bank_accounts(org_id, branch_id, name, kind, bank_name, account_no, gl_account_id, is_default_for)
  values (v_org, null, 'GCB Bank – Current', 'bank', 'GCB Bank', '1021130045678', (select id from accounts where org_id = v_org and code = '1131'),
          '{bank_transfer,cheque}');

  -- system profile with Super Admin rights, used only while seeding
  insert into profiles(id, org_id, full_name, email, default_branch_id, must_change_password, is_active)
  values (v_sys, v_org, 'System (seed)', 'system@inventorypro.local', (select id from branches where code = 'ACC'), false, true);
  insert into user_roles(user_id, role_id, org_id) select v_sys, id, v_org from roles where org_id = v_org and code = 'SUPER_ADMIN';
  insert into user_branches(user_id, branch_id, org_id, is_default) select v_sys, id, v_org, code = 'ACC' from branches where org_id = v_org;

  update settings set value = '"auto"' where org_id = v_org and key = 'price_recalc_mode';
  update settings set value = 'true' where org_id = v_org and key = 'demo_mode';
end $$;

-- act as the seed profile for the rest of this session (session-level, so it survives across statements)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000a001', false),
       set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000a001","role":"authenticated"}', false);

-- ---------------------------------------------------------------- categories, units, price rules
do $$
declare v_org uuid := '00000000-0000-0000-0000-0000000000a1';
begin
  if exists (select 1 from products where org_id = v_org) then return; end if;
  insert into product_categories(org_id, code, name) values
    (v_org, 'ELEC', 'Electronics'), (v_org, 'APPL', 'Home appliances'), (v_org, 'BUILD', 'Building materials'),
    (v_org, 'GROC', 'Groceries'), (v_org, 'TOOLS', 'Tools and hardware'), (v_org, 'BEV', 'Beverages');
  insert into units(org_id, code, name) values
    (v_org, 'PCS', 'Pieces'), (v_org, 'BAG', 'Bag'), (v_org, 'CTN', 'Carton'), (v_org, 'LEN', 'Length'), (v_org, 'SHT', 'Sheet'), (v_org, 'GAL', 'Gallon');
  -- category overrides: building materials sell on thinner margins
  insert into price_rules(org_id, price_tier_id, category_id, method, value, rounding)
  select v_org, t.id, c.id, 'markup', case t.code when 'GENERAL' then 12 when 'DEALER' then 6 when 'PLATINUM' then 8 else 5 end, 'nearest_0_10'
  from price_tiers t, product_categories c where t.org_id = v_org and c.org_id = v_org and c.code = 'BUILD' and t.code in ('GENERAL', 'DEALER', 'PLATINUM');
end $$;

-- ---------------------------------------------------------------- 30 products
do $$
declare v_org uuid := '00000000-0000-0000-0000-0000000000a1'; r record;
begin
  if exists (select 1 from products where org_id = v_org) then return; end if;
  for r in select * from (values
    ('ELEC-TV43', 'Hisense 43" Smart LED TV', 'ELEC', 'PCS', 2650.00, true, 'standard', 'Hisense', 4),
    ('ELEC-TV55', 'Samsung 55" Crystal UHD TV', 'ELEC', 'PCS', 5890.00, true, 'standard', 'Samsung', 3),
    ('ELEC-PH-A15', 'Samsung Galaxy A15 128GB', 'ELEC', 'PCS', 1820.00, true, 'standard', 'Samsung', 6),
    ('ELEC-PH-TEC', 'Tecno Spark 20 128GB', 'ELEC', 'PCS', 1340.00, true, 'standard', 'Tecno', 8),
    ('ELEC-SPK', 'JBL Bluetooth Party Speaker', 'ELEC', 'PCS', 1150.00, false, 'standard', 'JBL', 4),
    ('ELEC-DEC', 'Multi TV Digital Decoder', 'ELEC', 'PCS', 215.00, false, 'standard', 'Multi TV', 10),
    ('APPL-FRG-200', 'Nasco 200L Double-Door Fridge', 'APPL', 'PCS', 3480.00, true, 'standard', 'Nasco', 3),
    ('APPL-FRZ-300', 'Hisense 300L Chest Freezer', 'APPL', 'PCS', 4120.00, true, 'standard', 'Hisense', 2),
    ('APPL-AC-1.5', 'Midea 1.5HP Split Air Conditioner', 'APPL', 'PCS', 4650.00, true, 'standard', 'Midea', 2),
    ('APPL-FAN-16', 'Binatone 16" Standing Fan', 'APPL', 'PCS', 365.00, false, 'standard', 'Binatone', 12),
    ('APPL-BLD', 'Philips 2L Blender', 'APPL', 'PCS', 540.00, false, 'standard', 'Philips', 6),
    ('APPL-IRN', 'Binatone Dry Iron', 'APPL', 'PCS', 145.00, false, 'standard', 'Binatone', 10),
    ('BLD-CEM-50', 'Ghacem Super Rapid Cement 50kg', 'BUILD', 'BAG', 92.00, false, 'standard', 'Ghacem', 200),
    ('BLD-ROD-12', 'Iron Rod 12mm x 12m', 'BUILD', 'LEN', 118.00, false, 'standard', 'Sentuo', 150),
    ('BLD-ROD-16', 'Iron Rod 16mm x 12m', 'BUILD', 'LEN', 205.00, false, 'standard', 'Sentuo', 100),
    ('BLD-RFS-AL', 'Aluminium Roofing Sheet 0.45mm', 'BUILD', 'SHT', 168.00, false, 'standard', 'Tema Steel', 120),
    ('BLD-PNT-20', 'Azar Emulsion Paint 20L (White)', 'BUILD', 'PCS', 480.00, false, 'standard', 'Azar', 20),
    ('BLD-NAIL-3', 'Roofing Nails 3" (5kg)', 'BUILD', 'PCS', 75.00, false, 'standard', 'Local', 40),
    ('GRC-RICE-25', 'Royal Aroma Rice 25kg', 'GROC', 'BAG', 430.00, false, 'zero_rated', 'Royal Aroma', 30),
    ('GRC-OIL-5', 'Frytol Cooking Oil 5L', 'GROC', 'GAL', 165.00, false, 'standard', 'Frytol', 40),
    ('GRC-SUG-1', 'Sugar 1kg (carton of 12)', 'GROC', 'CTN', 198.00, false, 'standard', 'Golden Tree', 25),
    ('GRC-TOM-400', 'Gino Tomato Paste 400g (carton of 24)', 'GROC', 'CTN', 255.00, false, 'standard', 'Gino', 20),
    ('GRC-MILK', 'Peak Evaporated Milk (carton of 48)', 'GROC', 'CTN', 395.00, false, 'standard', 'Peak', 15),
    ('TLS-DRL', 'Ingco Cordless Drill 20V', 'TOOLS', 'PCS', 720.00, true, 'standard', 'Ingco', 3),
    ('TLS-GRD', 'Ingco Angle Grinder 750W', 'TOOLS', 'PCS', 410.00, false, 'standard', 'Ingco', 4),
    ('TLS-GEN-3K', 'Firman 3.5kVA Generator', 'TOOLS', 'PCS', 6200.00, true, 'standard', 'Firman', 2),
    ('TLS-HMR', 'Claw Hammer 16oz', 'TOOLS', 'PCS', 48.00, false, 'standard', 'Stanley', 20),
    ('BEV-WAT-500', 'Voltic Water 500ml (pack of 24)', 'BEV', 'CTN', 42.00, false, 'standard', 'Voltic', 60),
    ('BEV-MALT', 'Malta Guinness (crate of 24)', 'BEV', 'CTN', 175.00, false, 'standard', 'Guinness', 30),
    ('BEV-JUICE', 'Ceres Fruit Juice 1L (carton of 12)', 'BEV', 'CTN', 288.00, false, 'standard', 'Ceres', 15)
  ) x(sku, name, cat, unit, cost, serial, tclass, brand, reorder) loop
    insert into products(org_id, sku, name, description, category_id, brand, unit_id, tax_class, is_serial_tracked, avg_cost, last_cost,
                         default_reorder_level, default_reorder_qty, primary_image_path, thumb_path)
    values (v_org, r.sku, r.name, r.name || ' – ' || r.brand, (select id from product_categories where org_id = v_org and code = r.cat), r.brand,
            (select id from units where org_id = v_org and code = r.unit), r.tclass::tax_class, r.serial, 0, r.cost,
            r.reorder, r.reorder * 3, 'placeholders/' || lower(r.cat) || '.svg', 'placeholders/' || lower(r.cat) || '.svg');
    insert into product_barcodes(org_id, product_id, barcode)
    values (v_org, (select id from products where org_id = v_org and sku = r.sku), '6034' || lpad((abs(hashtext(r.sku)) % 100000000)::text, 8, '0'));
  end loop;
  insert into product_units(org_id, product_id, unit_id, factor)
  select v_org, p.id, (select id from units where org_id = v_org and code = 'PCS'), 12 from products p where p.org_id = v_org and p.sku in ('GRC-SUG-1', 'BEV-JUICE');
end $$;

-- ---------------------------------------------------------------- opening stock (posted adjustments; sets weighted average cost and prices)
create or replace function load_demo_opening_stock(p_org uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare b record; v_doc uuid; v_res jsonb; n integer; v_qty numeric; p record; v_caller uuid := auth.uid(); v_sys uuid := '00000000-0000-0000-0000-00000000a001';
begin
  if exists (select 1 from stock_ledger where org_id = p_org) then return; end if;
  update profiles set is_active = true where id = v_sys;
  perform impersonate(v_sys);
  for b in select * from branches where org_id = p_org order by code loop
    insert into stock_documents(org_id, branch_id, doc_type, doc_date, reason_code, notes, created_by)
    values (p_org, b.id, 'adjustment', date_trunc('year', local_today(p_org))::date, 'opening_stock', 'Opening stock ' || b.name, v_sys)
    returning id into v_doc;
    n := 0;
    for p in select * from products where org_id = p_org and not is_service and sku not like 'TEST-%' order by sku loop
      n := n + 1;
      v_qty := case b.code when 'ACC' then p.default_reorder_level * 4 when 'KSI' then p.default_reorder_level * 2 else p.default_reorder_level end;
      -- Tamale runs low on a few lines so the below-reorder report has content
      if b.code = 'TML' and p.sku in ('ELEC-TV43', 'BLD-CEM-50', 'GRC-OIL-5') then v_qty := greatest(round(p.default_reorder_level / 2), 1); end if;
      if v_qty <= 0 then continue; end if;
      insert into stock_document_lines(org_id, doc_id, line_no, product_id, to_bin_id, adj_sign, qty, unit_cost, reason_code)
      values (p_org, v_doc, n, p.id, case when p.is_serial_tracked or b.code <> 'ACC' then b.default_sales_bin_id else (select id from bins where branch_id = b.id and code = 'MAIN') end,
              1, v_qty, coalesce(p.last_cost, p.avg_cost), 'opening_stock');
    end loop;
    v_res := post_stock_document(v_doc);
    if v_res ->> 'status' <> 'posted' then raise exception 'Opening stock for % did not post: %', b.code, v_res; end if;
  end loop;
  -- move part of Accra's main store onto the sales floor
  insert into stock_documents(org_id, branch_id, doc_type, doc_date, notes, created_by)
  values (p_org, (select id from branches where org_id = p_org and code = 'ACC'), 'bin_transfer', local_today(p_org), 'Replenish sales floor', v_sys) returning id into v_doc;
  insert into stock_document_lines(org_id, doc_id, line_no, product_id, from_bin_id, to_bin_id, qty)
  select p_org, v_doc, row_number() over (order by pp.sku), pp.id, (select id from bins where branch_id = br.id and code = 'MAIN'), br.default_sales_bin_id,
         pp.default_reorder_level * 2
    from products pp cross join branches br where br.org_id = p_org and br.code = 'ACC' and pp.org_id = p_org and not pp.is_serial_tracked
     and not pp.is_service and pp.sku not like 'TEST-%' and pp.default_reorder_level > 0;
  perform post_stock_document(v_doc);
  perform recalculate_prices(null, true);
  update profiles set is_active = false where id = v_sys and v_caller is distinct from v_sys;
  perform impersonate(v_caller);
end $$;
revoke execute on function load_demo_opening_stock(uuid) from public, anon, authenticated;
select load_demo_opening_stock('00000000-0000-0000-0000-0000000000a1');
update profiles set is_active = true where id = '00000000-0000-0000-0000-00000000a001';

-- ---------------------------------------------------------------- customers (10 + a walk-in per branch from create_branch)
do $$
declare v_org uuid := '00000000-0000-0000-0000-0000000000a1'; v_c uuid;
  tier_general uuid; tier_dealer uuid; tier_plat uuid; tier_special uuid; acc uuid; ksi uuid; tml uuid;
begin
  if exists (select 1 from customers where org_id = v_org and not is_walk_in) then return; end if;
  select id into tier_general from price_tiers where org_id = v_org and code = 'GENERAL';
  select id into tier_dealer from price_tiers where org_id = v_org and code = 'DEALER';
  select id into tier_plat from price_tiers where org_id = v_org and code = 'PLATINUM';
  select id into tier_special from price_tiers where org_id = v_org and code = 'SPECIAL';
  select id into acc from branches where code = 'ACC'; select id into ksi from branches where code = 'KSI'; select id into tml from branches where code = 'TML';

  insert into customers(org_id, code, customer_type, first_name, last_name, phone, email, date_of_birth, ghana_card_no, address, digital_address,
                        price_tier_id, credit_limit, payment_terms_id, home_branch_id, tags) values
    (v_org, 'CUS-0001', 'individual', 'Ama', 'Mensah', '0244123456', 'ama.mensah@gmail.com', make_date(1988, extract(month from current_date)::int, extract(day from current_date)::int),
     'GHA-712345678-1', 'East Legon, Accra', 'GA-492-3384', tier_general, 2000, (select id from payment_terms where org_id = v_org and code = 'NET7'), acc, '{retail,vip}'),
    (v_org, 'CUS-0002', 'individual', 'Kwame', 'Asante', '0201987654', 'kwame.asante@yahoo.com', '1979-03-14', null, 'Bantama, Kumasi', 'AK-123-9876',
     tier_general, 0, (select id from payment_terms where org_id = v_org and code = 'CASH'), ksi, '{retail}'),
    (v_org, 'CUS-0003', 'individual', 'Abena', 'Owusu', '0554332211', null, '1992-11-02', null, 'Kasoa', 'CE-201-4451', tier_dealer, 5000,
     (select id from payment_terms where org_id = v_org and code = 'NET14'), acc, '{reseller}'),
    (v_org, 'CUS-0004', 'individual', 'Ibrahim', 'Alhassan', '0249876543', null, '1985-07-21', null, 'Lamashegu, Tamale', 'NT-012-3456', tier_general, 1000,
     (select id from payment_terms where org_id = v_org and code = 'NET7'), tml, '{}'),
    (v_org, 'CUS-0005', 'individual', 'Efua', 'Boateng', '0277665544', 'efua.b@gmail.com', '1995-01-30', null, 'Tema Community 25', 'GT-310-2201', tier_plat, 8000,
     (select id from payment_terms where org_id = v_org and code = 'NET30'), acc, '{contractor}'),
    (v_org, 'CUS-0006', 'individual', 'Yaw', 'Darko', '0209112233', null, null, null, 'Suame, Kumasi', null, tier_general, 0,
     (select id from payment_terms where org_id = v_org and code = 'CASH'), ksi, '{}');
  insert into customers(org_id, code, customer_type, trading_name, registration_no, tin, phone, email, billing_address, delivery_address, digital_address,
                        price_tier_id, credit_limit, payment_terms_id, credit_mode, home_branch_id, tags, wht_applicable, is_tax_exempt, exemption_cert_no, exemption_expiry) values
    (v_org, 'CUS-0007', 'business', 'Kofi Builders Ltd', 'CS123456789', 'C0098765432', '0302777888', 'accounts@kofibuilders.com', 'Ring Road Central, Accra',
     'Site 4, Oyarifa', 'GA-555-0101', tier_dealer, 5000, (select id from payment_terms where org_id = v_org and code = 'NET30'), 'block', acc, '{contractor,key-account}', true, false, null, null),
    (v_org, 'CUS-0008', 'business', 'Northern Star Electronics', 'CS987654321', 'C0011223344', '0372022334', 'info@northernstar.com.gh', 'Market Street, Tamale',
     'Market Street, Tamale', 'NT-001-2299', tier_plat, 15000, (select id from payment_terms where org_id = v_org and code = 'NET30'), 'warn', tml, '{reseller}', false, false, null, null),
    (v_org, 'CUS-0009', 'business', 'Ashanti Hotels & Suites', 'CS555222111', 'C0044556677', '0322033445', 'procurement@ashantihotels.com', 'Nhyiaeso, Kumasi',
     'Nhyiaeso, Kumasi', 'AK-077-1122', tier_special, 10000, (select id from payment_terms where org_id = v_org and code = 'NET45'), 'warn', ksi, '{hospitality}', true, false, null, null),
    (v_org, 'CUS-0010', 'business', 'Korle Bu Teaching Hospital (Stores)', 'GOV-001', 'G0000012345', '0302665401', 'stores@kbth.gov.gh', 'Guggisberg Ave, Accra',
     'Central Stores, KBTH', 'GA-221-0001', tier_general, 20000, (select id from payment_terms where org_id = v_org and code = 'NET60'), 'warn', acc, '{government}', false,
     true, 'GRA/EX/2026/00417', (current_date + 300));
  insert into customer_contacts(org_id, customer_id, name, role, phone, email, portal_enabled, is_primary)
  select v_org, c.id, x.name, x.role, x.phone, x.email, true, x.prim from (values
    ('CUS-0007', 'Kofi Agyeman', 'Managing Director', '0244556677', 'kofi@kofibuilders.com', true),
    ('CUS-0007', 'Esi Quaye', 'Accounts', '0208877665', 'esi@kofibuilders.com', false),
    ('CUS-0008', 'Mohammed Sulemana', 'Owner', '0243344556', 'mo@northernstar.com.gh', true),
    ('CUS-0009', 'Akosua Frimpong', 'Procurement Manager', '0266112233', 'akosua@ashantihotels.com', true),
    ('CUS-0010', 'Dr. Nana Addo', 'Head of Stores', '0244001122', 'n.addo@kbth.gov.gh', true)
  ) x(code, name, role, phone, email, prim) join customers c on c.org_id = v_org and c.code = x.code;
  update customers set sales_rep_id = null where org_id = v_org;
end $$;

-- ---------------------------------------------------------------- vendors
do $$
declare v_org uuid := '00000000-0000-0000-0000-0000000000a1';
begin
  if exists (select 1 from vendors where org_id = v_org) then return; end if;
  insert into vendors(org_id, code, name, tin, phone, email, address, payment_terms_id, default_account_id, bank_name, bank_account_name, bank_account_no,
                      momo_number, momo_network, wht_applicable, wht_rate) values
    (v_org, 'VEN-001', 'Hisense Ghana Distribution', 'C0022334455', '0302810011', 'sales@hisense.com.gh', 'Spintex Road, Accra',
     (select id from payment_terms where org_id = v_org and code = 'NET30'), null, 'Stanbic Bank', 'Hisense Ghana Ltd', '9040001234567', null, null, true, 0.03),
    (v_org, 'VEN-002', 'Ghacem Ltd', 'C0000112233', '0303202020', 'orders@ghacem.com', 'Tema Heavy Industrial Area',
     (select id from payment_terms where org_id = v_org and code = 'NET14'), null, 'Ecobank', 'Ghacem Ltd', '0012345678901', null, null, true, 0.03),
    (v_org, 'VEN-003', 'Sentuo Steel', 'C0033445566', '0303307788', 'sales@sentuosteel.com', 'Prampram',
     (select id from payment_terms where org_id = v_org and code = 'NET30'), null, 'GCB Bank', 'Sentuo Steel Ltd', '1021130099887', null, null, true, 0.03),
    (v_org, 'VEN-004', 'Makola Wholesale Foods', null, '0244998877', null, 'Makola Market, Accra',
     (select id from payment_terms where org_id = v_org and code = 'CASH'), null, null, null, null, '0244998877', 'MTN', false, null),
    (v_org, 'VEN-005', 'Abossey Okai Auto Works', null, '0277112244', null, 'Abossey Okai, Accra',
     (select id from payment_terms where org_id = v_org and code = 'NET7'), (select id from accounts where org_id = v_org and code = '6410'),
     null, null, null, '0277112244', 'MTN', true, 0.075);
  insert into vendor_contacts(org_id, vendor_id, name, role, phone, email)
  select v_org, id, 'Sales desk', 'Sales', phone, email from vendors where org_id = v_org;
end $$;

-- ---------------------------------------------------------------- HR: shifts and employees; fleet: vehicles, drivers, rate cards
do $$
declare v_org uuid := '00000000-0000-0000-0000-0000000000a1'; v_day uuid; v_early uuid; acc uuid; ksi uuid; tml uuid; e record; v_emp uuid; v_veh uuid;
begin
  if exists (select 1 from employees where org_id = v_org) then return; end if;
  select id into acc from branches where code = 'ACC'; select id into ksi from branches where code = 'KSI'; select id into tml from branches where code = 'TML';
  insert into shifts(org_id, name, start_time, end_time, grace_minutes, work_days) values (v_org, 'Day shift', '08:00', '17:00', 10, '{1,2,3,4,5,6}') returning id into v_day;
  insert into shifts(org_id, name, start_time, end_time, grace_minutes, work_days) values (v_org, 'Early shift (drivers)', '06:30', '15:30', 15, '{1,2,3,4,5,6}') returning id into v_early;
  insert into employees(org_id, branch_id, staff_id, first_name, last_name, date_of_birth, gender, phone, email, ghana_card_no, ssnit_no, department, job_title,
                        employment_type, start_date, salary_basis, shift_id, emergency_contact_name, emergency_contact_phone) values
    (v_org, acc, 'EMP-001', 'Akua', 'Sarpong', '1987-05-12', 'female', '0244111222', 'akua.sarpong@adomtrading.com.gh', 'GHA-700000001-1', 'C018705120011', 'Management', 'Branch Manager, Accra', 'permanent', '2019-02-01', 'monthly', v_day, 'Kojo Sarpong', '0244000111'),
    (v_org, acc, 'EMP-002', 'Selorm', 'Agbeko', '1996-09-03', 'male', '0209222333', 'selorm.agbeko@adomtrading.com.gh', 'GHA-700000002-2', 'C019609030022', 'Sales', 'Cashier', 'permanent', '2022-06-15', 'monthly', v_day, 'Dzifa Agbeko', '0209000222'),
    (v_org, ksi, 'EMP-003', 'Nana', 'Ofori', '1990-12-19', 'male', '0244333444', 'nana.ofori@adomtrading.com.gh', 'GHA-700000003-3', 'C019012190033', 'Management', 'Branch Manager, Kumasi', 'permanent', '2020-03-01', 'monthly', v_day, 'Adwoa Ofori', '0244000333'),
    (v_org, tml, 'EMP-004', 'Fatima', 'Issah', '1993-04-27', 'female', '0244444555', 'fatima.issah@adomtrading.com.gh', 'GHA-700000004-4', 'C019304270044', 'Warehouse', 'Storekeeper', 'contract', '2023-01-09', 'monthly', v_day, 'Abdul Issah', '0244000444'),
    (v_org, acc, 'EMP-005', 'Dela', 'Kpodo', '1985-08-08', 'male', '0244555666', 'dela.kpodo@adomtrading.com.gh', 'GHA-700000005-5', 'C018508080055', 'Finance', 'Accountant', 'permanent', '2018-10-01', 'monthly', v_day, 'Mawuli Kpodo', '0244000555');

  insert into vehicles(org_id, branch_id, registration_no, make, model, vehicle_type, capacity_kg, capacity_m3, chassis_no, odometer_km, fuel_norm_km_per_l,
                       insurance_expiry, roadworthy_expiry, status) values
    (v_org, acc, 'GR 4521-22', 'Isuzu', 'NQR 5-tonne', 'truck', 5000, 24, 'JALNQR75H00012345', 84250, 6.5, current_date + 200, current_date + 90, 'available'),
    (v_org, ksi, 'AS 1187-23', 'Toyota', 'Hiace Panel Van', 'van', 1200, 8, 'JTFSS22P000123456', 41230, 9.0, current_date + 25, current_date + 160, 'available'),
    (v_org, tml, 'NR 902-21', 'Nissan', 'Navara Pickup', 'pickup', 1000, 3, 'MNTVCUD40Z0123456', 112800, 10.5, current_date + 120, current_date + 12, 'available');
  for e in select * from (values
    ('DRV-001', 'Kojo', 'Mensah', '0244667788', 'D-ACC-0045123', 'C', current_date + 400, acc, 'GR 4521-22'),
    ('DRV-002', 'Kwabena', 'Appiah', '0207889900', 'D-KSI-0098765', 'B', current_date + 28, ksi, 'AS 1187-23'),
    ('DRV-003', 'Abdul', 'Rahman', '0249990011', 'D-TML-0011223', 'B', current_date + 220, tml, 'NR 902-21')
  ) x(sid, fn, ln, ph, lic, cls, exp, br, reg) loop
    insert into employees(org_id, branch_id, staff_id, first_name, last_name, phone, department, job_title, employment_type, start_date, salary_basis, shift_id)
    values (v_org, e.br, e.sid, e.fn, e.ln, e.ph, 'Logistics', 'Driver', 'permanent', '2021-01-04', 'monthly', v_early) returning id into v_emp;
    select id into v_veh from vehicles where registration_no = e.reg;
    insert into drivers(org_id, branch_id, employee_id, full_name, phone, licence_no, licence_class, licence_issued_on, licence_expiry, assigned_vehicle_id,
                        emergency_contact_name, emergency_contact_phone)
    values (v_org, e.br, v_emp, e.fn || ' ' || e.ln, e.ph, e.lic, e.cls, '2019-06-01', e.exp, v_veh, 'Next of kin', '0244000999');
  end loop;
  insert into maintenance_schedules(org_id, branch_id, vehicle_id, name, interval_km, interval_months, last_service_km, last_service_on)
  select v_org, branch_id, id, 'Full service', 5000, 3, odometer_km - 3800, current_date - 70 from vehicles where org_id = v_org;

  insert into rate_cards(org_id, branch_id, name, job_type, origin_zone, dest_zone, min_km, max_km, vehicle_type, driver_amount, customer_charge, effective_from) values
    (v_org, null, 'Inter-branch Accra → Kumasi', 'transfer', 'ACC', 'KSI', null, null, null, 350, 0, date_trunc('year', current_date)),
    (v_org, null, 'Inter-branch Kumasi → Accra', 'transfer', 'KSI', 'ACC', null, null, null, 350, 0, date_trunc('year', current_date)),
    (v_org, null, 'Inter-branch Kumasi → Tamale', 'transfer', 'KSI', 'TML', null, null, null, 420, 0, date_trunc('year', current_date)),
    (v_org, null, 'Inter-branch Accra → Tamale', 'transfer', 'ACC', 'TML', null, null, null, 650, 0, date_trunc('year', current_date)),
    (v_org, null, 'City delivery (0–15 km)', 'delivery', null, null, 0, 15, null, 50, 80, date_trunc('year', current_date)),
    (v_org, null, 'Delivery (15–50 km)', 'delivery', null, null, 15, 50, null, 120, 200, date_trunc('year', current_date)),
    (v_org, null, 'Supplier pickup', 'pickup', null, null, null, null, null, 80, 0, date_trunc('year', current_date)),
    (v_org, null, 'Other errand', 'other', null, null, null, null, null, 40, 0, date_trunc('year', current_date));
end $$;

-- ---------------------------------------------------------------- CRM leads
do $$
declare v_org uuid := '00000000-0000-0000-0000-0000000000a1';
begin
  if exists (select 1 from crm_leads where org_id = v_org) then return; end if;
  insert into crm_leads(org_id, branch_id, name, company, phone, email, source, interest, estimated_value, expected_close_date, stage_id, next_follow_up, tags)
  select v_org, b.id, x.name, x.company, x.phone, x.email, x.source, x.interest, x.value, current_date + x.close_in,
         (select id from crm_stages where org_id = v_org and name = x.stage), current_date + 2, x.tags::text[]
  from (values
    ('ACC', 'Emmanuel Tetteh', 'Tetteh Estates', '0244778899', 'e.tetteh@tetteh-estates.com', 'referral', 'Cement and iron rods for 12-unit project', 85000, 30, 'Qualified', '{construction}'),
    ('ACC', 'Grace Annan', null, '0208123123', null, 'social_media', 'Fridge and TV for new apartment', 9500, 7, 'Contacted', '{retail}'),
    ('KSI', 'Osei Bonsu', 'Bonsu Electricals', '0244667755', 'osei@bonsuelectricals.com', 'walk_in', 'Dealer pricing on phones', 40000, 21, 'Proforma sent', '{dealer}'),
    ('KSI', 'Comfort Adjei', 'St. Louis SHS', '0322024567', 'bursar@stlouis.edu.gh', 'event', 'Standing fans x 60', 22000, 45, 'Negotiation', '{school}'),
    ('TML', 'Sumaila Musah', null, '0249123987', null, 'call', 'Generator 3.5kVA', 8000, 10, 'New', '{}'),
    ('TML', 'Zainab Abdulai', 'Savannah Catering', '0243321100', null, 'website', 'Chest freezers x 3', 13500, 14, 'Lost', '{hospitality}')
  ) x(br, name, company, phone, email, source, interest, value, close_in, stage, tags)
  join branches b on b.org_id = v_org and b.code = x.br;
  update crm_leads set lost_reason = 'Bought from a competitor on price', lost_at = now() where org_id = v_org and stage_id = (select id from crm_stages where org_id = v_org and is_lost);
end $$;

-- ---------------------------------------------------------------- demo transactions loader (also used by reset_demo())
create or replace function load_demo_transactions(p_org uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_caller uuid := auth.uid(); v_sys uuid := '00000000-0000-0000-0000-00000000a001';
  acc uuid; ksi uuid; tml uuid; v_inv sales_invoices%rowtype; v_res jsonb; v_cust uuid; v_doc uuid; v_job uuid; v_ch cheques%rowtype;
  v_till till_sessions%rowtype; v_pf proformas%rowtype; v_order jsonb; r record;
  function_product uuid;
begin
  update profiles set is_active = true where id = v_sys;
  perform impersonate(v_sys);
  select id into acc from branches where org_id = p_org and code = 'ACC';
  select id into ksi from branches where org_id = p_org and code = 'KSI';
  select id into tml from branches where org_id = p_org and code = 'TML';

  -- POS: walk-in cash sale in Accra with the cashier 3% discount
  v_till := open_till(acc, 500);
  v_res := pos_pay_and_post(jsonb_build_object('branch_id', acc, 'customer_id', (select id from customers where walk_in_branch_id = acc and is_walk_in),
             'till_session_id', v_till.id, 'invoice_discount', 0,
             'lines', jsonb_build_array(
               jsonb_build_object('product_id', (select id from products where org_id = p_org and sku = 'APPL-FAN-16'), 'qty', 2),
               jsonb_build_object('product_id', (select id from products where org_id = p_org and sku = 'BEV-WAT-500'), 'qty', 3))),
           jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 2000, 'tendered', 2000)));
  v_res := pos_pay_and_post(jsonb_build_object('branch_id', acc, 'customer_id', (select id from customers where walk_in_branch_id = acc and is_walk_in),
             'till_session_id', v_till.id,
             'lines', jsonb_build_array(jsonb_build_object('product_id', (select id from products where org_id = p_org and sku = 'GRC-OIL-5'), 'qty', 4))),
           jsonb_build_array(jsonb_build_object('method', 'card', 'amount', (select 4 * price * 1.2 from product_prices pp join price_tiers t on t.id = pp.price_tier_id
                                                                            where t.code = 'GENERAL' and pp.product_id = (select id from products where sku = 'GRC-OIL-5')))));

  -- Credit invoice to Kofi Builders (Dealer), part-paid by bank transfer
  select id into v_cust from customers where org_id = p_org and code = 'CUS-0007';
  v_inv := save_sales_invoice(jsonb_build_object('branch_id', acc, 'customer_id', v_cust, 'lines', jsonb_build_array(
             jsonb_build_object('product_id', (select id from products where sku = 'BLD-CEM-50'), 'qty', 20, 'bin_id', (select id from bins where branch_id = acc and code = 'FLOOR')),
             jsonb_build_object('product_id', (select id from products where sku = 'BLD-ROD-12'), 'qty', 8, 'bin_id', (select id from bins where branch_id = acc and code = 'FLOOR')))));
  v_res := post_invoice(v_inv.id);
  v_res := post_receipt((save_receipt(jsonb_build_object('branch_id', acc, 'customer_id', v_cust, 'method', 'bank_transfer', 'amount', 2000,
             'reference', 'GCB TRF 88231', 'allocations', jsonb_build_array(jsonb_build_object('invoice_id', v_inv.id, 'amount', 2000))))).id);

  -- Ama Mensah: credit invoice, settled later by a post-dated cheque (pending, 3 days ahead)
  select id into v_cust from customers where org_id = p_org and code = 'CUS-0001';
  v_inv := save_sales_invoice(jsonb_build_object('branch_id', acc, 'customer_id', v_cust, 'lines', jsonb_build_array(
             jsonb_build_object('product_id', (select id from products where sku = 'APPL-BLD'), 'qty', 1),
             jsonb_build_object('product_id', (select id from products where sku = 'APPL-IRN'), 'qty', 2))));
  v_res := post_invoice(v_inv.id);
  v_ch := record_cheque(jsonb_build_object('branch_id', acc, 'customer_id', v_cust, 'cheque_no', '000457', 'drawer_name', 'Ama Mensah', 'drawer_bank', 'Ecobank',
             'drawer_bank_branch', 'East Legon', 'cheque_date', local_today(p_org) + 3, 'amount', 500,
             'receiving_account_id', (select id from bank_accounts where org_id = p_org and kind = 'bank' limit 1),
             'allocations', jsonb_build_array(jsonb_build_object('invoice_id', v_inv.id, 'amount', 500))));

  -- Advance from Efua Boateng (Platinum) in Accra
  select id into v_cust from customers where org_id = p_org and code = 'CUS-0005';
  v_res := post_receipt((save_receipt(jsonb_build_object('branch_id', acc, 'customer_id', v_cust, 'method', 'momo', 'amount', 3000,
             'reference', 'MTN 1234567890', 'is_advance', true))).id);

  -- Proforma for Ashanti Hotels in Kumasi
  v_pf := save_proforma(jsonb_build_object('branch_id', ksi, 'customer_id', (select id from customers where code = 'CUS-0009'), 'lines', jsonb_build_array(
             jsonb_build_object('product_id', (select id from products where sku = 'APPL-AC-1.5'), 'qty', 4),
             jsonb_build_object('product_id', (select id from products where sku = 'ELEC-TV43'), 'qty', 6))));
  perform issue_proforma(v_pf.id);

  -- Kumasi credit invoice to the hotel (warn-mode customer, within limit) with serials
  v_inv := save_sales_invoice(jsonb_build_object('branch_id', ksi, 'customer_id', (select id from customers where code = 'CUS-0009'), 'lines', jsonb_build_array(
             jsonb_build_object('product_id', (select id from products where sku = 'ELEC-TV43'), 'qty', 2, 'serials', jsonb_build_array('HS43A2026KSI001', 'HS43A2026KSI002')))));
  v_res := post_invoice(v_inv.id);

  -- Tamale: exempt invoice? (the exempt customer is in Accra) — Accra exempt hospital invoice
  v_inv := save_sales_invoice(jsonb_build_object('branch_id', acc, 'customer_id', (select id from customers where code = 'CUS-0010'), 'lines', jsonb_build_array(
             jsonb_build_object('product_id', (select id from products where sku = 'APPL-FAN-16'), 'qty', 10),
             jsonb_build_object('product_id', (select id from products where sku = 'BEV-WAT-500'), 'qty', 20))));
  v_res := post_invoice(v_inv.id);

  -- Inter-branch transfer Accra → Kumasi, dispatched (in transit) with a fleet job
  insert into stock_documents(org_id, branch_id, doc_type, dest_branch_id, doc_date, notes, created_by)
  values (p_org, acc, 'branch_transfer', ksi, local_today(p_org), 'Weekly replenishment', v_sys) returning id into v_doc;
  insert into stock_document_lines(org_id, doc_id, line_no, product_id, from_bin_id, to_bin_id, qty)
  select p_org, v_doc, row_number() over (order by p.sku), p.id, (select id from bins where branch_id = acc and code = 'MAIN'),
         (select id from bins where branch_id = ksi and code = 'FLOOR'), 10
    from products p where p.sku in ('BLD-CEM-50', 'GRC-RICE-25');
  perform validate_stock_document(v_doc);
  v_res := dispatch_transfer(v_doc, true, (select id from drivers where licence_no = 'D-ACC-0045123'), (select id from vehicles where registration_no = 'GR 4521-22'));

  -- Delivery job in Accra, delivered and verified (counts toward this month's payout)
  insert into job_orders(org_id, branch_id, job_type, requested_by, origin, destination, distance_km, customer_id, contact_name, contact_phone, scheduled_at,
                         invoice_id, instructions, created_by)
  values (p_org, acc, 'delivery', v_sys, 'Accra branch', 'Site 4, Oyarifa', 12, (select id from customers where code = 'CUS-0007'), 'Kofi Agyeman', '0244556677',
          now(), (select id from sales_invoices where customer_id = (select id from customers where code = 'CUS-0007') order by created_at limit 1),
          'Call the site manager on arrival', v_sys)
  returning id into v_job;
  insert into job_order_items(org_id, job_id, description, qty) values (p_org, v_job, 'Ghacem cement 50kg', 20), (p_org, v_job, 'Iron rod 12mm', 8);
  v_res := assign_job(v_job, (select id from drivers where licence_no = 'D-ACC-0045123'), (select id from vehicles where registration_no = 'GR 4521-22'));
  update job_orders set status = 'delivered', accepted_at = now(), started_at = now() - interval '2 hours', delivered_at = now() - interval '1 hour' where id = v_job;
  insert into proof_of_delivery(org_id, branch_id, job_id, recipient_name, recipient_phone, signature_path, gps_lat, gps_lng)
  values (p_org, acc, v_job, 'Kofi Agyeman', '0244556677', p_org || '/' || acc || '/pod/' || v_job || '/signature.png', 5.7920, -0.1120);
  perform verify_job(v_job);
  -- Tamale: an assigned pickup
  insert into job_orders(org_id, branch_id, job_type, requested_by, origin, destination, scheduled_at, instructions, created_by)
  values (p_org, tml, 'pickup', v_sys, 'Makola Wholesale (Tamale depot)', 'Tamale branch', now() + interval '1 day', 'Collect 20 bags of rice', v_sys)
  returning id into v_job;
  perform assign_job(v_job, (select id from drivers where licence_no = 'D-TML-0011223'), null);

  -- Online order from Ama (portal) awaiting acceptance in Accra
  insert into online_orders(org_id, branch_id, doc_no, customer_id, contact_name, contact_phone, fulfilment, delivery_address, pay_method, subtotal, tax_total,
                            grand_total, status_history, created_by)
  values (p_org, acc, next_doc_number(p_org, acc, 'ORD'), (select id from customers where code = 'CUS-0001'), 'Ama Mensah', '0244123456', 'delivery',
          'East Legon, Accra', 'on_delivery', 0, 0, 0, jsonb_build_array(jsonb_build_object('status', 'new', 'at', now())), v_sys)
  returning to_jsonb(online_orders.*) into v_order;
  insert into online_order_lines(org_id, order_id, line_no, product_id, qty, unit_price)
  select p_org, (v_order ->> 'id')::uuid, 1, p.id, 1, tier_price(p.id, (select id from price_tiers where org_id = p_org and code = 'GENERAL'))
    from products p where p.sku = 'ELEC-TV55';
  update online_orders o set subtotal = l.s, tax_total = round(l.s * 0.2, 2), grand_total = l.s + round(l.s * 0.2, 2)
    from (select sum(qty * unit_price) as s from online_order_lines where order_id = (v_order ->> 'id')::uuid) l where o.id = (v_order ->> 'id')::uuid;

  -- A support ticket from Northern Star
  perform impersonate(v_sys);
  insert into tickets(org_id, branch_id, doc_no, customer_id, category, priority, subject, description, status, source, first_response_due, resolution_due, created_by)
  values (p_org, tml, next_doc_number(p_org, tml, 'TKT'), (select id from customers where code = 'CUS-0008'), 'delivery', 'high', 'Late delivery of freezers',
          'Our order of 2 chest freezers was promised for Monday.', 'open', 'staff', now() + interval '4 hours', now() + interval '24 hours', v_sys);
  insert into ticket_messages(org_id, branch_id, ticket_id, author_user, body)
  select org_id, branch_id, id, v_sys, description from tickets where org_id = p_org;

  update profiles set is_active = false where id = v_sys;
  perform impersonate(v_caller);
end $$;
revoke execute on function load_demo_transactions(uuid) from public, anon, authenticated;

do $$
begin
  if current_setting('inventorypro.seed_demo', true) = 'on'
     and not exists (select 1 from sales_invoices where org_id = '00000000-0000-0000-0000-0000000000a1' and status = 'posted' and doc_no not like '%-OPN-%') then
    perform load_demo_transactions('00000000-0000-0000-0000-0000000000a1');
  end if;
end $$;

-- finish: the seed profile cannot be used for anything else
update profiles set is_active = false where id = '00000000-0000-0000-0000-00000000a001';
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);
