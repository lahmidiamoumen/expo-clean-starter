begin; -- protected database invariant
select plan(8);
insert into auth.users(id) values('10000000-0000-4000-8000-000000000099');
insert into public.tenants(id,name) values('20000000-0000-4000-8000-000000000099','Stock');
insert into public.memberships values('10000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000099','owner');
insert into public.stock_items(tenant_id,item_id,name) values
 ('20000000-0000-4000-8000-000000000099','30000000-0000-4000-8000-000000000099','Item');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000099',true);
select lives_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000099',
 '40000000-0000-4000-8000-000000000099','30000000-0000-4000-8000-000000000099', -2,100)$$,'negative movement accepted');
select is((select quantity from public.stock_totals),-2::bigint,'negative on-hand retained');
select ok((select discrepancy from public.stock_totals),'server raises a discrepancy');
select lives_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000099',
 '40000000-0000-4000-8000-000000000099','30000000-0000-4000-8000-000000000099', -2,100)$$,'duplicate acknowledged');
select is((select quantity from public.stock_totals),-2::bigint,'duplicate cannot decrement twice');
select throws_ok($$select public.record_stock_movement('20000000-0000-4000-8000-000000000099',
 '40000000-0000-4000-8000-000000000099','30000000-0000-4000-8000-000000000099', -1,100)$$,'22023',null,'payload key reuse refused');
select is(jsonb_array_length(public.pull_stock('20000000-0000-4000-8000-000000000099',1)->'changes'),1,'pull returns the movement once');
select throws_ok($$insert into public.stock_items(tenant_id,item_id,name) values
 ('20000000-0000-4000-8000-000000000099',gen_random_uuid(),'Forbidden')$$,'42501',null,'catalog is server-owned');
reset role;
select * from finish();
rollback;
