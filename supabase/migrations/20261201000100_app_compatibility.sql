create table public.app_compatibility (
  singleton boolean primary key default true check (singleton),
  minimum_version text not null check (minimum_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  updated_at timestamptz not null default now()
);
alter table public.app_compatibility enable row level security;
revoke all on table public.app_compatibility from public, anon, authenticated;
grant all on table public.app_compatibility to service_role;
insert into public.app_compatibility(singleton, minimum_version) values (true, '1.1.0');

create function public.get_minimum_app_version() returns text
language sql stable security definer set search_path = ''
as $$
  select config.minimum_version
  from public.app_compatibility as config
  where config.singleton and auth.uid() is not null
$$;
revoke all on function public.get_minimum_app_version() from public, anon;
grant execute on function public.get_minimum_app_version() to authenticated;
