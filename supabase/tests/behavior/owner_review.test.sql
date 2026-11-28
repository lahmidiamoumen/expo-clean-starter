begin;
select plan(9);
insert into auth.users(id) values('10000000-0000-4000-8000-000000000091'),('10000000-0000-4000-8000-000000000092');
insert into public.tenants(id,name) values('20000000-0000-4000-8000-000000000091','Review');
insert into public.memberships values
 ('10000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000091','owner'),
 ('10000000-0000-4000-8000-000000000092','20000000-0000-4000-8000-000000000091','pharmacist');
insert into public.stock_items(tenant_id,item_id,name) values
 ('20000000-0000-4000-8000-000000000091','30000000-0000-4000-8000-000000000091','Item');
create temp table review_ref(evidence_id uuid);
grant select,insert on review_ref to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000092',true);
insert into review_ref select (public.submit_rejected_evidence('20000000-0000-4000-8000-000000000091',
 '40000000-0000-4000-8000-000000000091','30000000-0000-4000-8000-000000000091',-1,100,'invalid-operation')->>'evidenceId')::uuid;
select throws_ok($$select public.list_stock_evidence('20000000-0000-4000-8000-000000000091')$$,
 '42501','owner review denied','non-owners cannot discover another actor evidence');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000091',true);
select is(jsonb_array_length(public.list_stock_evidence('20000000-0000-4000-8000-000000000091')->'evidence'),1,'owner discovers pending evidence');
select is((public.get_stock_evidence((select evidence_id from review_ref))->>'delta')::integer,-1,'owner inspects the original payload');
select lives_ok($$select public.decide_stock_evidence((select evidence_id from review_ref),'approved')$$,'owner approves by server evidence id');
select lives_ok($$select public.decide_stock_evidence((select evidence_id from review_ref),'approved')$$,'approval retry is idempotent');
select throws_ok($$select public.decide_stock_evidence((select evidence_id from review_ref),'rejected')$$,
 '22023','evidence already decided','final outcome remains immutable');
select is(jsonb_array_length(public.list_stock_evidence('20000000-0000-4000-8000-000000000091')->'evidence'),0,'resolved evidence leaves the pending list');
select is((select quantity from public.stock_totals where tenant_id='20000000-0000-4000-8000-000000000091'),-1::bigint,'approval records the original physical movement once');
select is(public.stock_operation_states('20000000-0000-4000-8000-000000000091',
 array['40000000-0000-4000-8000-000000000091'::uuid],3)->'operations'->0->>'state','confirmed','snapshot recovery reconciles approved evidence after feed retention');
reset role;
select * from finish();
rollback;
