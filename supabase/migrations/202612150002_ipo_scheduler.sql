-- Dedicated opaque scheduler credential; never returned to a browser or repository.
do $$begin
 if not exists(select 1 from vault.secrets where name='ipo_scheduler_token') then
  perform vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'ipo_scheduler_token');
 end if;
end$$;
create function public.authorize_ipo_scheduler(token text) returns boolean language sql security definer set search_path='' as $$
 select exists(select 1 from vault.decrypted_secrets where name='ipo_scheduler_token' and decrypted_secret=token)
$$;
create function public.dispatch_ipo_refresh() returns bigint language plpgsql security definer set search_path='' as $$
declare request_id bigint;
begin
 select net.http_post(url:='https://xdsuepwoncvomljvjtmx.supabase.co/functions/v1/ipo-refresh',
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='ipo_scheduler_token')),
 body:='{}'::jsonb,timeout_milliseconds:=120000) into request_id;
 return request_id;
end$$;
revoke all on function public.authorize_ipo_scheduler(text),public.dispatch_ipo_refresh() from public,anon,authenticated;
grant execute on function public.authorize_ipo_scheduler(text),public.dispatch_ipo_refresh() to service_role;
-- 20:30 and next-morning 08:30 KST. Retains last good data if the source fails.
select cron.schedule('ipo-daily-close','30 11 * * 1-5','select public.dispatch_ipo_refresh()');
select cron.schedule('ipo-morning-catchup','30 23 * * 0-4','select public.dispatch_ipo_refresh()');
