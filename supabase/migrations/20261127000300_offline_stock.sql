create table public.stock_counters (
 tenant_id uuid primary key references public.tenants(id) on delete cascade, sequence bigint not null default 0
);
create table public.stock_items (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 item_id uuid not null, name text not null check(length(btrim(name)) between 1 and 120),
 active boolean not null default true, primary key(tenant_id,item_id)
);
create table public.stock_totals (
 tenant_id uuid not null, item_id uuid not null, quantity bigint not null default 0,
 discrepancy boolean generated always as (quantity<0) stored,
 primary key(tenant_id,item_id), foreign key(tenant_id,item_id) references public.stock_items(tenant_id,item_id) on delete cascade
);
create table public.stock_operations (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 operation_id uuid not null, payload_hash text not null, movement jsonb not null,
 primary key(tenant_id,operation_id)
);
create table public.stock_changes (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 sequence bigint not null, change jsonb not null, primary key(tenant_id,sequence)
);
alter table public.stock_counters enable row level security;
alter table public.stock_items enable row level security;
alter table public.stock_totals enable row level security;
alter table public.stock_operations enable row level security;
alter table public.stock_changes enable row level security;
revoke all on public.stock_counters,public.stock_items,public.stock_totals,public.stock_operations,public.stock_changes
 from public,anon,authenticated;
grant select on public.stock_items,public.stock_totals,public.stock_operations,public.stock_changes to authenticated;
create policy stock_items_member on public.stock_items for select to authenticated using(private.is_member(tenant_id));
create policy stock_totals_member on public.stock_totals for select to authenticated using(private.is_member(tenant_id));
create policy stock_operations_member on public.stock_operations for select to authenticated using(private.is_member(tenant_id));
create policy stock_changes_member on public.stock_changes for select to authenticated using(private.is_member(tenant_id));

create function private.next_stock_sequence(p_tenant uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare n bigint;
begin
 insert into public.stock_counters(tenant_id) values(p_tenant) on conflict do nothing;
 update public.stock_counters set sequence=sequence+1 where tenant_id=p_tenant returning sequence into n;
 return n;
end $$;
revoke all on function private.next_stock_sequence(uuid) from public,anon,authenticated;

create function private.catalog_changed() returns trigger
language plpgsql security definer set search_path='' as $$
declare n bigint;
begin
 n:=private.next_stock_sequence(new.tenant_id);
 insert into public.stock_changes values(new.tenant_id,n,jsonb_build_object(
  'kind','catalog','seq',n,'item',jsonb_build_object('itemId',new.item_id,'name',new.name,'active',new.active)));
 return new;
end $$;
revoke all on function private.catalog_changed() from public,anon,authenticated;
create trigger catalog_changed after insert or update on public.stock_items for each row execute function private.catalog_changed();

create function private.apply_stock_movement(p_tenant uuid,p_operation uuid,p_item uuid,p_delta integer,p_recorded_at bigint,p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=p_actor; hash text; existing public.stock_operations%rowtype; n bigint; movement jsonb; balance bigint;
begin
 if p_delta=0 or abs(p_delta::bigint)>1000000 or p_recorded_at<0 or p_recorded_at>9007199254740991 then raise exception 'invalid movement' using errcode='22023'; end if;
 -- Updating this counter row serializes change sequence assignment until COMMIT.
 n:=private.next_stock_sequence(p_tenant);
 hash:=encode(sha256(convert_to(jsonb_build_object('actor',actor,'item',p_item,'delta',p_delta,'at',p_recorded_at)::text,'UTF8')),'hex');
 select * into existing from public.stock_operations where tenant_id=p_tenant and operation_id=p_operation;
 if found then
  if existing.payload_hash<>hash then raise exception 'id-reused' using errcode='22023'; end if;
  -- Do not publish a new change for an idempotent retry.
  update public.stock_counters set sequence=sequence-1 where tenant_id=p_tenant;
  return existing.movement;
 end if;
 if not exists(select 1 from public.stock_items where tenant_id=p_tenant and item_id=p_item) then
  raise exception 'unknown item' using errcode='22023';
 end if;
 insert into public.stock_totals(tenant_id,item_id,quantity) values(p_tenant,p_item,p_delta)
 on conflict(tenant_id,item_id) do update set quantity=public.stock_totals.quantity+excluded.quantity
 returning quantity into balance;
 movement:=jsonb_build_object('tenantId',p_tenant,'operationId',p_operation,'actorId',actor,
  'itemId',p_item,'delta',p_delta,'recordedAt',p_recorded_at,'seq',n,'discrepancy',balance<0);
 insert into public.stock_operations(tenant_id,operation_id,payload_hash,movement) values(p_tenant,p_operation,hash,movement);
 insert into public.stock_changes values(p_tenant,n,jsonb_build_object('kind','movement','seq',n,'movement',movement));
 return movement;
end $$;

revoke all on function private.apply_stock_movement(uuid,uuid,uuid,integer,bigint,uuid) from public,anon,authenticated;
create function public.record_stock_movement(p_tenant uuid,p_operation uuid,p_item uuid,p_delta integer,p_recorded_at bigint,p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is distinct from p_actor or not private.can_write(p_tenant) then
  raise exception 'revoked' using errcode='42501';
 end if;
 return private.apply_stock_movement(p_tenant,p_operation,p_item,p_delta,p_recorded_at,p_actor);
end $$;

create function public.pull_stock(p_tenant uuid,p_after bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not private.is_member(p_tenant) then raise exception 'revoked' using errcode='42501'; end if;
 if p_after<0 then raise exception 'invalid cursor' using errcode='22023'; end if;
 select jsonb_build_object('changes',coalesce(jsonb_agg(change order by sequence),'[]'::jsonb),
  'cursor',coalesce(max(sequence),p_after)) into result
 from (select sequence,change from public.stock_changes where tenant_id=p_tenant and sequence>p_after order by sequence limit 200) page;
 return result;
end $$;

create function public.stock_snapshot(p_tenant uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not private.is_member(p_tenant) then raise exception 'revoked' using errcode='42501'; end if;
 return jsonb_build_object(
  'cursor',coalesce((select sequence from public.stock_counters where tenant_id=p_tenant),0),
  'items',coalesce((select jsonb_agg(jsonb_build_object('itemId',item_id,'name',name,'active',active))
   from public.stock_items where tenant_id=p_tenant),'[]'::jsonb),
  'balances',coalesce((select jsonb_agg(jsonb_build_object('itemId',item_id,'quantity',quantity))
   from public.stock_totals where tenant_id=p_tenant),'[]'::jsonb));
end $$;
revoke all on function public.record_stock_movement(uuid,uuid,uuid,integer,bigint,uuid),public.pull_stock(uuid,bigint),public.stock_snapshot(uuid)
 from public,anon;
grant execute on function public.record_stock_movement(uuid,uuid,uuid,integer,bigint,uuid),public.pull_stock(uuid,bigint),public.stock_snapshot(uuid)
 to authenticated;
