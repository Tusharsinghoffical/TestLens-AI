-- 0007_cron.sql
-- pg_cron + pg_net schedules using Supabase Vault secrets for worker authentication.
-- Expected Vault secrets:
--   - testlens_functions_base_url (e.g. https://<project-ref>.supabase.co/functions/v1)
--   - testlens_worker_secret (matches WORKER_SECRET Edge Function secret)

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

create or replace function public.invoke_worker_edge_function(p_function_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base_url text;
  v_secret text;
begin
  select decrypted_secret into v_base_url
  from vault.decrypted_secrets
  where name = 'testlens_functions_base_url'
  limit 1;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'testlens_worker_secret'
  limit 1;

  if v_base_url is null or v_secret is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_base_url, '/') || '/' || p_function_name,
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-worker-secret', v_secret
    ),
    body := '{}'::jsonb
  );
end;
$$;

revoke all on function public.invoke_worker_edge_function(text) from public, anon, authenticated;

-- 1. Worker loop every minute
select cron.schedule(
  'testlens-run-step',
  '* * * * *',
  $$select public.invoke_worker_edge_function('run-step');$$
);

-- 2. Unstick steps stuck in running > 10 minutes
select cron.schedule(
  'testlens-unstick-steps',
  '*/10 * * * *',
  $$
    update public.job_steps
       set status = case when attempts >= max_attempts then 'failed'::public.step_status else 'pending'::public.step_status end,
           locked_at = null,
           last_error = coalesce(last_error, 'Step lock expired after 10 minutes')
     where status = 'running'
       and locked_at < now() - interval '10 minutes';
  $$
);

-- 3. Daily expired session purge (03:00 UTC)
select cron.schedule(
  'testlens-purge-expired',
  '0 3 * * *',
  $$select public.invoke_worker_edge_function('purge-expired');$$
);

-- 4. Daily expired ai_cache cleanup (04:00 UTC)
select cron.schedule(
  'testlens-cleanup-cache',
  '0 4 * * *',
  $$delete from public.ai_cache where expires_at < now();$$
);
