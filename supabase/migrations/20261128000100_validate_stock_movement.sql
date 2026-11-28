-- Reject incomplete RPC input before publishing a movement that clients cannot decode.
-- Keep both public RPC signatures and the original idempotency/commit-order protocol.
create or replace function private.apply_stock_movement(p_tenant uuid,p_operation uuid,p_item uuid,p_delta integer,p_recorded_at bigint,p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=p_actor; hash text; existing public.stock_operations%rowtype; n bigint; movement jsonb; balance bigint;
begin
 if p_tenant is null or p_operation is null or p_item is null or p_actor is null
 or p_delta is null or p_recorded_at is null
 or p_delta=0 or abs(p_delta::bigint)>1000000 or p_recorded_at<0 or p_recorded_at>9007199254740991 then
  raise exception 'invalid movement' using errcode='22023';
 end if;
 -- Updating this counter row serializes change sequence assignment until COMMIT.
 n:=private.next_stock_sequence(p_tenant);
 hash:=encode(sha256(convert_to(jsonb_build_object('actor',actor,'item',p_item,'delta',p_delta,'at',p_recorded_at)::text,'UTF8')),'hex');
 select * into existing from public.stock_operations where tenant_id=p_tenant and operation_id=p_operation;
 if found then
  if existing.payload_hash<>hash then raise exception 'id-reused' using errcode='22023'; end if;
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
 insert into public.stock_changes(tenant_id,sequence,change)
 values(p_tenant,n,jsonb_build_object('kind','movement','seq',n,'movement',movement));
 return movement;
end $$;
revoke all on function private.apply_stock_movement(uuid,uuid,uuid,integer,bigint,uuid) from public,anon,authenticated;
