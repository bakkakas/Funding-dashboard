-- Recoverable, owner-scoped deletion journal. Old platform RPCs also use this journal.
-- No existing holdings or snapshots are changed by this migration.
create table public.portfolio_deletions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('platform','asset','crypto')),
 platform_id uuid not null,
 platform_name text not null,
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items)>0),
 balance_before jsonb,
 balance_after jsonb,
 deleted_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default (clock_timestamp()+interval '30 days'),
 restored_at timestamptz
);
alter table public.portfolio_deletions enable row level security;
create policy portfolio_deletions_owner_read on public.portfolio_deletions for select to authenticated using(user_id=(select auth.uid()));
revoke all on public.portfolio_deletions from public,anon,authenticated;
grant select on public.portfolio_deletions to authenticated;
grant all on public.portfolio_deletions to service_role;
create index portfolio_deletions_owner_recent on public.portfolio_deletions(user_id,deleted_at desc) where restored_at is null;

create or replace function public.manage_portfolio_platform(p_name text,p_new_name text,p_delete boolean,p_ids uuid[]) returns void language plpgsql security definer set search_path='' as $$
declare config jsonb;actual uuid[];pid uuid;owner uuid:=auth.uid();
begin
 if owner is null then raise exception 'Login required';end if;
 perform pg_advisory_xact_lock(hashtextextended(owner::text,0));
 select id,balance into pid,config from public.portfolio_platforms where user_id=owner and name=p_name for update;
 select array_agg(id order by id) into actual from public.portfolio_assets where user_id=owner and platform_id=pid;
 if actual is null or actual is distinct from (select array_agg(x order by x) from unnest(p_ids) x) then raise exception 'Platform changed; reload and retry';end if;
 if p_delete then
  insert into public.portfolio_deletions(user_id,kind,platform_id,platform_name,items,balance_before,balance_after)
  select owner,'platform',pid,p_name,jsonb_agg(to_jsonb(a) order by a.id),config,null
  from public.portfolio_assets a where user_id=owner and platform_id=pid;
  delete from public.portfolio_assets where user_id=owner and platform_id=pid;
  update public.portfolio_settings set platform_balances=platform_balances-p_name where user_id=owner;
 else
  if p_new_name is null or length(p_new_name) not between 1 and 40 or p_new_name<>btrim(p_new_name) or p_new_name=p_name then raise exception 'Invalid platform name';end if;
  if exists(select 1 from public.portfolio_platforms where user_id=owner and name=p_new_name and id<>pid) then raise exception 'Platform name already exists';end if;
  update public.portfolio_platforms set name=p_new_name where id=pid;
  update public.portfolio_assets set nickname=p_new_name where user_id=owner and platform_id=pid;
  -- Both kinds of holdings reference the same identity, independent of display text.
  update public.crypto_portfolio_entries set location=p_new_name where user_id=owner and platform_id=pid;
  update public.portfolio_settings set platform_balances=(platform_balances-p_name-p_new_name)||case when config is null then '{}'::jsonb else jsonb_build_object(p_new_name,config) end where user_id=owner;
 end if;
end $$;


create function public.delete_portfolio_entry(p_user uuid,p_table text,p_id uuid,p_updated_at timestamptz)
returns uuid language plpgsql security definer set search_path='' as $$
declare item jsonb;pid uuid;label text;before_balance jsonb;after_balance jsonb;result uuid;
begin
 if p_user is null or auth.uid() is distinct from p_user then raise exception 'Account changed' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if p_table='portfolio_assets' then
  select to_jsonb(a) into item from public.portfolio_assets a where user_id=p_user and id=p_id and updated_at=p_updated_at for update;
 elsif p_table='crypto_portfolio_entries' then
  select to_jsonb(c) into item from public.crypto_portfolio_entries c where user_id=p_user and id=p_id and updated_at=p_updated_at for update;
 else raise exception 'Invalid entry type';end if;
 if item is null then raise exception '다른 창에서 변경됐거나 삭제된 항목입니다. 새로고침 후 다시 확인해 주세요.';end if;
 pid:=(item->>'platform_id')::uuid;
 select name,balance into label,before_balance from public.portfolio_platforms where user_id=p_user and id=pid for update;
 if p_table='portfolio_assets' then
  delete from public.portfolio_assets where user_id=p_user and id=p_id;
 else delete from public.crypto_portfolio_entries where user_id=p_user and id=p_id;end if;
 select balance into after_balance from public.portfolio_platforms where user_id=p_user and id=pid;
 insert into public.portfolio_deletions(user_id,kind,platform_id,platform_name,items,balance_before,balance_after)
 values(p_user,case when p_table='portfolio_assets' then 'asset' else 'crypto' end,pid,label,jsonb_build_array(item),before_balance,after_balance)
 returning id into result;
 return result;
end $$;

create function public.list_portfolio_deletions(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if p_user is null or auth.uid() is distinct from p_user then raise exception 'Account changed' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(d) order by deleted_at desc),'[]'::jsonb) from (
  select id,kind,platform_name,deleted_at,expires_at,jsonb_array_length(items) item_count,
   case when kind<>'platform' then items->0->>'name' end item_name
  from public.portfolio_deletions where user_id=p_user and restored_at is null and expires_at>now()
 ) d);
end $$;

create function public.restore_portfolio_deletion(p_user uuid,p_id uuid,p_revision text) returns void
language plpgsql security definer set search_path='' as $$
declare d public.portfolio_deletions;p public.portfolio_platforms;
begin
 if p_user is null or auth.uid() is distinct from p_user then raise exception 'Account changed' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if p_revision is distinct from public.portfolio_holdings_revision(p_user) then raise exception '다른 창에서 보유 내역이 변경됐습니다. 새로고침 후 다시 복구해 주세요.';end if;
 select * into d from public.portfolio_deletions where id=p_id and user_id=p_user for update;
 if not found then raise exception '삭제 기록을 찾을 수 없습니다.';end if;
 if d.restored_at is not null then raise exception '이미 복구한 항목입니다.';end if;
 if d.expires_at<=clock_timestamp() then raise exception '복구 가능 기간(30일)이 지났습니다.';end if;
 select * into p from public.portfolio_platforms where id=d.platform_id and user_id=p_user for update;
 if not found or p.name is distinct from d.platform_name then raise exception '플랫폼 이름이 변경됐습니다. 현재 내용을 보호하기 위해 복구하지 않았습니다.';end if;
 if d.kind='platform' and exists(select 1 from public.portfolio_assets where user_id=p_user and platform_id=p.id) then
  raise exception '같은 플랫폼에 새 자산이 있습니다. 현재 내용을 보호하기 위해 복구하지 않았습니다.';
 end if;
 -- Only restore a removed balance when its post-delete state has not changed.
 if d.balance_before is distinct from d.balance_after and p.balance is distinct from d.balance_after then
  raise exception '플랫폼 잔액이 변경됐습니다. 현재 내용을 보호하기 위해 복구하지 않았습니다.';
 end if;
 if d.kind in ('platform','asset') then
  insert into public.portfolio_assets select * from jsonb_populate_recordset(null::public.portfolio_assets,(select jsonb_agg(item||jsonb_build_object('updated_at',clock_timestamp())) from jsonb_array_elements(d.items) item));
 else
  insert into public.crypto_portfolio_entries select * from jsonb_populate_recordset(null::public.crypto_portfolio_entries,(select jsonb_agg(item||jsonb_build_object('updated_at',clock_timestamp())) from jsonb_array_elements(d.items) item));
 end if;
 if d.balance_before is distinct from d.balance_after then
  update public.portfolio_settings set platform_balances=(platform_balances-d.platform_name)||
   case when d.balance_before is null then '{}'::jsonb else jsonb_build_object(d.platform_name,d.balance_before) end where user_id=p_user;
  if not found then raise exception '잔액 설정이 변경됐습니다. 복구를 중단했습니다.';end if;
 end if;
 update public.portfolio_deletions set restored_at=clock_timestamp() where id=d.id;
exception when unique_violation then
 raise exception '같은 자산이 이미 있습니다. 중복 복구하지 않았습니다.';
end $$;
revoke all on function public.delete_portfolio_entry(uuid,text,uuid,timestamptz),public.list_portfolio_deletions(uuid),public.restore_portfolio_deletion(uuid,uuid,text) from public,anon;
grant execute on function public.delete_portfolio_entry(uuid,text,uuid,timestamptz),public.list_portfolio_deletions(uuid),public.restore_portfolio_deletion(uuid,uuid,text) to authenticated;
