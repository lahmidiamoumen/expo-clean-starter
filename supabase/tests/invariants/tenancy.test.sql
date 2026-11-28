begin; -- protected database invariant
select plan(13);
select is_empty(
  $$select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity$$,
  'every public application table has RLS');
select is_empty(
  $$select tablename||'.'||policyname from pg_policies where schemaname='public' and tablename<>'memberships'
    and (coalesce(qual,'')||coalesce(with_check,'')) !~ 'private\.(is_member|can_write|is_owner)'$$,
  'every public policy is anchored to tenant membership');
insert into auth.users(id) values
 ('10000000-0000-4000-8000-000000000001'), ('10000000-0000-4000-8000-000000000002'),
 ('10000000-0000-4000-8000-000000000003'), ('10000000-0000-4000-8000-000000000004');
insert into public.tenants(id,name) values
 ('20000000-0000-4000-8000-000000000001','Tenant A'),('20000000-0000-4000-8000-000000000002','Tenant B');
insert into public.memberships(user_id,tenant_id,role) values
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','owner'),
 ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','staff'),
 ('10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002','owner'),
 ('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002','staff');
insert into public.stock_items(tenant_id,item_id,name) values
 ('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','A'),
 ('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','B');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select is((select count(*)::integer from public.tenants),1,'owner A sees one tenant');
select results_eq($$select name from public.stock_items$$,$$values ('A'::text)$$,'owner A reads A only');
select throws_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000002',gen_random_uuid(),
 '30000000-0000-4000-8000-000000000002',1,1)$$,
 '42501','revoked','owner A cannot write B');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select results_eq($$select name from public.stock_items$$,$$values ('B'::text)$$,'owner B reads B only');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select results_eq($$select name from public.stock_items$$,$$values ('A'::text)$$,'staff A reads A only');
select throws_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000001',gen_random_uuid(),
 '30000000-0000-4000-8000-000000000001',1,1)$$,
 '42501','revoked','staff A cannot write');
select throws_ok($$update public.memberships set role='owner'$$,'42501',null,'staff cannot promote themselves');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
select results_eq($$select name from public.stock_items$$,$$values ('B'::text)$$,'staff B reads B only');
select is((select count(*)::integer from public.memberships),1,'staff sees only their membership');
reset role;
delete from public.memberships where user_id='10000000-0000-4000-8000-000000000004';
set local role authenticated;
select is_empty($$select * from public.stock_items$$,'revoked membership reads no items');
set local role anon;
select throws_ok($$select * from public.stock_items$$,'42501',null,'anonymous access denied');
reset role;
select * from finish();
rollback;
