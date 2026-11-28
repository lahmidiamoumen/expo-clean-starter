begin; -- protected database invariant
select plan(5);
insert into auth.users(id) values('10000000-0000-4000-8000-000000000091');
insert into public.tenants(id,name) values('20000000-0000-4000-8000-000000000091','Paged example');
insert into public.memberships values('10000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000091','owner');
insert into public.stock_items(tenant_id,item_id,name)
select '20000000-0000-4000-8000-000000000091',('30000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'Item '||i
from generate_series(1,205) i;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000091',true);
select is(jsonb_array_length(public.stock_snapshot_page('20000000-0000-4000-8000-000000000091')->'items'),200,'snapshot pages are bounded');
select is(jsonb_array_length(public.stock_snapshot_page('20000000-0000-4000-8000-000000000091',
 '30000000-0000-4000-8000-000000000200',205)->'items'),5,'tail catalog entries are available');
select is((public.stock_snapshot_page('20000000-0000-4000-8000-000000000091',
 '30000000-0000-4000-8000-000000000200',205)->>'nextItemId'),null::text,'last page terminates');
reset role;
update public.stock_items set active=false where tenant_id='20000000-0000-4000-8000-000000000091' and item_id='30000000-0000-4000-8000-000000000001';
set local role authenticated;
select throws_ok($$select public.stock_snapshot_page('20000000-0000-4000-8000-000000000091',
 '30000000-0000-4000-8000-000000000200',205)$$,'40001',null,'changes between pages force a fresh snapshot');
reset role;
delete from public.memberships where tenant_id='20000000-0000-4000-8000-000000000091';
set local role authenticated;
select throws_ok($$select public.stock_snapshot_page('20000000-0000-4000-8000-000000000091')$$,'42501','revoked','revoked member cannot snapshot');
select * from finish();
rollback;
