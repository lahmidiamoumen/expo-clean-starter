begin;
select plan(10);
insert into auth.users(id) values('10000000-0000-4000-8000-000000000081');
insert into public.tenants(id,name) values('20000000-0000-4000-8000-000000000081','Movement validation');
insert into public.memberships values
 ('10000000-0000-4000-8000-000000000081','20000000-0000-4000-8000-000000000081','owner');
insert into public.stock_items(tenant_id,item_id,name) values
 ('20000000-0000-4000-8000-000000000081','30000000-0000-4000-8000-000000000081','Item');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000081',true);
select throws_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000081',
 '40000000-0000-4000-8000-000000000081','30000000-0000-4000-8000-000000000081',1,null)$$,
 '22023','invalid movement','null timestamps cannot poison the shared change feed');
select throws_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000081',
 '40000000-0000-4000-8000-000000000081','30000000-0000-4000-8000-000000000081',1,null,
 '10000000-0000-4000-8000-000000000081')$$,
 '22023','invalid movement','the installed-client RPC rejects null timestamps too');
select throws_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000081',
 '40000000-0000-4000-8000-000000000081','30000000-0000-4000-8000-000000000081',null,0)$$,
 '22023','invalid movement','null deltas are permanent validation failures');
select throws_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000081',
 null,'30000000-0000-4000-8000-000000000081',1,0)$$,
 '22023','invalid movement','operation identity is required');
select throws_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000081',
 '40000000-0000-4000-8000-000000000081',null,1,0)$$,
 '22023','invalid movement','catalog identity is required');
select is((public.pull_stock('20000000-0000-4000-8000-000000000081',1)->>'cursor')::bigint,1::bigint,
 'invalid movements do not advance the change cursor');
select is((select count(*) from public.stock_operations where tenant_id='20000000-0000-4000-8000-000000000081'),0::bigint,
 'invalid movements leave no operation receipt');
select lives_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000081',
 '40000000-0000-4000-8000-000000000081','30000000-0000-4000-8000-000000000081',-1,0)$$,
 'timestamp zero and negative physical movements remain valid');
select lives_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000081',
 '40000000-0000-4000-8000-000000000081','30000000-0000-4000-8000-000000000081',-1,0)$$,
 'valid movement retries remain idempotent');
select is((select quantity from public.stock_totals where tenant_id='20000000-0000-4000-8000-000000000081'),-1::bigint,
 'a retry records the physical movement once');
reset role;
select * from finish();
rollback;
