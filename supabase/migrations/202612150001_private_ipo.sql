create table public.ipo_snapshots (
 user_id uuid primary key references auth.users(id) on delete cascade,
 payload jsonb,
 updated_at timestamptz,
 last_attempt_at timestamptz,
 last_error text
);
alter table public.ipo_snapshots enable row level security;
revoke all on public.ipo_snapshots from anon, authenticated;
grant select on public.ipo_snapshots to authenticated;
grant all on public.ipo_snapshots to service_role;
create policy ipo_owner_read on public.ipo_snapshots for select to authenticated using (user_id = (select auth.uid()));

create table public.ipo_refresh_state (id boolean primary key default true check(id), claim uuid, started_at timestamptz);
insert into public.ipo_refresh_state(id) values (true);
alter table public.ipo_refresh_state enable row level security;
revoke all on public.ipo_refresh_state from anon, authenticated;
grant all on public.ipo_refresh_state to service_role;
create function public.claim_ipo_refresh() returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 update public.ipo_refresh_state set claim=gen_random_uuid(),started_at=clock_timestamp()
 where id and (started_at is null or started_at < clock_timestamp()-interval '10 minutes') returning claim into result;
 return result;
end $$;
create function public.finish_ipo_refresh(p_claim uuid,p_payload jsonb,p_error text default null) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.ipo_refresh_state where id and claim=p_claim for update;
 if not found then return false; end if;
 if p_payload is not null and ((p_payload->>'schemaVersion') is distinct from '1' or jsonb_typeof(p_payload->'stocks') is distinct from 'array' or jsonb_array_length(p_payload->'stocks')=0) then raise exception 'Invalid IPO snapshot'; end if;
 update public.ipo_snapshots set payload=coalesce(p_payload,payload),
 updated_at=case when p_payload is not null then clock_timestamp() else updated_at end,
 last_attempt_at=clock_timestamp(),last_error=left(p_error,200);
 update public.ipo_refresh_state set claim=null,started_at=null where id;
 return true;
end $$;
revoke all on function public.claim_ipo_refresh(),public.finish_ipo_refresh(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.claim_ipo_refresh(),public.finish_ipo_refresh(uuid,jsonb,text) to service_role;
