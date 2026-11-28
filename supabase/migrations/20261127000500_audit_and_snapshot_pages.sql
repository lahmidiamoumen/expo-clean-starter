-- Forward-only expansion; existing installed clients keep their RPCs.
alter table public.stock_operations add column received_at timestamptz not null default clock_timestamp();
alter table public.stock_changes add column received_at timestamptz not null default clock_timestamp();

create function public.stock_snapshot_page(p_tenant uuid,p_after uuid default null,p_cursor bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not private.is_member(p_tenant) then raise exception 'revoked' using errcode='42501'; end if;
 -- Each statement has one MVCC snapshot. Subsequent pages must see the same change counter.
 with page as materialized (
  select i.item_id,i.name,i.active,coalesce(t.quantity,0) quantity
  from public.stock_items i left join public.stock_totals t using(tenant_id,item_id)
  where i.tenant_id=p_tenant and (p_after is null or i.item_id>p_after)
  order by i.item_id limit 200
 )
 select jsonb_build_object(
  'cursor',coalesce((select sequence from public.stock_counters where tenant_id=p_tenant),0),
  'items',coalesce(jsonb_agg(jsonb_build_object('itemId',item_id,'name',name,'active',active) order by item_id),'[]'::jsonb),
  'balances',coalesce(jsonb_agg(jsonb_build_object('itemId',item_id,'quantity',quantity) order by item_id),'[]'::jsonb),
  'nextItemId',case when count(*)=200 then (array_agg(item_id order by item_id desc))[1] else null end
 ) into result from page;
 if p_cursor is not null and (result->>'cursor')::bigint<>p_cursor then
  raise exception 'snapshot changed; retry from first page' using errcode='40001';
 end if;
 return result;
end $$;
revoke all on function public.stock_snapshot_page(uuid,uuid,bigint) from public,anon;
grant execute on function public.stock_snapshot_page(uuid,uuid,bigint) to authenticated;
