-- Additive API: one account-scoped read and compare-and-save valuation.
-- Existing records, scheduled snapshots and auth accounts are preserved.
create function public.lock_portfolio_owner() returns trigger language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(coalesce(NEW.user_id,OLD.user_id)::text,0));
 return coalesce(NEW,OLD);
end $$;
create trigger portfolio_owner_lock before insert or update or delete on public.portfolio_assets for each row execute function public.lock_portfolio_owner();
create trigger crypto_owner_lock before insert or update or delete on public.crypto_portfolio_entries for each row execute function public.lock_portfolio_owner();
create trigger settings_owner_lock before insert or update or delete on public.portfolio_settings for each row execute function public.lock_portfolio_owner();

create function public.get_portfolio_state(p_user uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_user is null or p_user is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 return jsonb_build_object(
  'assets',(select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at,a.id),'[]'::jsonb) from public.portfolio_assets a where a.user_id=p_user),
  'cryptoEntries',(select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at,c.id),'[]'::jsonb) from public.crypto_portfolio_entries c where c.user_id=p_user),
  'cryptoTotalSource',coalesce((select s.crypto_total_source from public.portfolio_settings s where s.user_id=p_user),'assets'),
  'platformBalances',coalesce((select s.platform_balances from public.portfolio_settings s where s.user_id=p_user),'{}'::jsonb),
  'revision',public.portfolio_holdings_revision(p_user));
end $$;

create function public.save_browser_portfolio_snapshot(p_user uuid,p_revision text,p_date date,p_value numeric,p_classes jsonb) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_user is null or p_user is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if p_revision is distinct from public.portfolio_holdings_revision(p_user) then raise exception '보유 내역이 변경되어 저장하지 않았습니다. 새로고침해 주세요.' using errcode='40001';end if;
 if p_date is distinct from (now() at time zone 'Asia/Seoul')::date then raise exception 'Date boundary crossed';end if;
 if p_value is null or p_value<0 or p_value::text in ('NaN','Infinity','-Infinity') or jsonb_typeof(p_classes) is distinct from 'object' then raise exception 'Invalid valuation';end if;
 if exists(select 1 from jsonb_each(p_classes) e where e.key not in ('stock','crypto','commodity','cash','stable') or jsonb_typeof(e.value)<>'number' or (e.value::text)::numeric<0) then raise exception 'Invalid classes';end if;
 -- A scheduled closing valuation always wins over a browser observation.
 insert into public.portfolio_snapshots(user_id,snapshot_date,total_value_krw,class_values,source,captured_at)
 values(p_user,p_date,p_value,p_classes,'browser',now())
 on conflict(user_id,snapshot_date) do update set total_value_krw=excluded.total_value_krw,class_values=excluded.class_values,captured_at=now()
 where public.portfolio_snapshots.source='browser';
 return found;
end $$;

create function public.update_portfolio_settings(p_user uuid,p_revision text,p_patch jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_user is null or p_user is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if p_revision is distinct from public.portfolio_holdings_revision(p_user) then raise exception '다른 창에서 변경됐습니다. 새로고침 후 다시 저장해 주세요.' using errcode='40001';end if;
 if jsonb_typeof(p_patch) is distinct from 'object' or exists(select 1 from jsonb_object_keys(p_patch) k where k not in ('crypto_total_source','platform_name','platform_balance')) then raise exception 'Invalid settings';end if;
 if p_patch ? 'crypto_total_source' then
  if p_patch->>'crypto_total_source' not in ('assets','details') then raise exception 'Invalid source';end if;
  insert into public.portfolio_settings(user_id,crypto_total_source) values(p_user,p_patch->>'crypto_total_source')
  on conflict(user_id) do update set crypto_total_source=excluded.crypto_total_source;
 end if;
 if p_patch ? 'platform_name' then
  if not exists(select 1 from public.portfolio_assets where user_id=p_user and btrim(coalesce(nickname,''))=p_patch->>'platform_name') then raise exception 'Platform changed';end if;
  if not public.valid_platform_balances(jsonb_build_object(p_patch->>'platform_name',p_patch->'platform_balance')) then raise exception 'Invalid balance';end if;
  insert into public.portfolio_settings(user_id,platform_balances) values(p_user,jsonb_build_object(p_patch->>'platform_name',p_patch->'platform_balance'))
  on conflict(user_id) do update set platform_balances=public.portfolio_settings.platform_balances||excluded.platform_balances;
 end if;
end $$;
revoke all on function public.get_portfolio_state(uuid),public.save_browser_portfolio_snapshot(uuid,text,date,numeric,jsonb),public.update_portfolio_settings(uuid,text,jsonb),public.lock_portfolio_owner() from public,anon;
grant execute on function public.get_portfolio_state(uuid),public.save_browser_portfolio_snapshot(uuid,text,date,numeric,jsonb),public.update_portfolio_settings(uuid,text,jsonb) to authenticated;
revoke insert,update on public.portfolio_snapshots from authenticated;

create function public.manage_portfolio_platform_v2(p_user uuid,p_revision text,p_name text,p_new_name text,p_delete boolean,p_ids uuid[]) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_user is null or p_user is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if p_revision is distinct from public.portfolio_holdings_revision(p_user) then raise exception '다른 창에서 변경됐습니다. 새로고침 후 다시 저장해 주세요.' using errcode='40001';end if;
 perform public.manage_portfolio_platform(p_name,p_new_name,p_delete,p_ids);
end $$;
revoke all on function public.manage_portfolio_platform_v2(uuid,text,text,text,boolean,uuid[]) from public,anon;
grant execute on function public.manage_portfolio_platform_v2(uuid,text,text,text,boolean,uuid[]) to authenticated;

-- Serialize the scheduled final revision check with the same holding writes.
create or replace function public.finish_portfolio_snapshot(p_user uuid,p_date date,p_claim timestamptz,p_value numeric,p_classes jsonb,p_fx numeric) returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 perform 1 from public.portfolio_snapshot_runs where user_id=p_user and snapshot_date=p_date and status='running' and started_at=p_claim for update;
 if not found then raise exception 'Stale run';end if;
 if (now() at time zone 'Asia/Seoul')::date<>p_date then raise exception 'Date boundary crossed';end if;
 if (select holdings_revision from public.portfolio_snapshot_runs where user_id=p_user and snapshot_date=p_date) is distinct from public.portfolio_holdings_revision(p_user) then raise exception 'Holdings changed during collection';end if;
 if exists(select 1 from public.portfolio_assets where user_id=p_user and updated_at>p_claim) or exists(select 1 from public.crypto_portfolio_entries where user_id=p_user and updated_at>p_claim) or exists(select 1 from public.portfolio_settings where user_id=p_user and updated_at>p_claim) then raise exception 'Holdings changed during collection';end if;
 if p_value is null or p_value<0 or p_value::text in ('NaN','Infinity') or p_fx is null or p_fx<=0 then raise exception 'Invalid valuation';end if;
 insert into public.portfolio_snapshots(user_id,snapshot_date,total_value_krw,class_values,source,captured_at) values(p_user,p_date,p_value,p_classes,'scheduled',now())
 on conflict(user_id,snapshot_date) do update set total_value_krw=excluded.total_value_krw,class_values=excluded.class_values,source='scheduled',captured_at=now();
 update public.portfolio_snapshot_runs set status='success',finished_at=now(),error=null,usd_krw=p_fx where user_id=p_user and snapshot_date=p_date;
end $$;
revoke all on function public.finish_portfolio_snapshot(uuid,date,timestamptz,numeric,jsonb,numeric) from public,anon,authenticated;
grant execute on function public.finish_portfolio_snapshot(uuid,date,timestamptz,numeric,jsonb,numeric) to service_role;
