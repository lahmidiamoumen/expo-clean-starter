begin;
select plan(3);

select is(
  (select relrowsecurity from pg_class where oid = 'public.app_compatibility'::regclass),
  true,
  'app compatibility metadata has RLS enabled'
);
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000091');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000091', true);
select is(public.get_minimum_app_version(), '1.1.0', 'authenticated clients can read the minimum version');
reset role;
set local role anon;
select throws_ok(
  $$select public.get_minimum_app_version()$$,
  '42501',
  'permission denied for function get_minimum_app_version',
  'anonymous clients cannot read compatibility metadata'
);
reset role;
select * from finish();
rollback;
