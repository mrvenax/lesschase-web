-- Spoľahlivé spúšťanie robota: plánovač v Supabase každých 10 minút spustí workflow na GitHube.
-- Vlastný plánovač GitHubu beží nepravidelne (rozostupy aj 6 hodín), ostáva len ako záloha.
-- Token je v Supabase Vault pod názvom lesschase_github_token, bez neho sa nič nedeje.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.trigger_worker() returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_token text; v_id bigint;
begin
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'lesschase_github_token';
  if coalesce(v_token, '') = '' then return null; end if;
  select net.http_post(
    url := 'https://api.github.com/repos/mrvenax/lesschase-web/actions/workflows/lesschase-worker.yml/dispatches',
    body := '{"ref":"main"}'::jsonb,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_token, 'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28', 'User-Agent', 'lesschase-cron', 'Content-Type', 'application/json')
  ) into v_id;
  return v_id;
end $$;
revoke all on function private.trigger_worker() from public, anon, authenticated;

select cron.schedule('lesschase-worker', '*/10 * * * *', 'select private.trigger_worker()');
