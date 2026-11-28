begin; -- protected database invariant
select plan(12);
insert into auth.users(id) values
 ('10000000-0000-4000-8000-000000000071'),('10000000-0000-4000-8000-000000000072'),
 ('10000000-0000-4000-8000-000000000073');
insert into public.tenants(id,name) values('20000000-0000-4000-8000-000000000071','Evidence');
insert into public.memberships values
 ('10000000-0000-4000-8000-000000000071','20000000-0000-4000-8000-000000000071','owner'),
 ('10000000-0000-4000-8000-000000000072','20000000-0000-4000-8000-000000000071','pharmacist');
insert into public.stock_items(tenant_id,item_id,name) values
 ('20000000-0000-4000-8000-000000000071','30000000-0000-4000-8000-000000000071','Evidence item');
delete from public.memberships where user_id='10000000-0000-4000-8000-000000000072';

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000072',true);
select lives_ok($$select public.submit_rejected_evidence('20000000-0000-4000-8000-000000000071',
 '40000000-0000-4000-8000-000000000071','30000000-0000-4000-8000-000000000071',-1,100,'revoked')$$,
 'former member submits their own rejected evidence');
select lives_ok($$select public.submit_rejected_evidence('20000000-0000-4000-8000-000000000071',
 '40000000-0000-4000-8000-000000000071','30000000-0000-4000-8000-000000000071',-1,100,'revoked')$$,
 'evidence submission is idempotent');
select throws_ok($$select public.submit_rejected_evidence('20000000-0000-4000-8000-000000000071',
 '40000000-0000-4000-8000-000000000071','30000000-0000-4000-8000-000000000071',2,100,'revoked')$$,
 '22023','id-reused','evidence key cannot be reused with another payload');
reset role;
create temp table evidence_ref as select evidence_id from public.stock_rejected_evidence limit 1;
grant select on evidence_ref to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000072',true);
select throws_ok($$select public.decide_stock_evidence((select evidence_id from evidence_ref),'rejected')$$,
 '42501','owner review denied','former member cannot decide evidence');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000073',true);
select throws_ok($$select public.submit_rejected_evidence('20000000-0000-4000-8000-000000000071',
 gen_random_uuid(),'30000000-0000-4000-8000-000000000071',1,100,'revoked')$$,
 '42501','revoked','an unrelated actor cannot submit evidence');

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000071',true);
select lives_ok($$select public.get_stock_evidence((select evidence_id from evidence_ref))$$,
 'owner reads immutable evidence by server id');
select lives_ok($$select public.decide_stock_evidence((select evidence_id from evidence_ref),'rejected')$$,
 'owner rejects evidence by server evidence id');
select lives_ok($$select public.decide_stock_evidence((select evidence_id from evidence_ref),'rejected')$$,
 'same decision is idempotent');
select throws_ok($$select public.decide_stock_evidence((select evidence_id from evidence_ref),'approved')$$,
 '22023','evidence already decided','a final decision cannot be overwritten');
reset role;
select is((select count(*)::integer from public.stock_evidence_decisions),1,'decision audit is append-only');
select is((select reviewer_id from public.stock_evidence_decisions),
 '10000000-0000-4000-8000-000000000071'::uuid,'original reviewer identity is retained');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000071',true);
select throws_ok($$select public.review_stock_movement('20000000-0000-4000-8000-000000000071',gen_random_uuid(),
 '30000000-0000-4000-8000-000000000071',1,100,'10000000-0000-4000-8000-000000000072')$$,
 '42501','permission denied for function review_stock_movement','payload-based review is no longer callable');
select * from finish();
rollback;
