-- Explicit scope required by the production safe-update extension.
create or replace function public.finish_ipo_refresh(p_claim uuid,p_payload jsonb,p_error text default null) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.ipo_refresh_state where id and claim=p_claim for update;
 if not found then return false; end if;
 if p_payload is not null and ((p_payload->>'schemaVersion') is distinct from '1' or jsonb_typeof(p_payload->'stocks') is distinct from 'array' or jsonb_array_length(p_payload->'stocks')=0) then raise exception 'Invalid IPO snapshot'; end if;
 update public.ipo_snapshots set payload=coalesce(p_payload,payload),
 updated_at=case when p_payload is not null then clock_timestamp() else updated_at end,
 last_attempt_at=clock_timestamp(),last_error=left(p_error,200)
 where user_id is not null; -- Only explicitly configured private snapshot accounts.
 update public.ipo_refresh_state set claim=null,started_at=null where id;
 return true;
end $$;
