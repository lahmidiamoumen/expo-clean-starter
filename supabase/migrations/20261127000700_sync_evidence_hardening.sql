-- Immutable rejected evidence and append-only owner decisions.
create type public.stock_evidence_reason as enum ('revoked','id-reused','invalid-operation');
create type public.stock_evidence_outcome as enum ('approved','rejected');

create table public.stock_rejected_evidence (
 evidence_id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 operation_id uuid not null, actor_id uuid not null, item_id uuid not null, delta integer not null,
 recorded_at bigint not null, reason public.stock_evidence_reason not null, payload_hash text not null,
 submitted_at timestamptz not null default clock_timestamp(), unique(tenant_id,operation_id)
);
create table public.stock_evidence_decisions (
 decision_id bigint generated always as identity primary key,
 evidence_id uuid not null unique references public.stock_rejected_evidence(evidence_id) on delete restrict,
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 outcome public.stock_evidence_outcome not null, reviewer_id uuid not null,
 decided_at timestamptz not null default clock_timestamp()
);
alter table public.stock_rejected_evidence enable row level security;
alter table public.stock_evidence_decisions enable row level security;
revoke all on public.stock_rejected_evidence,public.stock_evidence_decisions from public,anon,authenticated;
revoke all on sequence public.stock_evidence_decisions_decision_id_seq from public,anon,authenticated;

create function public.submit_rejected_evidence(p_tenant uuid,p_operation uuid,p_item uuid,p_delta integer,
 p_recorded_at bigint,p_reason public.stock_evidence_reason) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); hash text; evidence public.stock_rejected_evidence%rowtype;
begin
 if actor is null or not exists(select 1 from public.membership_history where tenant_id=p_tenant and user_id=actor) then
  raise exception 'revoked' using errcode='42501';
 end if;
 if p_delta=0 or abs(p_delta::bigint)>1000000 or p_recorded_at<0 or p_recorded_at>9007199254740991 then
  raise exception 'invalid evidence' using errcode='22023';
 end if;
 hash:=encode(sha256(convert_to(jsonb_build_object('actor',actor,'item',p_item,'delta',p_delta,'at',p_recorded_at)::text,'UTF8')),'hex');
 insert into public.stock_rejected_evidence(tenant_id,operation_id,actor_id,item_id,delta,recorded_at,reason,payload_hash)
 values(p_tenant,p_operation,actor,p_item,p_delta,p_recorded_at,p_reason,hash) on conflict(tenant_id,operation_id) do nothing;
 select * into evidence from public.stock_rejected_evidence where tenant_id=p_tenant and operation_id=p_operation;
 if evidence.actor_id<>actor or evidence.payload_hash<>hash or evidence.reason<>p_reason then
  raise exception 'id-reused' using errcode='22023';
 end if;
 return jsonb_build_object('evidenceId',evidence.evidence_id,
  'serverTime',floor(extract(epoch from clock_timestamp())*1000)::bigint);
end $$;
revoke all on function public.submit_rejected_evidence(uuid,uuid,uuid,integer,bigint,public.stock_evidence_reason) from public,anon;
grant execute on function public.submit_rejected_evidence(uuid,uuid,uuid,integer,bigint,public.stock_evidence_reason) to authenticated;

create function public.get_stock_evidence(p_evidence uuid) returns jsonb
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
  'delta',evidence.delta,'recordedAt',evidence.recorded_at,'reason',evidence.reason,
  'submittedAt',evidence.submitted_at,'outcome',decision.outcome,'reviewerId',decision.reviewer_id,
  'decidedAt',decision.decided_at);
end $$;
revoke all on function public.get_stock_evidence(uuid) from public,anon;
grant execute on function public.get_stock_evidence(uuid) to authenticated;

create function public.decide_stock_evidence(p_evidence uuid,p_outcome public.stock_evidence_outcome) returns jsonb
language plpgsql security definer set search_path='' as $$
declare reviewer uuid:=(select auth.uid()); evidence public.stock_rejected_evidence%rowtype;
 existing public.stock_evidence_decisions%rowtype; movement jsonb; n bigint;
begin
 select * into evidence from public.stock_rejected_evidence where evidence_id=p_evidence;
 if not found or not exists(select 1 from public.memberships where tenant_id=evidence.tenant_id and user_id=reviewer and role='owner') then
  raise exception 'owner review denied' using errcode='42501';
 end if;
 insert into public.stock_evidence_decisions(evidence_id,tenant_id,outcome,reviewer_id)
 values(p_evidence,evidence.tenant_id,p_outcome,reviewer)
 on conflict(evidence_id) do nothing returning * into existing;
 if not found then
  select * into existing from public.stock_evidence_decisions where evidence_id=p_evidence;
  if existing.outcome<>p_outcome then raise exception 'evidence already decided' using errcode='22023'; end if;
  return jsonb_build_object('evidenceId',p_evidence,'outcome',existing.outcome,'serverTime',
   floor(extract(epoch from existing.decided_at)*1000)::bigint);
 end if;
 if p_outcome='approved' then
  movement:=private.apply_stock_movement(evidence.tenant_id,evidence.operation_id,evidence.item_id,evidence.delta,evidence.recorded_at,evidence.actor_id);
 end if;
 n:=private.next_stock_sequence(evidence.tenant_id);
 insert into public.stock_changes(tenant_id,sequence,change) values(evidence.tenant_id,n,jsonb_build_object(
  'kind','resolution','seq',n,'operationId',evidence.operation_id,'outcome',p_outcome));
 return jsonb_build_object('evidenceId',p_evidence,'outcome',p_outcome,'movement',movement,
  'serverTime',floor(extract(epoch from clock_timestamp())*1000)::bigint);
end $$;
revoke all on function public.decide_stock_evidence(uuid,public.stock_evidence_outcome) from public,anon;
grant execute on function public.decide_stock_evidence(uuid,public.stock_evidence_outcome) to authenticated;
revoke execute on function public.review_stock_movement(uuid,uuid,uuid,integer,bigint,uuid) from authenticated;

-- New writes derive the actor from the authenticated request. The six-argument RPC remains for installed v1.0 clients.
create function public.record_stock_movement(p_tenant uuid,p_operation uuid,p_item uuid,p_delta integer,p_recorded_at bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); movement jsonb;
begin
 if actor is null or not private.can_write(p_tenant) then raise exception 'revoked' using errcode='42501'; end if;
 movement:=private.apply_stock_movement(p_tenant,p_operation,p_item,p_delta,p_recorded_at,actor);
 return movement || jsonb_build_object('serverTime',floor(extract(epoch from clock_timestamp())*1000)::bigint);
end $$;
revoke all on function public.record_stock_movement(uuid,uuid,uuid,integer,bigint) from public,anon;
grant execute on function public.record_stock_movement(uuid,uuid,uuid,integer,bigint) to authenticated;

-- Bounded retention. Administrative jobs may call the private function after a snapshot/backup policy is established.
create table public.stock_retention (
 tenant_id uuid primary key references public.tenants(id) on delete cascade,
 min_cursor bigint not null default 0, updated_at timestamptz not null default clock_timestamp()
);
alter table public.stock_retention enable row level security;
revoke all on public.stock_retention from public,anon,authenticated;
create function private.prune_stock_changes(p_tenant uuid,p_before bigint,p_retention interval default interval '90 days') returns bigint
language plpgsql security definer set search_path='' as $$
declare cutoff bigint;
begin
 select max(sequence) into cutoff from public.stock_changes
 where tenant_id=p_tenant and sequence<=p_before and received_at<clock_timestamp()-p_retention;
 if cutoff is null then return 0; end if;
 delete from public.stock_changes where tenant_id=p_tenant and sequence<=cutoff;
 insert into public.stock_retention(tenant_id,min_cursor) values(p_tenant,cutoff)
 on conflict(tenant_id) do update set min_cursor=greatest(public.stock_retention.min_cursor,excluded.min_cursor),updated_at=clock_timestamp();
 return cutoff;
end $$;
revoke all on function private.prune_stock_changes(uuid,bigint,interval) from public,anon,authenticated;

create or replace function public.pull_stock(p_tenant uuid,p_after bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; floor_cursor bigint:=coalesce((select min_cursor from public.stock_retention where tenant_id=p_tenant),0);
begin
 if not private.is_member(p_tenant) then raise exception 'revoked' using errcode='42501'; end if;
 if p_after<floor_cursor then raise exception 'cursor-expired' using errcode='22023'; end if;
 if p_after<0 then raise exception 'invalid cursor' using errcode='22023'; end if;
 select jsonb_build_object('changes',coalesce(jsonb_agg(change order by sequence),'[]'::jsonb),
  'cursor',coalesce(max(sequence),p_after),'serverTime',floor(extract(epoch from clock_timestamp())*1000)::bigint) into result
 from (select sequence,change from public.stock_changes where tenant_id=p_tenant and sequence>p_after order by sequence limit 200) page;
 return result;
end $$;

create or replace function public.stock_snapshot_page(p_tenant uuid,p_after uuid default null,p_cursor bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not private.is_member(p_tenant) then raise exception 'revoked' using errcode='42501'; end if;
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
  'nextItemId',case when count(*)=200 then (array_agg(item_id order by item_id desc))[1] else null end,
  'serverTime',floor(extract(epoch from clock_timestamp())*1000)::bigint
 ) into result from page;
 if p_cursor is not null and (result->>'cursor')::bigint<>p_cursor then
  raise exception 'snapshot changed; retry from first page' using errcode='40001';
 end if;
 return result;
end $$;

revoke execute on function public.stock_snapshot(uuid) from authenticated;
drop function public.stock_snapshot(uuid);
