begin; -- protected database invariant
select plan(10);
insert into auth.users(id) values('10000000-0000-4000-8000-000000000081'),('10000000-0000-4000-8000-000000000082');
insert into public.tenants(id,name) values('20000000-0000-4000-8000-000000000081','A'),('20000000-0000-4000-8000-000000000082','B');
insert into public.memberships values
 ('10000000-0000-4000-8000-000000000081','20000000-0000-4000-8000-000000000081','owner'),
 ('10000000-0000-4000-8000-000000000082','20000000-0000-4000-8000-000000000082','staff');
insert into public.stock_items(tenant_id,item_id,name) values
 ('20000000-0000-4000-8000-000000000081','30000000-0000-4000-8000-000000000081','A'),
 ('20000000-0000-4000-8000-000000000082','30000000-0000-4000-8000-000000000082','B');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000082',true);
select is((select count(*)::integer from public.stock_items),1,'staff sees own catalog only');
select lives_ok($$select public.pull_stock('20000000-0000-4000-8000-000000000082',0)$$,'staff can pull own tenant');
select lives_ok($$select public.stock_snapshot_page('20000000-0000-4000-8000-000000000082')$$,'staff can snapshot own tenant');
select throws_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000082',gen_random_uuid(),
 '30000000-0000-4000-8000-000000000082',1,1)$$,'42501','revoked','staff cannot write movements');
select throws_ok($$select public.pull_stock('20000000-0000-4000-8000-000000000081',0)$$,'42501','revoked','cross tenant pull denied');
select throws_ok($$select public.stock_snapshot_page('20000000-0000-4000-8000-000000000081')$$,'42501','revoked','cross tenant paged snapshot denied');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000081',true);
select throws_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000081',gen_random_uuid(),
 '30000000-0000-4000-8000-000000000081',1,1,'10000000-0000-4000-8000-000000000082')$$,'42883',null,'the actor-argument RPC is not exposed');
reset role;
select ok((select bool_and(received_at is not null) from public.stock_changes),'server assigns receipt time');
set local role anon;
select throws_ok($$select public.pull_stock('20000000-0000-4000-8000-000000000081',0)$$,'42501','permission denied for function pull_stock','anonymous pull denied');
select throws_ok($$select public.stock_snapshot_page('20000000-0000-4000-8000-000000000081')$$,'42501','permission denied for function stock_snapshot_page','anonymous page denied');
select * from finish();
rollback;
