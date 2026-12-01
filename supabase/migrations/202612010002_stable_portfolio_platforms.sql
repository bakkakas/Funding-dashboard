-- Stable identity with legacy name columns retained as a compatibility projection.
create table public.portfolio_platforms(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check(name=btrim(name) and length(name)<=60),
 balance jsonb check(balance is null or public.valid_platform_balances(jsonb_build_object('',balance))),
 unique(user_id,name),unique(user_id,id)
);
alter table public.portfolio_platforms enable row level security;
create policy portfolio_platforms_own_read on public.portfolio_platforms for select to authenticated using(user_id=(select auth.uid()));
grant select on public.portfolio_platforms to authenticated;
revoke all on public.portfolio_platforms from anon;
insert into public.portfolio_platforms(user_id,name)
select user_id,btrim(coalesce(nickname,'')) from public.portfolio_assets
union select user_id,btrim(location) from public.crypto_portfolio_entries;
alter table public.portfolio_assets add column platform_id uuid;
alter table public.crypto_portfolio_entries add column platform_id uuid;
-- Preserve historical modification timestamps during identity-only backfill.
alter table public.portfolio_assets disable trigger portfolio_assets_touch_updated_at;
alter table public.crypto_portfolio_entries disable trigger crypto_portfolio_entries_touch_updated_at;
update public.portfolio_assets a set platform_id=p.id from public.portfolio_platforms p where p.user_id=a.user_id and p.name=btrim(coalesce(a.nickname,''));
update public.crypto_portfolio_entries c set platform_id=p.id from public.portfolio_platforms p where p.user_id=c.user_id and p.name=btrim(c.location);
alter table public.portfolio_assets enable trigger portfolio_assets_touch_updated_at;
alter table public.crypto_portfolio_entries enable trigger crypto_portfolio_entries_touch_updated_at;
alter table public.portfolio_assets alter column platform_id set not null;
alter table public.crypto_portfolio_entries alter column platform_id set not null;
alter table public.portfolio_assets add constraint asset_platform_owner foreign key(user_id,platform_id) references public.portfolio_platforms(user_id,id);
alter table public.crypto_portfolio_entries add constraint crypto_platform_owner foreign key(user_id,platform_id) references public.portfolio_platforms(user_id,id);
create index portfolio_assets_platform_idx on public.portfolio_assets(user_id,platform_id);
create index crypto_entries_platform_idx on public.crypto_portfolio_entries(user_id,platform_id);
update public.portfolio_platforms p set balance=s.platform_balances->p.name from public.portfolio_settings s where s.user_id=p.user_id;

create function public.resolve_portfolio_platform() returns trigger language plpgsql security definer set search_path='' as $$
declare label text;old_label text;platform public.portfolio_platforms;
begin
 if auth.uid() is not null and NEW.user_id is distinct from auth.uid() then raise exception 'Invalid owner' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(NEW.user_id::text,0));
 label:=btrim(coalesce(case when TG_TABLE_NAME='portfolio_assets' then to_jsonb(NEW)->>'nickname' else to_jsonb(NEW)->>'location' end,''));
 if TG_OP='UPDATE' then old_label:=btrim(coalesce(case when TG_TABLE_NAME='portfolio_assets' then to_jsonb(OLD)->>'nickname' else to_jsonb(OLD)->>'location' end,''));end if;
 -- Explicit ID wins, except a legacy name-only move on an existing row.
 if NEW.platform_id is not null and not (TG_OP='UPDATE' and NEW.platform_id is not distinct from OLD.platform_id and label is distinct from old_label) then
  select * into platform from public.portfolio_platforms where id=NEW.platform_id and user_id=NEW.user_id;
  if not found then raise exception 'Invalid platform owner' using errcode='42501';end if;
 else
  insert into public.portfolio_platforms(user_id,name) values(NEW.user_id,label) on conflict(user_id,name) do nothing;
  select * into platform from public.portfolio_platforms where user_id=NEW.user_id and name=label;
 end if;
 NEW.platform_id:=platform.id;
 if TG_TABLE_NAME='portfolio_assets' then NEW.nickname:=platform.name;else NEW.location:=platform.name;end if;
 return NEW;
end $$;
create trigger a_resolve_platform before insert or update on public.portfolio_assets for each row execute function public.resolve_portfolio_platform();
create trigger a_resolve_platform before insert or update on public.crypto_portfolio_entries for each row execute function public.resolve_portfolio_platform();

create function public.sync_platform_balance_projection() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.portfolio_platforms p set balance=NEW.platform_balances->p.name where p.user_id=NEW.user_id and p.balance is distinct from NEW.platform_balances->p.name;
 return NEW;
end $$;
create trigger platform_balance_projection after insert or update on public.portfolio_settings for each row execute function public.sync_platform_balance_projection();

create or replace function public.manage_portfolio_platform(p_name text,p_new_name text,p_delete boolean,p_ids uuid[]) returns void language plpgsql security definer set search_path='' as $$
declare config jsonb;actual uuid[];pid uuid;owner uuid:=auth.uid();
begin
 if owner is null then raise exception 'Login required';end if;
 perform pg_advisory_xact_lock(hashtextextended(owner::text,0));
 select id,balance into pid,config from public.portfolio_platforms where user_id=owner and name=p_name for update;
 select array_agg(id order by id) into actual from public.portfolio_assets where user_id=owner and platform_id=pid;
 if actual is null or actual is distinct from (select array_agg(x order by x) from unnest(p_ids) x) then raise exception 'Platform changed; reload and retry';end if;
 if p_delete then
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

create or replace function public.portfolio_holdings_revision(p_user uuid) returns text language sql stable security definer set search_path='' as $$
 select md5(jsonb_build_array(
 (select coalesce(jsonb_agg(to_jsonb(a) order by a.id),'[]'::jsonb) from public.portfolio_assets a where a.user_id=p_user),
 (select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]'::jsonb) from public.crypto_portfolio_entries c where c.user_id=p_user),
 (select to_jsonb(s) from public.portfolio_settings s where s.user_id=p_user),
 (select coalesce(jsonb_agg(to_jsonb(p) order by p.id),'[]'::jsonb) from public.portfolio_platforms p where p.user_id=p_user))::text)
$$;
create or replace function public.get_portfolio_state(p_user uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_user is null or p_user is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 return jsonb_build_object(
 'assets',(select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at,a.id),'[]'::jsonb) from public.portfolio_assets a where a.user_id=p_user),
 'cryptoEntries',(select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at,c.id),'[]'::jsonb) from public.crypto_portfolio_entries c where c.user_id=p_user),
 'cryptoTotalSource',coalesce((select s.crypto_total_source from public.portfolio_settings s where s.user_id=p_user),'assets'),
 'platformBalances',coalesce((select s.platform_balances from public.portfolio_settings s where s.user_id=p_user),'{}'::jsonb),
 'platformBalancesById',(select coalesce(jsonb_object_agg(p.id::text,p.balance) filter(where p.balance is not null),'{}'::jsonb) from public.portfolio_platforms p where p.user_id=p_user),
 'revision',public.portfolio_holdings_revision(p_user));
end $$;
revoke all on function public.resolve_portfolio_platform(),public.sync_platform_balance_projection() from public,anon,authenticated;
grant all on public.portfolio_platforms to service_role;
