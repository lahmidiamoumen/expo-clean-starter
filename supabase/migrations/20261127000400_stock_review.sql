create table public.membership_history (
 user_id uuid not null, tenant_id uuid not null references public.tenants(id) on delete cascade,
 primary key(user_id,tenant_id)
);
insert into public.membership_history select user_id,tenant_id from public.memberships;
alter table public.membership_history enable row level security;
revoke all on public.membership_history from public,anon,authenticated;
create function private.remember_member() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.membership_history values(new.user_id,new.tenant_id) on conflict do nothing;
 return new;
end $$;
revoke all on function private.remember_member() from public,anon,authenticated;
create trigger remember_member after insert on public.memberships for each row execute function private.remember_member();
alter table public.stock_operations add column reviewed_by uuid;
create function public.review_stock_movement(p_tenant uuid,p_operation uuid,p_item uuid,p_delta integer,p_recorded_at bigint,p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare movement jsonb; reviewer uuid:=(select auth.uid());
begin
 if not exists(select 1 from public.memberships where tenant_id=p_tenant and user_id=reviewer and role='owner')
 or not exists(select 1 from public.membership_history where tenant_id=p_tenant and user_id=p_actor) then
  raise exception 'owner review denied' using errcode='42501';
 end if;
 movement:=private.apply_stock_movement(p_tenant,p_operation,p_item,p_delta,p_recorded_at,p_actor);
 update public.stock_operations set reviewed_by=reviewer where tenant_id=p_tenant and operation_id=p_operation;
 return movement;
end $$;
revoke all on function public.review_stock_movement(uuid,uuid,uuid,integer,bigint,uuid) from public,anon;
grant execute on function public.review_stock_movement(uuid,uuid,uuid,integer,bigint,uuid) to authenticated;
create function private.prevent_catalog_delete() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.tenants where id=old.tenant_id) then
  raise exception 'Archive catalog items with active=false to publish a tombstone' using errcode='22023';
 end if;
 return old;
end $$;
create trigger prevent_catalog_delete before delete on public.stock_items for each row execute function private.prevent_catalog_delete();
