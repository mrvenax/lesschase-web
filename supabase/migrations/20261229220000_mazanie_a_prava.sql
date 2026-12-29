-- História ostáva nemenná, ale zmizne spolu s klientom alebo kanceláriou, ku ktorej patrí.
-- Priame zmazanie záznamu má hĺbku triggera 1, zmazanie cez cudzí kľúč aspoň 2.
create or replace function public.app_events_readonly() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  raise exception 'História je nemenná';
end $$;

-- Používateľ si pri svojom členstve mení len meno, nie kanceláriu ani rolu.
revoke update on public.members from authenticated, anon;
grant update (full_name) on public.members to authenticated;
