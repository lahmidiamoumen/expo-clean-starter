begin; -- protected database invariant
select plan(3);
insert into auth.users(id) values('10000000-0000-4000-8000-000000000061');
insert into public.tenants(id,name) values('20000000-0000-4000-8000-000000000061','Retention');
insert into public.memberships values('10000000-0000-4000-8000-000000000061','20000000-0000-4000-8000-000000000061','owner');
insert into public.stock_items(tenant_id,item_id,name) values
 ('20000000-0000-4000-8000-000000000061','30000000-0000-4000-8000-000000000061','Old change');
update public.stock_changes set received_at=clock_timestamp()-interval '91 days'
 where tenant_id='20000000-0000-4000-8000-000000000061';
select is(private.prune_stock_changes('20000000-0000-4000-8000-000000000061',1),1::bigint,
 'administrative retention advances the tenant cursor floor');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000061',true);
select throws_ok($$select public.pull_stock('20000000-0000-4000-8000-000000000061',0)$$,
 '22023','cursor-expired','pruned cursors require a paged snapshot');
select lives_ok($$select public.pull_stock('20000000-0000-4000-8000-000000000061',1)$$,
 'a cursor at the retained floor can continue');
select * from finish();
rollback;
