begin;
select plan(7);
insert into auth.users(id) values('10000000-0000-4000-8000-000000000093'),('10000000-0000-4000-8000-000000000094');
insert into public.tenants(id,name) values('20000000-0000-4000-8000-000000000093','Evidence bounds');
insert into public.memberships values
 ('10000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000093','owner'),
 ('10000000-0000-4000-8000-000000000094','20000000-0000-4000-8000-000000000093','pharmacist');
insert into public.stock_items(tenant_id,item_id,name) values
 ('20000000-0000-4000-8000-000000000093','30000000-0000-4000-8000-000000000093','Item');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000094',true);
select lives_ok($$select public.submit_rejected_evidence('20000000-0000-4000-8000-000000000093',
 '40000000-0000-4000-8000-000000000094','30000000-0000-4000-8000-000000000093',-1,100,'revoked')$$,'initial evidence is accepted');
reset role;
delete from public.memberships where user_id='10000000-0000-4000-8000-000000000094';
select ok((select revoked_at is not null from public.membership_history where user_id='10000000-0000-4000-8000-000000000094'),'revocation time is persisted');
update public.membership_history set revoked_at=clock_timestamp()-interval '25 hours' where user_id='10000000-0000-4000-8000-000000000094';
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000094',true);
select throws_ok($$select public.submit_rejected_evidence('20000000-0000-4000-8000-000000000093',gen_random_uuid(),
 '30000000-0000-4000-8000-000000000093',1,100,'revoked')$$,'22023','evidence window expired','new submissions stop after the server-measured offline window');
select lives_ok($$select public.submit_rejected_evidence('20000000-0000-4000-8000-000000000093',
 '40000000-0000-4000-8000-000000000094','30000000-0000-4000-8000-000000000093',-1,100,'revoked')$$,'an existing receipt remains recoverable after the deadline');
reset role;
insert into public.stock_rejected_evidence(tenant_id,operation_id,actor_id,item_id,delta,recorded_at,reason,payload_hash)
select '20000000-0000-4000-8000-000000000093',gen_random_uuid(),'10000000-0000-4000-8000-000000000093',
 '30000000-0000-4000-8000-000000000093',1,100,'invalid-operation','seed-'||n from generate_series(1,1000) n;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000093',true);
select throws_ok($$select public.submit_rejected_evidence('20000000-0000-4000-8000-000000000093',gen_random_uuid(),
 '30000000-0000-4000-8000-000000000093',1,100,'invalid-operation')$$,'22023','evidence actor quota exceeded','per-actor evidence storage is bounded');
select throws_ok($$select public.submit_rejected_evidence('20000000-0000-4000-8000-000000000093',gen_random_uuid(),
 '30000000-0000-4000-8000-000000000093',1,9007199254740991,'invalid-operation')$$,'22023','invalid evidence time','arbitrary future timestamps are refused');
select is((select jsonb_array_length(public.list_stock_evidence('20000000-0000-4000-8000-000000000093')->'evidence')),200,'owner discovery is bounded to a page');
reset role;
select * from finish();
rollback;
