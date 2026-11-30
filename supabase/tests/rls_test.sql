-- rls_test.sql — proves branch, customer, driver and employee isolation through the API roles (rolled back).
\set ON_ERROR_STOP 1
begin;
set search_path to public, extensions;
create function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL: %', p_label; end if;
  raise notice 'PASS: %', p_label;
end $$;
create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p::text, ''), true),
         set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

do $$
declare v_org uuid := (select id from organizations order by created_at limit 1);
begin
  insert into profiles(id, org_id, full_name, default_branch_id, must_change_password) values
    ('33333333-0000-0000-0000-000000000001', v_org, 'Kumasi Warehouse', (select id from branches where code = 'KSI'), false),
    ('33333333-0000-0000-0000-000000000002', v_org, 'Tamale Accountant', (select id from branches where code = 'TML'), false),
    ('33333333-0000-0000-0000-000000000003', v_org, 'Director', (select id from branches where code = 'ACC'), false);
  insert into user_roles(user_id, role_id, org_id) select u, (select id from roles where org_id = v_org and code = r), v_org from (values
    ('33333333-0000-0000-0000-000000000001'::uuid, 'WAREHOUSE'), ('33333333-0000-0000-0000-000000000002'::uuid, 'ACCOUNTANT'),
    ('33333333-0000-0000-0000-000000000003'::uuid, 'DIRECTOR')) x(u, r);
  insert into user_branches(user_id, branch_id, org_id, is_default) values
    ('33333333-0000-0000-0000-000000000001', (select id from branches where code = 'KSI'), v_org, true),
    ('33333333-0000-0000-0000-000000000002', (select id from branches where code = 'TML'), v_org, true);
  insert into portal_identities(user_id, org_id, kind, phone, customer_id) values
    ('44444444-0000-0000-0000-000000000001', v_org, 'customer', '233302777888', (select id from customers where code = 'CUS-0007'));
  insert into portal_identities(user_id, org_id, kind, phone, driver_id) values
    ('44444444-0000-0000-0000-000000000002', v_org, 'driver', '233244667788', (select id from drivers where licence_no = 'D-ACC-0045123'));
  insert into portal_identities(user_id, org_id, kind, phone, employee_id) values
    ('44444444-0000-0000-0000-000000000003', v_org, 'employee', '233244444555', (select id from employees where staff_id = 'EMP-004'));
end $$;

set local role authenticated;

select pg_temp.as_user('33333333-0000-0000-0000-000000000001');
do $$
begin
  perform pg_temp.ok((select count(*) from stock_balances where branch_id <> (select id from branches where code = 'KSI')) = 0, 'Kumasi warehouse sees only Kumasi stock');
  perform pg_temp.ok((select count(*) from stock_balances) > 0, 'Kumasi warehouse sees its own stock');
  perform pg_temp.ok((select count(*) from stock_documents where doc_type = 'branch_transfer') = 1, 'incoming transfer to Kumasi is visible to the receiving branch');
  perform pg_temp.ok((select count(*) from sales_invoices) = 0, 'warehouse role reads no invoices (no sales.view)');
  perform pg_temp.ok((select count(*) from customers) = 0, 'warehouse role reads no customers');
  perform pg_temp.ok((select count(*) from products) = 30, 'products are company-wide masters');
end $$;

select pg_temp.as_user('33333333-0000-0000-0000-000000000002');
do $$
declare v_err text;
begin
  perform pg_temp.ok((select count(*) from journal_lines jl join journals j on j.id = jl.journal_id) = (select count(*) from journal_lines jl join journals j on j.id = jl.journal_id where j.branch_id = (select id from branches where code = 'TML')),
                     'Tamale accountant reads only Tamale journals');
  perform pg_temp.ok((select count(*) from receipts) = 0, 'Tamale accountant sees no Accra/Kumasi receipts (Tamale has none)');
  perform pg_temp.ok((select count(*) from v_invoice_balances where branch_id <> (select id from branches where code = 'TML')) = 0, 'views apply RLS (security_invoker)');
  begin
    insert into journals(org_id, branch_id, doc_date, memo) values ((select id from organizations limit 1), (select id from branches where code = 'ACC'), current_date, 'x');
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err is not null, 'cannot create a journal in another branch');
  v_err := null;
  begin perform set_selected_branch(null); exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err like 'Only all-branch users%', 'branch-bound user cannot pick the consolidated view');
end $$;

select pg_temp.as_user('33333333-0000-0000-0000-000000000003');
do $$
begin
  perform pg_temp.ok((select count(distinct branch_id) from sales_invoices) = 2, 'director sees invoices of all branches');
  perform pg_temp.ok((select count(*) from settings) > 0, 'director can read settings');
end $$;

select pg_temp.as_user('44444444-0000-0000-0000-000000000001');
do $$
begin
  perform pg_temp.ok((select count(*) from sales_invoices) = (select count(*) from sales_invoices where customer_id = (select id from customers where code = 'CUS-0007')),
                     'business portal contact sees only Kofi Builders invoices');
  perform pg_temp.ok((select count(*) from customer_contacts) = 2, 'portal sees only its own contacts');
  perform pg_temp.ok((select count(*) from receipts) = 1, 'portal sees its own receipts');
  perform pg_temp.ok((select count(*) from journal_lines) = 0 and (select count(*) from vendors) = 0 and (select count(*) from employees) = 0, 'portal sees no internal data');
end $$;

select pg_temp.as_user('44444444-0000-0000-0000-000000000002');
do $$
begin
  perform pg_temp.ok((select count(*) from job_orders) > 0 and (select count(*) from job_orders where driver_id <> (select auth_driver_id())) = 0, 'driver sees only own jobs');
  perform pg_temp.ok((select count(*) from driver_earnings where driver_id <> (select auth_driver_id())) = 0, 'driver sees only own earnings');
  perform pg_temp.ok((select count(*) from vehicles) = 1, 'driver sees only the vehicle he drives');
  perform pg_temp.ok((select count(*) from customers) = 0, 'driver sees no customers');
end $$;

select pg_temp.as_user('44444444-0000-0000-0000-000000000003');
do $$
begin
  perform pg_temp.ok((select count(*) from employees) = 1 and (select staff_id from employees) = 'EMP-004', 'employee sees only own HR record');
  perform pg_temp.ok((select count(*) from attendance_logs where employee_id <> (select auth_employee_id())) = 0, 'employee sees only own attendance');
end $$;

select pg_temp.as_user(null);
set local role anon;
do $$
declare v_err text;
begin
  begin perform count(*) from customers; exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err like 'permission denied%', 'anonymous users cannot read tables');
  perform pg_temp.ok((select count(*) from shop_catalog(null, null, null, 10, 0)) = 10, 'anonymous users can browse the public shop');
  v_err := null;
  begin perform dashboard_summary(null); exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_err like 'permission denied%', 'anonymous users cannot call staff RPCs');
end $$;

reset role;
-- the posting flag cannot be switched on by app users, and a hand-set flag does nothing outside a posting function
do $$
declare v_err text; v_line uuid := (select l.id from stock_document_lines l join stock_documents d on d.id = l.doc_id where d.status = 'posted' limit 1);
begin
  perform pg_temp.ok(not has_function_privilege('authenticated', 'begin_posting()', 'execute'), 'app users cannot call begin_posting');
  perform set_config('inventorypro.posting', statement_timestamp()::text || '|post_stock_document', true);
  begin update stock_document_lines set qty = qty + 1 where id = v_line; exception when others then v_err := sqlerrm; end;
  perform pg_temp.ok(v_line is null or v_err like '%cannot be changed%', 'a forged posting flag does not unlock posted lines');
end $$;
do $$
declare v text;
begin
  select string_agg(c.relname, ', ') into v from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  perform pg_temp.ok(v is null, 'RLS is enabled on every public table');
end $$;
rollback;
\echo 'RLS tests passed (transaction rolled back).'
