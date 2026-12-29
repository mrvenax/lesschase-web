-- Výsledky: čo LessChase za obdobie urobil a z akých predpokladov sa počíta ušetrený čas.

-- Čo robot pri doklade sám navrhol. Podľa toho vieme, či ho kancelária len potvrdila, alebo musela opraviť.
alter table public.inbox add column if not exists robot_status text;
alter table public.inbox add column if not exists robot_client_id uuid;
alter table public.inbox add column if not exists robot_doc_type_id uuid;
alter table public.inbox add column if not exists robot_period text;

create or replace function public.app_robot_proposal() returns trigger language plpgsql set search_path = public as $$
begin
  if new.processed and not old.processed and new.kind = 'doklad' and new.robot_status is null
     and new.status in ('priradene','na_potvrdenie','neznamy') then
    new.robot_status := new.status;
    new.robot_client_id := new.client_id;
    new.robot_doc_type_id := new.doc_type_id;
    new.robot_period := new.period;
  end if;
  return new;
end $$;
revoke execute on function public.app_robot_proposal() from public, anon;
drop trigger if exists inbox_robot_proposal on public.inbox;
create trigger inbox_robot_proposal before update on public.inbox for each row execute function public.app_robot_proposal();

-- Staršie doklady, na ktoré kancelária ešte nesiahla: návrh robota je to, čo je v nich teraz.
-- Pri starších už potvrdených dokladoch sa návrh nedá spätne zistiť, do prehľadu sa nerátajú.
update public.inbox set robot_status = status, robot_client_id = client_id, robot_doc_type_id = doc_type_id, robot_period = period
  where processed and kind = 'doklad' and robot_status is null and status in ('priradene','na_potvrdenie','neznamy');

-- Predpoklady odhadu (minúty na úkon, cena hodiny). Kancelária si ich mení vo Výsledkoch.
alter table public.offices add column if not exists save_doc_min numeric(4,1) not null default 3 check (save_doc_min between 0 and 120);
alter table public.offices add column if not exists save_check_min numeric(4,1) not null default 1 check (save_check_min between 0 and 120);
alter table public.offices add column if not exists save_reminder_min numeric(4,1) not null default 5 check (save_reminder_min between 0 and 120);
alter table public.offices add column if not exists save_approve_min numeric(4,1) not null default 1 check (save_approve_min between 0 and 120);
alter table public.offices add column if not exists save_hour_rate numeric(6,2) not null default 15 check (save_hour_rate between 0 and 1000);
alter table public.offices add column if not exists save_set_at timestamptz; -- prázdne = platia predvolené odhady
grant update (save_doc_min, save_check_min, save_reminder_min, save_approve_min, save_hour_rate, save_set_at) on public.offices to authenticated;

-- Počty za posledných 12 období so záznamom. Doklady nahraté ručne kanceláriou sa nerátajú, tú prácu urobila ona.
--   docs_auto       zaradil sám a nikto na ne nesiahol
--   docs_confirmed  navrhol správne, kancelária len potvrdila (alebo vrátila klientovi)
--   docs_fixed      kancelária musela zmeniť alebo doplniť klienta, podklad či obdobie
--   reminders_sent  odoslané urgencie, z toho reminders_approved schválil človek
create or replace function public.work_report(p_office uuid)
returns table(period text, docs_auto int, docs_confirmed int, docs_fixed int, reminders_sent int, reminders_approved int)
language sql stable security invoker set search_path = public as $$
  with d as (
    select i.period, i.status,
      i.client_id is not distinct from i.robot_client_id and i.doc_type_id is not distinct from i.robot_doc_type_id
        and i.period is not distinct from i.robot_period as same
    from public.inbox i
    where i.office_id = p_office and i.kind = 'doklad' and i.source <> 'rucne' and i.period is not null
      and i.robot_status is not null and i.status in ('priradene','potvrdene','vratene')
  ), x as (
    select d.period, (d.same and d.status = 'priradene')::int a, (d.same and d.status <> 'priradene')::int c, (not d.same)::int f, 0 s, 0 h from d
    union all
    select r.period, 0, 0, 0, 1, (r.approved_at is distinct from r.created_at)::int
    from public.reminders r where r.office_id = p_office and r.status = 'odoslana'
  )
  select x.period, sum(a)::int, sum(c)::int, sum(f)::int, sum(s)::int, sum(h)::int from x group by x.period order by x.period desc limit 12
$$;
revoke execute on function public.work_report(uuid) from public, anon;
grant execute on function public.work_report(uuid) to authenticated, service_role;
