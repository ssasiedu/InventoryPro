-- 0021_org_defaults.sql
-- Default set-up for a new organisation: permissions, roles, Ghana SME chart of accounts, posting rules, taxes (Act 1151),
-- price tiers, payment terms, approval rules, settings, SMS templates, CRM stages, SLA policies; plus create_branch().
set search_path to public, extensions;

-- ---------------------------------------------------------------- permission catalogue (global)
insert into permissions(code, module, description, is_sensitive) values
  ('admin.all', 'admin', 'Everything (Super Admin)', true),
  ('branches.all', 'admin', 'Access all branches and the consolidated view', true),
  ('settings.view', 'settings', 'View settings', false),
  ('settings.edit', 'settings', 'Edit settings, number sequences, posting rules', true),
  ('branding.edit', 'settings', 'Edit company profile, theme and document designer', false),
  ('roles.manage', 'admin', 'Edit roles and permissions', true),
  ('users.manage', 'admin', 'Create and edit users and their branches', true),
  ('periods.lock', 'finance', 'Create fiscal years, soft-close and lock periods', true),
  ('audit.view', 'admin', 'View the audit trail and login history', false),
  ('approvals.view', 'admin', 'View all approval requests', false),
  ('import.run', 'admin', 'Import master data', false),
  ('export.run', 'admin', 'Export lists and reports', false),
  ('backup.export', 'admin', 'Full data backup export', true),
  ('dashboard.view', 'dashboard', 'View the login dashboard', false),
  ('customers.view', 'customers', 'View customers', false),
  ('customers.edit', 'customers', 'Create and edit customers', false),
  ('customers.credit_edit', 'customers', 'Change credit limits and terms', true),
  ('vendors.view', 'vendors', 'View vendors', false),
  ('vendors.edit', 'vendors', 'Create and edit vendors', false),
  ('products.view', 'products', 'View products', false),
  ('products.edit', 'products', 'Create and edit products', false),
  ('pricing.view', 'pricing', 'View costs, margins and price history', false),
  ('pricing.edit', 'pricing', 'Edit price tiers and rules; recalculate prices', true),
  ('pricing.override', 'pricing', 'Set manual prices', true),
  ('pricing.approve', 'pricing', 'Approve queued price changes', true),
  ('taxes.view', 'taxes', 'View tax set-up and reports', false),
  ('taxes.edit', 'taxes', 'Edit tax rates and groups', true),
  ('inventory.view', 'inventory', 'View stock, ledger and stock documents', false),
  ('inventory.edit', 'inventory', 'Create stock documents, bins and warehouses', false),
  ('inventory.adjust.post', 'inventory', 'Post stock adjustments', false),
  ('inventory.adjust.approve', 'inventory', 'Approve large adjustments', true),
  ('inventory.bin_transfer', 'inventory', 'Post bin-to-bin transfers', false),
  ('inventory.transfer.dispatch', 'inventory', 'Dispatch inter-branch transfers', false),
  ('inventory.transfer.accept', 'inventory', 'Accept inter-branch transfers', false),
  ('inventory.count', 'inventory', 'Run stock counts', false),
  ('inventory.serial.view', 'inventory', 'View the serial register', false),
  ('sales.view', 'sales', 'View sales documents', false),
  ('sales.edit', 'sales', 'Create proformas and invoices', false),
  ('sales.post', 'sales', 'Post invoices', false),
  ('sales.void', 'sales', 'Request invoice voids', false),
  ('sales.void.approve', 'sales', 'Approve voids', true),
  ('sales.discount.cashier', 'sales', 'Cashier discount (walk-in / General tier, up to the cashier limit)', false),
  ('sales.discount.line', 'sales', 'Give line discounts (within the user limit)', false),
  ('sales.discount.unlimited', 'sales', 'Give any discount', true),
  ('sales.discount.approve', 'sales', 'Approve discounts above limit (manager override / PIN)', true),
  ('sales.price_override', 'sales', 'Change unit prices on documents', true),
  ('sales.sell_below_cost', 'sales', 'Sell below cost', true),
  ('sales.credit_override', 'sales', 'Approve credit limit overrides', true),
  ('sales.returns', 'sales', 'Credit notes and returns', false),
  ('sales.online_orders', 'sales', 'Manage online orders', false),
  ('pos.use', 'pos', 'Use the POS and open a till', false),
  ('pos.till.manage', 'pos', 'View and close any till in the branch', false),
  ('payments.view', 'payments', 'View receipts and payments', false),
  ('payments.edit', 'payments', 'Create receipts', false),
  ('payments.post', 'payments', 'Post and allocate receipts', false),
  ('payments.reverse', 'payments', 'Request receipt reversals', false),
  ('payments.reverse.approve', 'payments', 'Approve receipt reversals', true),
  ('cheques.record', 'payments', 'Record cheques received', false),
  ('cheques.manage', 'payments', 'Deposit, clear, bounce and replace cheques', false),
  ('advances.refund', 'payments', 'Request advance refunds', false),
  ('advances.refund.approve', 'payments', 'Approve advance refunds', true),
  ('hubtel.use', 'payments', 'Send Hubtel MoMo prompts and checkout links', false),
  ('purchasing.view', 'purchasing', 'View purchasing documents', false),
  ('purchasing.edit', 'purchasing', 'Create requisitions and POs', false),
  ('purchasing.approve', 'purchasing', 'Approve requisitions and POs', false),
  ('purchasing.grn', 'purchasing', 'Receive goods (GRN) and landed costs', false),
  ('purchasing.bill', 'purchasing', 'Enter vendor bills and debit notes', false),
  ('purchasing.pay', 'purchasing', 'Pay vendors', false),
  ('purchasing.pay.approve', 'purchasing', 'Approve vendor payments above threshold', true),
  ('finance.view', 'finance', 'View the general ledger and finance documents', false),
  ('finance.edit', 'finance', 'Create journals, accounts and bank accounts', false),
  ('finance.post', 'finance', 'Post journals and transfers', false),
  ('finance.journal.approve', 'finance', 'Approve manual journals above threshold', true),
  ('finance.post_closed_period', 'finance', 'Post into soft-closed periods', true),
  ('finance.bank_rec', 'finance', 'Bank reconciliation', false),
  ('expenses.view', 'finance', 'View expenses', false),
  ('expenses.edit', 'finance', 'Enter and post expenses', false),
  ('expenses.approve', 'finance', 'Approve expenses above threshold', false),
  ('fleet.view', 'fleet', 'View fleet', false),
  ('fleet.edit', 'fleet', 'Manage vehicles, drivers, rate cards and jobs', false),
  ('fleet.jobs.verify', 'fleet', 'Verify delivered jobs', false),
  ('fleet.rate_override', 'fleet', 'Override driver amounts', true),
  ('fleet.payout.run', 'fleet', 'Run and pay driver payouts', false),
  ('fleet.payout.approve', 'fleet', 'Approve driver payouts', true),
  ('fleet.maintenance', 'fleet', 'Work orders and vehicle issues', false),
  ('hr.view', 'hr', 'View employees and attendance', false),
  ('hr.edit', 'hr', 'Edit employee records', false),
  ('hr.attendance.correct', 'hr', 'Correct attendance', false),
  ('hr.attendance.lock', 'hr', 'Approve and lock monthly attendance', false),
  ('hr.leave.approve', 'hr', 'Approve leave', false),
  ('hr.kiosk', 'hr', 'Run the shared check-in kiosk', false),
  ('crm.view', 'crm', 'View CRM', false),
  ('crm.edit', 'crm', 'Edit leads and activities', false),
  ('tickets.view', 'tickets', 'View tickets', false),
  ('tickets.edit', 'tickets', 'Create tickets for customers', false),
  ('tickets.respond', 'tickets', 'Respond to and resolve tickets', false),
  ('sms.view', 'sms', 'View SMS log and usage', false),
  ('sms.send', 'sms', 'Send direct SMS', false),
  ('sms.campaigns', 'sms', 'Bulk campaigns and surveys', false),
  ('sms.templates', 'sms', 'Edit SMS templates', false),
  ('reports.view', 'reports', 'Open the report library', false),
  ('reports.sales', 'reports', 'Sales and profitability reports (all users)', false),
  ('reports.own_sales_only', 'reports', 'Limit sales reports to own sales', false),
  ('reports.finance', 'reports', 'Finance and tax reports', false),
  ('reports.inventory', 'reports', 'Inventory reports', false),
  ('reports.purchasing', 'reports', 'Purchasing reports', false),
  ('reports.fleet', 'reports', 'Fleet reports', false),
  ('reports.hr', 'reports', 'HR reports', false),
  ('reports.director', 'reports', 'Director insights and branch league', false)
on conflict (code) do update set module = excluded.module, description = excluded.description, is_sensitive = excluded.is_sensitive;

-- ---------------------------------------------------------------- org defaults
create or replace function seed_org_defaults(p_org uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_role uuid; r record; v_year integer := extract(year from local_today(p_org))::int; v_survey uuid;
begin
  -- roles
  insert into roles(org_id, code, name, description, is_system, portal_only) values
    (p_org, 'SUPER_ADMIN', 'Super Admin', 'Everything, including settings, roles, branding and period locks', true, false),
    (p_org, 'DIRECTOR', 'Director', 'All branches, all reports, approvals', true, false),
    (p_org, 'BRANCH_MANAGER', 'Branch Manager', 'Everything in their branch, approvals, transfer acceptance', true, false),
    (p_org, 'ACCOUNTANT', 'Accountant', 'Finance, journals, cheques, bank reconciliation, expenses, reports', true, false),
    (p_org, 'CASHIER', 'Cashier', 'POS, walk-in sales, receipts, till sessions, cashier discount', true, false),
    (p_org, 'SALES_REP', 'Sales Rep', 'Customers, proformas, invoices, CRM', true, false),
    (p_org, 'WAREHOUSE', 'Warehouse Manager / Storekeeper', 'Bins, adjustments, transfers, goods receipts, counts', true, false),
    (p_org, 'PURCHASING', 'Purchasing Officer', 'Vendors, purchase orders, GRNs, vendor bills', true, false),
    (p_org, 'FLEET_MANAGER', 'Fleet Manager', 'Vehicles, drivers, jobs, rate cards, fuel, maintenance, payouts', true, false),
    (p_org, 'HR_OFFICER', 'HR Officer', 'Employee records, attendance and attendance reports', true, false),
    (p_org, 'KIOSK', 'Attendance Kiosk', 'Shared branch tablet for staff check-in with PIN', true, false),
    (p_org, 'DRIVER', 'Driver', 'Driver portal only', true, true),
    (p_org, 'EMPLOYEE', 'Employee', 'Staff portal only', true, true),
    (p_org, 'CUSTOMER', 'Customer', 'Customer portal only', true, true)
  on conflict (org_id, code) do nothing;

  for r in select * from (values
    ('SUPER_ADMIN', array['admin.all', 'branches.all']),
    ('DIRECTOR', array['branches.all', 'dashboard.view', 'settings.view', 'audit.view', 'approvals.view', 'export.run', 'customers.view', 'vendors.view',
       'products.view', 'pricing.view', 'pricing.approve', 'taxes.view', 'inventory.view', 'inventory.adjust.approve', 'inventory.serial.view', 'sales.view',
       'sales.void.approve', 'sales.discount.approve', 'sales.credit_override', 'payments.view', 'payments.reverse.approve', 'advances.refund.approve',
       'purchasing.view', 'purchasing.approve', 'purchasing.pay.approve', 'finance.view', 'finance.journal.approve', 'expenses.view', 'expenses.approve',
       'fleet.view', 'fleet.payout.approve', 'hr.view', 'hr.leave.approve', 'crm.view', 'tickets.view', 'sms.view', 'reports.view', 'reports.sales',
       'reports.finance', 'reports.inventory', 'reports.purchasing', 'reports.fleet', 'reports.hr', 'reports.director']),
    ('BRANCH_MANAGER', array['dashboard.view', 'approvals.view', 'export.run', 'customers.view', 'customers.edit', 'customers.credit_edit', 'vendors.view',
       'products.view', 'pricing.view', 'taxes.view', 'inventory.view', 'inventory.edit', 'inventory.adjust.post', 'inventory.adjust.approve',
       'inventory.bin_transfer', 'inventory.transfer.dispatch', 'inventory.transfer.accept', 'inventory.count', 'inventory.serial.view',
       'sales.view', 'sales.edit', 'sales.post', 'sales.void', 'sales.void.approve', 'sales.discount.cashier', 'sales.discount.line',
       'sales.discount.approve', 'sales.price_override', 'sales.credit_override', 'sales.returns', 'sales.online_orders', 'pos.use', 'pos.till.manage',
       'payments.view', 'payments.edit', 'payments.post', 'payments.reverse', 'payments.reverse.approve', 'cheques.record', 'cheques.manage',
       'advances.refund', 'advances.refund.approve', 'hubtel.use', 'purchasing.view', 'purchasing.approve', 'finance.view', 'expenses.view',
       'expenses.edit', 'expenses.approve', 'fleet.view', 'fleet.edit', 'fleet.jobs.verify', 'fleet.maintenance', 'hr.view', 'hr.leave.approve',
       'crm.view', 'crm.edit', 'tickets.view', 'tickets.edit', 'tickets.respond', 'sms.view', 'sms.send', 'reports.view', 'reports.sales',
       'reports.inventory', 'reports.fleet', 'reports.hr']),
    ('ACCOUNTANT', array['dashboard.view', 'export.run', 'customers.view', 'customers.credit_edit', 'vendors.view', 'products.view', 'pricing.view',
       'taxes.view', 'taxes.edit', 'inventory.view', 'sales.view', 'payments.view', 'payments.edit', 'payments.post', 'payments.reverse',
       'cheques.record', 'cheques.manage', 'advances.refund', 'hubtel.use', 'purchasing.view', 'purchasing.bill', 'purchasing.pay', 'finance.view',
       'finance.edit', 'finance.post', 'finance.bank_rec', 'expenses.view', 'expenses.edit', 'reports.view', 'reports.sales', 'reports.finance',
       'reports.inventory', 'reports.purchasing', 'sms.view']),
    ('CASHIER', array['dashboard.view', 'customers.view', 'customers.edit', 'products.view', 'inventory.view', 'sales.view', 'sales.edit', 'sales.post',
       'sales.discount.cashier', 'pos.use', 'payments.view', 'payments.edit', 'payments.post', 'cheques.record', 'hubtel.use', 'reports.view',
       'reports.own_sales_only']),
    ('SALES_REP', array['dashboard.view', 'customers.view', 'customers.edit', 'products.view', 'inventory.view', 'sales.view', 'sales.edit', 'sales.post',
       'sales.discount.line', 'payments.view', 'hubtel.use', 'crm.view', 'crm.edit', 'tickets.view', 'tickets.edit', 'reports.view',
       'reports.own_sales_only', 'sms.send']),
    ('WAREHOUSE', array['dashboard.view', 'products.view', 'inventory.view', 'inventory.edit', 'inventory.adjust.post', 'inventory.bin_transfer',
       'inventory.transfer.dispatch', 'inventory.count', 'inventory.serial.view', 'purchasing.view', 'purchasing.grn', 'reports.view', 'reports.inventory']),
    ('PURCHASING', array['dashboard.view', 'vendors.view', 'vendors.edit', 'products.view', 'pricing.view', 'inventory.view', 'purchasing.view',
       'purchasing.edit', 'purchasing.grn', 'purchasing.bill', 'reports.view', 'reports.purchasing']),
    ('FLEET_MANAGER', array['dashboard.view', 'fleet.view', 'fleet.edit', 'fleet.jobs.verify', 'fleet.rate_override', 'fleet.payout.run', 'fleet.maintenance',
       'reports.view', 'reports.fleet', 'sms.send']),
    ('HR_OFFICER', array['dashboard.view', 'hr.view', 'hr.edit', 'hr.attendance.correct', 'hr.attendance.lock', 'hr.leave.approve', 'reports.view',
       'reports.hr', 'sms.send']),
    ('KIOSK', array['hr.kiosk'])
  ) as x(code, perms) loop
    select id into v_role from roles where org_id = p_org and code = r.code;
    insert into role_permissions(role_id, permission_code, org_id) select v_role, unnest(r.perms), p_org on conflict do nothing;
  end loop;

  -- chart of accounts (Ghana SME)
  insert into accounts(org_id, code, name, account_type, sub_type, is_cash_bank, control_type, is_postable, is_memo) values
    (p_org, '1000', 'Assets', 'asset', null, false, null, false, false),
    (p_org, '1100', 'Current assets', 'asset', 'current_asset', false, null, false, false),
    (p_org, '1110', 'Cash on hand', 'asset', 'current_asset', true, null, true, false),
    (p_org, '1120', 'Petty cash', 'asset', 'current_asset', true, null, true, false),
    (p_org, '1130', 'Bank accounts', 'asset', 'current_asset', false, null, false, false),
    (p_org, '1131', 'Bank – current account', 'asset', 'current_asset', true, null, true, false),
    (p_org, '1140', 'MoMo clearing (Hubtel)', 'asset', 'current_asset', true, null, true, false),
    (p_org, '1150', 'Card clearing', 'asset', 'current_asset', true, null, true, false),
    (p_org, '1200', 'Accounts receivable', 'asset', 'current_asset', false, 'AR', true, false),
    (p_org, '1210', 'Cheques pending (memo)', 'asset', 'current_asset', false, null, true, true),
    (p_org, '1220', 'WHT receivable', 'asset', 'current_asset', false, null, true, false),
    (p_org, '1300', 'Inventory', 'asset', 'current_asset', false, 'INVENTORY', true, false),
    (p_org, '1400', 'Input taxes recoverable', 'asset', 'current_asset', false, null, false, false),
    (p_org, '1410', 'Input VAT recoverable', 'asset', 'current_asset', false, null, true, false),
    (p_org, '1420', 'Input NHIL recoverable', 'asset', 'current_asset', false, null, true, false),
    (p_org, '1430', 'Input GETFund recoverable', 'asset', 'current_asset', false, null, true, false),
    (p_org, '1500', 'Driver advances', 'asset', 'current_asset', false, null, true, false),
    (p_org, '1510', 'Staff advances', 'asset', 'current_asset', false, null, true, false),
    (p_org, '1600', 'Prepayments', 'asset', 'current_asset', false, null, true, false),
    (p_org, '1700', 'Fixed assets', 'asset', 'fixed_asset', false, null, false, false),
    (p_org, '1710', 'Motor vehicles', 'asset', 'fixed_asset', false, null, true, false),
    (p_org, '1720', 'Furniture and equipment', 'asset', 'fixed_asset', false, null, true, false),
    (p_org, '1790', 'Accumulated depreciation', 'asset', 'fixed_asset', false, null, true, false),
    (p_org, '2000', 'Liabilities', 'liability', null, false, null, false, false),
    (p_org, '2100', 'Accounts payable', 'liability', 'current_liability', false, 'AP', true, false),
    (p_org, '2110', 'Goods received not invoiced (GRNI)', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2120', 'Landed cost clearing', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2200', 'VAT output', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2210', 'NHIL payable', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2220', 'GETFund payable', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2230', 'WHT payable', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2300', 'Customer advances', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2400', 'Driver payable', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2410', 'Accrued expenses', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2420', 'SSNIT payable', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2430', 'PAYE payable', 'liability', 'current_liability', false, null, true, false),
    (p_org, '2500', 'Loans', 'liability', 'long_term_liability', false, null, true, false),
    (p_org, '3000', 'Equity', 'equity', null, false, null, false, false),
    (p_org, '3100', 'Share capital', 'equity', 'equity', false, null, true, false),
    (p_org, '3200', 'Retained earnings', 'equity', 'equity', false, null, true, false),
    (p_org, '3300', 'Opening balance equity', 'equity', 'equity', false, null, true, false),
    (p_org, '4000', 'Income', 'income', null, false, null, false, false),
    (p_org, '4100', 'Sales', 'income', 'sales', false, null, true, false),
    (p_org, '4110', 'Sales returns', 'income', 'sales', false, null, true, false),
    (p_org, '4200', 'Delivery income', 'income', 'other_income', false, null, true, false),
    (p_org, '4300', 'Other income', 'income', 'other_income', false, null, true, false),
    (p_org, '5000', 'Cost of sales', 'cost_of_sales', null, false, null, false, false),
    (p_org, '5100', 'Cost of goods sold', 'cost_of_sales', 'cogs', false, null, true, false),
    (p_org, '5200', 'Inventory adjustments', 'cost_of_sales', 'cogs', false, null, true, false),
    (p_org, '5300', 'Purchase price variance', 'cost_of_sales', 'cogs', false, null, true, false),
    (p_org, '6000', 'Expenses', 'expense', null, false, null, false, false),
    (p_org, '6100', 'Salaries and wages', 'expense', 'staff', false, null, true, false),
    (p_org, '6110', 'Driver allowances', 'expense', 'fleet', false, null, true, false),
    (p_org, '6200', 'Rent', 'expense', 'occupancy', false, null, true, false),
    (p_org, '6300', 'Electricity and water', 'expense', 'occupancy', false, null, true, false),
    (p_org, '6400', 'Fuel', 'expense', 'fleet', false, null, true, false),
    (p_org, '6410', 'Vehicle maintenance', 'expense', 'fleet', false, null, true, false),
    (p_org, '6500', 'Hubtel charges', 'expense', 'finance', false, null, true, false),
    (p_org, '6510', 'Bank charges', 'expense', 'finance', false, null, true, false),
    (p_org, '6600', 'SMS and communication', 'expense', 'admin', false, null, true, false),
    (p_org, '6700', 'Office supplies', 'expense', 'admin', false, null, true, false),
    (p_org, '6800', 'Depreciation', 'expense', 'admin', false, null, true, false),
    (p_org, '6900', 'Miscellaneous expenses', 'expense', 'admin', false, null, true, false)
  on conflict (org_id, code) do nothing;
  update accounts a set parent_id = p.id from accounts p
   where a.org_id = p_org and p.org_id = p_org and a.parent_id is null
     and a.code not in ('1000', '2000', '3000', '4000', '5000', '6000')
     and p.code = case when a.code in ('1100', '1700') then '1000'
                       when a.code = '1131' then '1130'
                       when a.code in ('1410', '1420', '1430') then '1400'
                       when a.code like '17%' then '1700'
                       when a.code like '1%' then '1100'
                       else left(a.code, 1) || '000' end;

  insert into posting_rules(org_id, role, account_id, description)
  select p_org, x.role, a.id, x.descr from (values
    ('AR', '1200', 'Customer receivables control'), ('AP', '2100', 'Vendor payables control'), ('SALES', '4100', 'Sales revenue'),
    ('SALES_RETURNS', '4110', 'Sales returns'), ('COGS', '5100', 'Cost of goods sold'), ('INVENTORY', '1300', 'Inventory control'),
    ('INV_ADJ', '5200', 'Inventory adjustments'), ('PURCHASE_PRICE_VARIANCE', '5300', 'Bill vs GRN price variance'), ('GRNI', '2110', 'GRNI accrual'),
    ('LANDED_COST_CLEARING', '2120', 'Landed cost clearing'), ('CUSTOMER_ADVANCES', '2300', 'Customer advances'), ('CASH', '1110', 'Cash receipts'),
    ('BANK', '1131', 'Bank transfers and cheques'), ('MOMO_CLEARING', '1140', 'MoMo / Hubtel'), ('CARD_CLEARING', '1150', 'Card payments'),
    ('PETTY_CASH', '1120', 'Petty cash'), ('WHT_PAYABLE', '2230', 'WHT deducted from vendors'), ('WHT_RECEIVABLE', '1220', 'WHT deducted by customers'),
    ('DRIVER_ALLOWANCES', '6110', 'Driver job payments'), ('DRIVER_PAYABLE', '2400', 'Driver payouts due'), ('DRIVER_ADVANCES', '1500', 'Driver advances'),
    ('FUEL', '6400', 'Fuel'), ('VEHICLE_MAINTENANCE', '6410', 'Vehicle maintenance'), ('HUBTEL_CHARGES', '6500', 'Hubtel fees'),
    ('BANK_CHARGES', '6510', 'Bank charges'), ('OPENING_BALANCE', '3300', 'Opening balances'), ('CHEQUES_PENDING', '1210', 'Pending cheques (memo)'),
    ('DELIVERY_INCOME', '4200', 'Delivery charges')
  ) x(role, code, descr) join accounts a on a.org_id = p_org and a.code = x.code
  on conflict (org_id, role) do nothing;

  -- taxes: VAT Act 2025 (Act 1151), effective 1 January 2026. All three on the same taxable value; no COVID-19 levy.
  insert into tax_rates(org_id, code, name, rate, effective_from, output_account_id, input_account_id, is_recoverable, sort_order)
  select p_org, x.code, x.name, x.rate, date '2026-01-01', o.id, i.id, true, x.so from (values
    ('NHIL', 'NHIL', 0.025, '2210', '1420', 1), ('GETFUND', 'GETFund Levy', 0.025, '2220', '1430', 2), ('VAT', 'VAT', 0.15, '2200', '1410', 3)
  ) x(code, name, rate, out_code, in_code, so)
  join accounts o on o.org_id = p_org and o.code = x.out_code join accounts i on i.org_id = p_org and i.code = x.in_code
  where not exists (select 1 from tax_rates t where t.org_id = p_org and t.code = x.code);
  insert into tax_groups(org_id, code, name, tax_class) values
    (p_org, 'STANDARD', 'Standard rated (VAT + NHIL + GETFund)', 'standard'),
    (p_org, 'ZERO', 'Zero-rated (0%)', 'zero_rated'),
    (p_org, 'EXEMPT', 'Exempt (no tax)', 'exempt')
  on conflict (org_id, tax_class) do nothing;
  insert into tax_group_rates(tax_group_id, tax_code, org_id)
  select g.id, c, p_org from tax_groups g cross join unnest(array['VAT', 'NHIL', 'GETFUND']) c where g.org_id = p_org and g.tax_class = 'standard'
  on conflict do nothing;

  insert into payment_terms(org_id, code, name, days, is_cash) values
    (p_org, 'CASH', 'Cash', 0, true), (p_org, 'NET7', 'Net 7', 7, false), (p_org, 'NET14', 'Net 14', 14, false),
    (p_org, 'NET30', 'Net 30', 30, false), (p_org, 'NET45', 'Net 45', 45, false), (p_org, 'NET60', 'Net 60', 60, false)
  on conflict (org_id, code) do nothing;

  insert into price_tiers(org_id, code, name, method, value, rounding, tax_inclusive, sort_order) values
    (p_org, 'GENERAL', 'General', 'markup', 30, 'nearest_0_50', false, 1),
    (p_org, 'DEALER', 'Dealer', 'markup', 15, 'none', false, 2),
    (p_org, 'PLATINUM', 'Platinum', 'margin', 20, 'none', false, 3),
    (p_org, 'SPECIAL', 'Special', 'addon', 10, 'none', false, 4)
  on conflict (org_id, code) do nothing;

  insert into approval_rules(org_id, code, description, threshold, approver_permission) values
    (p_org, 'DISCOUNT_OVER_LIMIT', 'Discount above the user limit', 0, 'sales.discount.approve'),
    (p_org, 'CREDIT_OVERRIDE', 'Credit limit override', 0, 'sales.credit_override'),
    (p_org, 'ADJUSTMENT_VALUE', 'Stock adjustment above value', 1000, 'inventory.adjust.approve'),
    (p_org, 'MANUAL_JOURNAL', 'Manual journal above value', 10000, 'finance.journal.approve'),
    (p_org, 'VOID', 'Invoice void', 0, 'sales.void.approve'),
    (p_org, 'DRIVER_PAYOUT', 'Driver payout run', 0, 'fleet.payout.approve'),
    (p_org, 'VENDOR_PAYMENT', 'Vendor payment above value', 20000, 'purchasing.pay.approve'),
    (p_org, 'ADVANCE_REFUND', 'Customer advance refund', 0, 'advances.refund.approve'),
    (p_org, 'RECEIPT_REVERSAL', 'Receipt reversal', 0, 'payments.reverse.approve'),
    (p_org, 'EXPENSE', 'Expense above value', 2000, 'expenses.approve')
  on conflict (org_id, code) do nothing;

  insert into settings(org_id, key, value)
  select p_org, k, v from (values
    ('cashier_discount_pct', '3'::jsonb), ('cheque_clearing_days', '3'), ('price_recalc_mode', '"auto"'), ('tax_rounding', '"invoice"'),
    ('otp_length', '6'), ('otp_ttl_seconds', '300'), ('reminder_days_before', '3'), ('sms_quiet_start', '"20:00"'), ('sms_quiet_end', '"08:00"'),
    ('sms_cost_per_segment', '0.035'), ('wht_rate_default', '0.03'), ('default_warranty_days', '365'), ('serial_duplicate_mode', '"warn"'),
    ('proforma_validity_days', '14'), ('waybill_link_hours', '72'), ('block_cheques_after_bounces', '2'), ('cheque_alert_sms', 'false'),
    ('journal_segregation', 'true'), ('store_enabled', 'true'), ('store_delivery_charge', '0'), ('loyalty_points_per_ghs', '0'),
    ('demo_mode', 'false'), ('app_base_url', '""'), ('grn_over_receipt_pct', '0'), ('default_credit_mode', '"block"'),
    ('session_timeout_minutes', '30'), ('mfa_required_roles', '["SUPER_ADMIN","DIRECTOR","ACCOUNTANT"]'),
    ('theme', '{"primary":"#0f766e","secondary":"#1e293b","accent":"#f59e0b","mode":"system","font":"Inter","radius":"0.5rem","density":"comfortable","login_welcome":"Welcome back","login_background":null}'),
    ('localisation', '{"currency_symbol":"GH₵","currency_code":"GHS","date_format":"DD/MM/YYYY","timezone":"Africa/Accra","first_day_of_week":1,"language":"en"}'),
    ('hubtel', '{"mode":"mock","merchant_account":"","sender_id":"InventoryPro"}'),
    ('documents', '{"sales_invoice":{"format":"a4","layout":"with_tax","footer":"Thank you for your business.","terms":"Goods sold are not returnable after 7 days.","show_signature":true,"watermark":null},"proforma":{"format":"a4","layout":"with_tax","watermark":"PROFORMA"},"receipt":{"format":"pos80","layout":"with_tax"},"waybill":{"format":"a4"},"statement":{"format":"a4"}}'),
    ('fleet_fuel_anomaly_pct', '20'), ('slow_moving_days', '90'), ('at_risk_days', '60')
  ) x(k, v)
  on conflict (org_id, key) where branch_id is null do nothing;

  insert into sms_templates(org_id, event, name, body, is_marketing)
  select p_org, e, n, b, m from (values
    ('invoice_raised', 'Invoice raised', 'Dear {{customer}}, invoice {{doc_no}} of GHS {{amount}} is due {{due_date}}. Pay online: {{link}} - {{company}}', false),
    ('payment_received', 'Payment received', 'Dear {{customer}}, we received GHS {{amount}} (receipt {{doc_no}}). New balance: GHS {{balance}}. Thank you - {{company}}', false),
    ('advance_received', 'Advance received', 'Dear {{customer}}, we received an advance of GHS {{amount}} (receipt {{doc_no}}). Thank you - {{company}}', false),
    ('cheque_received', 'Cheque received', 'Dear {{customer}}, we received cheque {{cheque_no}} for GHS {{amount}} dated {{cheque_date}}. It will be credited when it clears - {{company}}', false),
    ('cheque_cleared', 'Cheque cleared', 'Dear {{customer}}, cheque {{cheque_no}} for GHS {{amount}} has cleared (receipt {{doc_no}}). Balance: GHS {{balance}} - {{company}}', false),
    ('cheque_bounced', 'Cheque bounced', 'Dear {{customer}}, cheque {{cheque_no}} for GHS {{amount}} was returned unpaid ({{reason}}). Please contact us - {{company}}', false),
    ('payment_reminder', 'Payment reminder', 'Dear {{customer}}, invoice {{doc_no}} of GHS {{amount}} is due on {{due_date}}. Pay: {{link}} - {{company}}', false),
    ('payment_overdue', 'Payment overdue', 'Dear {{customer}}, invoice {{doc_no}} (GHS {{amount}}) is {{days}} day(s) overdue. Please pay: {{link}} - {{company}}', false),
    ('statement_link', 'Statement link', 'Dear {{customer}}, your statement is ready: {{link}} - {{company}}', false),
    ('birthday', 'Customer birthday', 'Happy birthday {{customer}}! Thank you for choosing {{company}}. Wishing you a wonderful year.', true),
    ('birthday_staff', 'Staff birthday', 'Happy birthday {{name}}! Everyone at {{company}} wishes you a great day.', false),
    ('survey', 'Survey invitation', 'Dear {{customer}}, how did we do? Tell us in 1 minute: {{link}} - {{company}}', true),
    ('transfer_dispatched', 'Transfer dispatched', 'Transfer {{doc_no}} of {{items}} items from {{from_branch}} is on its way. Review: {{link}}', false),
    ('transfer_accepted', 'Transfer accepted', 'Transfer {{doc_no}} has been {{status}} at {{to_branch}}.', false),
    ('online_order_new', 'New online order', 'New online order {{doc_no}} from {{customer}}, GHS {{amount}}. Open: {{link}}', false),
    ('order_status', 'Order status', 'Dear {{customer}}, your order {{doc_no}} is {{status}}. - {{company}}', false),
    ('waybill_link', 'Waybill link', 'Hi {{driver}}, job {{doc_no}} to {{destination}} ({{scheduled}}). Open your waybill: {{link}}', false),
    ('document_expiry', 'Document expiry', '{{what}} for {{subject}} expires on {{date}} ({{days}} days).', false),
    ('ticket_reply', 'Ticket reply', 'Dear {{customer}}, we have replied to your ticket {{doc_no}}: {{link}} - {{company}}', false),
    ('otp', 'Portal login code', 'Your {{company}} login code is {{code}}. It expires in {{minutes}} minutes. Do not share it.', false),
    ('driver_payout', 'Driver payout', 'Hi {{driver}}, payout {{period}}: {{jobs}} jobs, GHS {{gross}} less GHS {{deductions}} = GHS {{net}} paid.', false),
    ('po_sent', 'Purchase order', 'Dear {{vendor}}, please find PO {{doc_no}} for GHS {{amount}}, expected {{expected}}. - {{company}}', false),
    ('cheque_due_staff', 'Cheque due (staff)', 'Cheque {{cheque_no}} from {{customer}} (GHS {{amount}}) is due for clearing today.', false),
    ('campaign', 'Campaign', '{{message}}', true),
    ('direct', 'Direct message', '{{message}}', false)
  ) x(e, n, b, m)
  on conflict (org_id, event) where branch_id is null do nothing;

  insert into crm_stages(org_id, name, sort_order, probability, is_won, is_lost, color)
  select p_org, n, s, pr, w, l, c from (values
    ('New', 1, 0.10, false, false, '#64748b'), ('Contacted', 2, 0.20, false, false, '#0ea5e9'), ('Qualified', 3, 0.40, false, false, '#6366f1'),
    ('Proforma sent', 4, 0.60, false, false, '#8b5cf6'), ('Negotiation', 5, 0.80, false, false, '#f59e0b'), ('Won', 6, 1.00, true, false, '#16a34a'),
    ('Lost', 7, 0.00, false, true, '#dc2626')
  ) x(n, s, pr, w, l, c)
  where not exists (select 1 from crm_stages where org_id = p_org);

  insert into ticket_sla_policies(org_id, priority, first_response_hours, resolution_hours) values
    (p_org, 'low', 24, 120), (p_org, 'normal', 8, 72), (p_org, 'high', 4, 24), (p_org, 'urgent', 1, 8)
  on conflict (org_id, priority) do nothing;

  if not exists (select 1 from surveys where org_id = p_org) then
    insert into surveys(org_id, name, intro) values (p_org, 'Customer satisfaction', 'Thank you for buying from us. Please rate your experience.') returning id into v_survey;
    insert into survey_questions(org_id, survey_id, sort_order, question, kind, options) values
      (p_org, v_survey, 1, 'How satisfied are you with our service?', 'scale_5', '{}'),
      (p_org, v_survey, 2, 'Did you find what you were looking for?', 'yes_no', '{}'),
      (p_org, v_survey, 3, 'How did you hear about us?', 'choice', '{Referral,Radio,Social media,Walk-in,Other}'),
      (p_org, v_survey, 4, 'Anything we could do better?', 'text', '{}');
  end if;

  insert into holidays(org_id, holiday_date, name) values
    (p_org, make_date(v_year, 1, 1), 'New Year''s Day'), (p_org, make_date(v_year, 3, 6), 'Independence Day'),
    (p_org, make_date(v_year, 5, 1), 'May Day'), (p_org, make_date(v_year, 12, 25), 'Christmas Day'), (p_org, make_date(v_year, 12, 26), 'Boxing Day')
  on conflict do nothing;

  if not exists (select 1 from fiscal_years where org_id = p_org) then
    perform create_fiscal_year('FY' || v_year, make_date(v_year, 1, 1), p_org);
  end if;

  insert into changelog_entries(version, released_on, title, body)
  select '1.0.0', date '2026-01-15', 'InventoryPro 1.0', 'Multi-branch POS, inventory, finance, fleet, HR, CRM and portals. Ghana VAT Act 1151 tax engine.'
  where not exists (select 1 from changelog_entries where version = '1.0.0');
end $$;

-- Creates a branch with its warehouse, standard bins, In-Transit location, walk-in customer and cash/MoMo/card accounts.
create or replace function create_branch(p_org uuid, p_code text, p_name text, p_address text default null, p_phone text default null,
                                         p_lat numeric default null, p_lng numeric default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_b uuid; v_wh uuid; v_tr_wh uuid; v_floor uuid; v_transit uuid; v_code text := upper(p_code);
begin
  if auth.uid() is not null then perform require_permission('settings.edit'); end if;
  if auth.uid() is not null and p_org <> auth_org_id() then raise exception 'Wrong organisation'; end if;
  insert into branches(org_id, code, name, address, phone, gps_lat, gps_lng) values (p_org, v_code, p_name, p_address, p_phone, p_lat, p_lng) returning id into v_b;
  insert into warehouses(org_id, branch_id, code, name) values (p_org, v_b, 'MAIN', p_name || ' main warehouse') returning id into v_wh;
  insert into warehouses(org_id, branch_id, code, name, is_in_transit) values (p_org, v_b, 'TRANSIT', 'In transit from ' || p_name, true) returning id into v_tr_wh;
  insert into bins(org_id, branch_id, warehouse_id, code, description, bin_type, is_sellable) values
    (p_org, v_b, v_wh, 'REC', 'Receiving', 'receiving', false),
    (p_org, v_b, v_wh, 'MAIN', 'Main store', 'storage', false),
    (p_org, v_b, v_wh, 'FLOOR', 'Sales floor', 'sales_floor', true),
    (p_org, v_b, v_wh, 'DMG', 'Damaged', 'damaged', false);
  insert into bins(org_id, branch_id, warehouse_id, code, description, bin_type, is_sellable)
  values (p_org, v_b, v_tr_wh, 'TRANSIT', 'In transit', 'in_transit', false) returning id into v_transit;
  select id into v_floor from bins where branch_id = v_b and code = 'FLOOR';
  update branches set default_warehouse_id = v_wh, default_sales_bin_id = v_floor, in_transit_bin_id = v_transit where id = v_b;
  insert into customers(org_id, code, customer_type, first_name, last_name, price_tier_id, credit_limit, payment_terms_id, is_walk_in, walk_in_branch_id,
                        home_branch_id, sms_opt_in)
  values (p_org, 'WALKIN-' || v_code, 'individual', 'Walk-in Customer', '(' || v_code || ')',
          (select id from price_tiers where org_id = p_org and code = 'GENERAL'), 0, (select id from payment_terms where org_id = p_org and code = 'CASH'),
          true, v_b, v_b, false);
  insert into bank_accounts(org_id, branch_id, name, kind, gl_account_id, is_default_for) values
    (p_org, v_b, 'Cash – ' || v_code, 'cash', (select id from accounts where org_id = p_org and code = '1110'), '{cash}'),
    (p_org, v_b, 'Petty cash – ' || v_code, 'petty_cash', (select id from accounts where org_id = p_org and code = '1120'), '{}'),
    (p_org, v_b, 'MoMo (Hubtel) – ' || v_code, 'momo', (select id from accounts where org_id = p_org and code = '1140'), '{momo}'),
    (p_org, v_b, 'Card terminal – ' || v_code, 'card_clearing', (select id from accounts where org_id = p_org and code = '1150'), '{card}');
  return v_b;
end $$;
