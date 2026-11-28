alter table public.membership_history add column revoked_at timestamptz;
update public.membership_history h set revoked_at=clock_timestamp()
where not exists(select 1 from public.memberships m where m.tenant_id=h.tenant_id and m.user_id=h.user_id and m.role in ('owner','pharmacist'));

create or replace function private.remember_member() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.membership_history(user_id,tenant_id,revoked_at)
 values(new.user_id,new.tenant_id,case when new.role in ('owner','pharmacist') then null else clock_timestamp() end)
 on conflict(user_id,tenant_id) do update set revoked_at=excluded.revoked_at;
 return new;
end $$;
create function private.membership_revoked() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
  update public.membership_history set revoked_at=coalesce(revoked_at,clock_timestamp()) where tenant_id=old.tenant_id and user_id=old.user_id;
  return old;
 end if;
 if old.user_id<>new.user_id or old.tenant_id<>new.tenant_id then
  update public.membership_history set revoked_at=coalesce(revoked_at,clock_timestamp()) where tenant_id=old.tenant_id and user_id=old.user_id;
 end if;
 insert into public.membership_history(user_id,tenant_id,revoked_at)
 values(new.user_id,new.tenant_id,case when new.role in ('owner','pharmacist') then null else clock_timestamp() end)
 on conflict(user_id,tenant_id) do update set revoked_at=case when new.role in ('owner','pharmacist') then null
  else coalesce(public.membership_history.revoked_at,excluded.revoked_at) end;
 return new;
end $$;
revoke all on function private.membership_revoked() from public,anon,authenticated;
create trigger membership_revoked after delete or update on public.memberships for each row execute function private.membership_revoked();

create index stock_evidence_actor_cap on public.stock_rejected_evidence(tenant_id,actor_id);
create index stock_evidence_owner_page on public.stock_rejected_evidence(tenant_id,evidence_id);
create or replace function public.submit_rejected_evidence(p_tenant uuid,p_operation uuid,p_item uuid,p_delta integer,
 p_recorded_at bigint,p_reason public.stock_evidence_reason) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); hash text; evidence public.stock_rejected_evidence%rowtype;
 history public.membership_history%rowtype; at_time timestamptz:=clock_timestamp();
begin
 select * into history from public.membership_history where tenant_id=p_tenant and user_id=actor for update;
 if actor is null or not found then raise exception 'revoked' using errcode='42501'; end if;
 if p_operation is null or p_item is null or p_reason is null or p_delta is null or p_recorded_at is null
 or p_delta=0 or abs(p_delta::bigint)>1000000 or p_recorded_at<0 or p_recorded_at>9007199254740991 then
  raise exception 'invalid evidence' using errcode='22023';
 end if;
 hash:=encode(sha256(convert_to(jsonb_build_object('actor',actor,'item',p_item,'delta',p_delta,'at',p_recorded_at)::text,'UTF8')),'hex');
 select * into evidence from public.stock_rejected_evidence where tenant_id=p_tenant and operation_id=p_operation;
 if found then
  if evidence.actor_id<>actor or evidence.payload_hash<>hash or evidence.reason<>p_reason then raise exception 'id-reused' using errcode='22023'; end if;
  return jsonb_build_object('evidenceId',evidence.evidence_id,'serverTime',floor(extract(epoch from at_time)*1000)::bigint);
 end if;
 if history.revoked_at is not null and (at_time>history.revoked_at+interval '24 hours'
  or p_recorded_at>floor(extract(epoch from history.revoked_at+interval '24 hours')*1000)::bigint) then
  raise exception 'evidence window expired' using errcode='22023';
 end if;
 if p_recorded_at>floor(extract(epoch from at_time+interval '24 hours')*1000)::bigint then
  raise exception 'invalid evidence time' using errcode='22023';
 end if;
 if (select count(*) from public.stock_rejected_evidence where tenant_id=p_tenant and actor_id=actor)>=1000 then
  raise exception 'evidence actor quota exceeded' using errcode='22023';
 end if;
 insert into public.stock_rejected_evidence(tenant_id,operation_id,actor_id,item_id,delta,recorded_at,reason,payload_hash)
 values(p_tenant,p_operation,actor,p_item,p_delta,p_recorded_at,p_reason,hash) returning * into evidence;
 return jsonb_build_object('evidenceId',evidence.evidence_id,'serverTime',floor(extract(epoch from at_time)*1000)::bigint);
end $$;

alter table public.stock_evidence_decisions add column change_sequence bigint not null default 0;
update public.stock_evidence_decisions d set change_sequence=coalesce((select max(c.sequence) from public.stock_changes c
 join public.stock_rejected_evidence e on e.evidence_id=d.evidence_id
 where c.tenant_id=d.tenant_id and c.change->>'kind'='resolution' and c.change->>'operationId'=e.operation_id::text),0);

create or replace function public.get_stock_evidence(p_evidence uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare evidence public.stock_rejected_evidence%rowtype; decision public.stock_evidence_decisions%rowtype;
begin
 select * into evidence from public.stock_rejected_evidence where evidence_id=p_evidence;
 if not found or not exists(select 1 from public.memberships where tenant_id=evidence.tenant_id and user_id=(select auth.uid()) and role='owner') then
  raise exception 'owner review denied' using errcode='42501';
 end if;
 select * into decision from public.stock_evidence_decisions where evidence_id=p_evidence;
 return jsonb_build_object('evidenceId',evidence.evidence_id,'tenantId',evidence.tenant_id,
  'operationId',evidence.operation_id,'actorId',evidence.actor_id,'itemId',evidence.item_id,
  'itemName',(select name from public.stock_items where tenant_id=evidence.tenant_id and item_id=evidence.item_id),
  'delta',evidence.delta,'recordedAt',evidence.recorded_at,'reason',evidence.reason,
  'submittedAt',evidence.submitted_at,'outcome',decision.outcome,'reviewerId',decision.reviewer_id,'decidedAt',decision.decided_at);
end $$;

create function public.list_stock_evidence(p_tenant uuid,p_after uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not exists(select 1 from public.memberships where tenant_id=p_tenant and user_id=(select auth.uid()) and role='owner') then
  raise exception 'owner review denied' using errcode='42501';
 end if;
 select jsonb_build_object('evidence',coalesce(jsonb_agg(public.get_stock_evidence(evidence_id) order by evidence_id),'[]'::jsonb),
  'nextEvidenceId',case when count(*)=200 then (array_agg(evidence_id order by evidence_id desc))[1] else null end,
  'serverTime',floor(extract(epoch from clock_timestamp())*1000)::bigint) into result
 from (select e.evidence_id from public.stock_rejected_evidence e where e.tenant_id=p_tenant
  and (p_after is null or e.evidence_id>p_after) and not exists(select 1 from public.stock_evidence_decisions d where d.evidence_id=e.evidence_id)
  order by e.evidence_id limit 200) page;
 return result;
end $$;
revoke all on function public.list_stock_evidence(uuid,uuid) from public,anon;
grant execute on function public.list_stock_evidence(uuid,uuid) to authenticated;

create or replace function public.decide_stock_evidence(p_evidence uuid,p_outcome public.stock_evidence_outcome) returns jsonb
language plpgsql security definer set search_path='' as $$
declare reviewer uuid:=(select auth.uid()); evidence public.stock_rejected_evidence%rowtype;
 existing public.stock_evidence_decisions%rowtype; movement jsonb; n bigint;
begin
 select * into evidence from public.stock_rejected_evidence where evidence_id=p_evidence for update;
 if not found or not exists(select 1 from public.memberships where tenant_id=evidence.tenant_id and user_id=reviewer and role='owner') then
  raise exception 'owner review denied' using errcode='42501';
 end if;
 if p_outcome is null then raise exception 'invalid outcome' using errcode='22023'; end if;
 select * into existing from public.stock_evidence_decisions where evidence_id=p_evidence;
 if found then
  if existing.outcome<>p_outcome then raise exception 'evidence already decided' using errcode='22023'; end if;
  return jsonb_build_object('evidenceId',p_evidence,'outcome',existing.outcome,'serverTime',floor(extract(epoch from existing.decided_at)*1000)::bigint);
 end if;
 if p_outcome='approved' then
  movement:=private.apply_stock_movement(evidence.tenant_id,evidence.operation_id,evidence.item_id,evidence.delta,evidence.recorded_at,evidence.actor_id);
 end if;
 n:=private.next_stock_sequence(evidence.tenant_id);
 insert into public.stock_evidence_decisions(evidence_id,tenant_id,outcome,reviewer_id,change_sequence)
 values(p_evidence,evidence.tenant_id,p_outcome,reviewer,n);
 insert into public.stock_changes(tenant_id,sequence,change) values(evidence.tenant_id,n,jsonb_build_object(
  'kind','resolution','seq',n,'operationId',evidence.operation_id,'outcome',p_outcome));
 return jsonb_build_object('evidenceId',p_evidence,'outcome',p_outcome,'movement',movement,
  'serverTime',floor(extract(epoch from clock_timestamp())*1000)::bigint);
end $$;

create function public.stock_operation_states(p_tenant uuid,p_operations uuid[],p_cursor bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not private.is_member(p_tenant) then raise exception 'revoked' using errcode='42501'; end if;
 if p_operations is null or cardinality(p_operations)>200 or array_position(p_operations,null) is not null
 or p_cursor is null or p_cursor<0 or p_cursor>coalesce((select sequence from public.stock_counters where tenant_id=p_tenant),0) then
  raise exception 'invalid reconciliation request' using errcode='22023';
 end if;
 select jsonb_build_object('operations',coalesce(jsonb_agg(jsonb_build_object('operationId',requested.id,
  'state',case when d.outcome='rejected' and d.change_sequence<=p_cursor then 'rejected'
   when (o.movement->>'seq')::bigint<=p_cursor then 'confirmed' else 'quarantined' end,
  'operation',case when d.outcome='rejected' and d.change_sequence<=p_cursor then jsonb_build_object(
    'operationId',e.operation_id,'tenantId',e.tenant_id,'actorId',e.actor_id,'itemId',e.item_id,'delta',e.delta,'recordedAt',e.recorded_at)
   when (o.movement->>'seq')::bigint<=p_cursor then o.movement
   else null end) order by requested.ordinality),'[]'::jsonb)) into result
 from unnest(p_operations) with ordinality requested(id,ordinality)
 left join public.stock_operations o on o.tenant_id=p_tenant and o.operation_id=requested.id
 left join public.stock_rejected_evidence e on e.tenant_id=p_tenant and e.operation_id=requested.id
 left join public.stock_evidence_decisions d on d.evidence_id=e.evidence_id;
 return result;
end $$;
revoke all on function public.stock_operation_states(uuid,uuid[],bigint) from public,anon;
grant execute on function public.stock_operation_states(uuid,uuid[],bigint) to authenticated;
