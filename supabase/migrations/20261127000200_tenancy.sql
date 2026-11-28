create type public.member_role as enum ('owner', 'pharmacist', 'staff');
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120)
);
create table public.memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  role public.member_role not null,
  primary key (user_id, tenant_id)
);
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;
create function private.is_member(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.memberships where user_id = (select auth.uid()) and tenant_id = target) $$;
create function private.can_write(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.memberships where user_id = (select auth.uid()) and tenant_id = target
  and role in ('owner', 'pharmacist')) $$;
revoke all on function private.is_member(uuid), private.can_write(uuid) from public;
grant execute on function private.is_member(uuid), private.can_write(uuid) to authenticated;
alter table public.tenants enable row level security;
alter table public.memberships enable row level security;
revoke all on public.tenants, public.memberships from public, anon, authenticated;
grant select on public.tenants, public.memberships to authenticated;
create policy tenant_member on public.tenants for select to authenticated using (private.is_member(id));
create policy own_membership on public.memberships for select to authenticated using (user_id = (select auth.uid()));

-- Preserve existing personal lists by assigning one workspace to each legacy owner.
insert into public.tenants(id, name) select distinct owner_id, 'Personal workspace' from public.saved_items;
insert into public.memberships(user_id, tenant_id, role)
select distinct owner_id, owner_id, 'owner'::public.member_role from public.saved_items;
alter table public.saved_items add column tenant_id uuid references public.tenants(id) on delete cascade;
update public.saved_items set tenant_id = owner_id;
alter table public.saved_items alter column tenant_id set not null;
alter table public.saved_items drop constraint saved_items_owner_id_title_key;
drop index public.saved_items_recent;
create unique index saved_items_tenant_title on public.saved_items(tenant_id, title);
create index saved_items_tenant_recent on public.saved_items(tenant_id, id desc);
drop policy read_own on public.saved_items;
drop policy add_own on public.saved_items;
create policy read_member on public.saved_items for select to authenticated using (private.is_member(tenant_id));
create policy add_writer on public.saved_items for insert to authenticated
with check (owner_id = (select auth.uid()) and private.can_write(tenant_id));
