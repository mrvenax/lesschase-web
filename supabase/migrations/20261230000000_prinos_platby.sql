-- Výsledky: pribudli platby z výpisu, ku ktorým robot sám našiel faktúru.
alter table public.offices add column if not exists save_match_min numeric(4,1) not null default 1 check (save_match_min between 0 and 120);
grant update (save_match_min) on public.offices to authenticated;

-- docs_*, reminders_* ako doteraz (20261229210000_prinos.sql), navyše:
--   payments_matched  platby, ku ktorým faktúru našiel robot
--   payments_missing  platby, pri ktorých robot zistil, že faktúra chýba (len informácia, do času sa neráta)
--   payments_decided  platby, o ktorých rozhodol človek (odpočíta sa čas na kontrolu)
drop function if exists public.work_report(uuid);
create function public.work_report(p_office uuid)
returns table(period text, docs_auto int, docs_confirmed int, docs_fixed int, reminders_sent int, reminders_approved int,
              payments_matched int, payments_missing int, payments_decided int)
language sql stable security invoker set search_path = public as $$
  with d as (
    select i.period, i.status,
      i.client_id is not distinct from i.robot_client_id and i.doc_type_id is not distinct from i.robot_doc_type_id
        and i.period is not distinct from i.robot_period as same
    from public.inbox i
    where i.office_id = p_office and i.kind = 'doklad' and i.source <> 'rucne' and i.period is not null
      and i.robot_status is not null and i.status in ('priradene','potvrdene','vratene')
  ), x as (
    select d.period, (d.same and d.status = 'priradene')::int a, (d.same and d.status <> 'priradene')::int c, (not d.same)::int f,
           0 s, 0 h, 0 pm, 0 pc, 0 pd from d
    union all
    select r.period, 0, 0, 0, 1, (r.approved_at is distinct from r.created_at)::int, 0, 0, 0
    from public.reminders r where r.office_id = p_office and r.status = 'odoslana'
    union all
    select b.period, 0, 0, 0, 0, 0, (b.decided_by = 'robot' and b.status = 'sparovane')::int,
           (b.decided_by = 'robot' and b.status = 'chyba')::int, (b.decided_by = 'clovek')::int
    from public.bank_payments b where b.office_id = p_office
  )
  select x.period, sum(a)::int, sum(c)::int, sum(f)::int, sum(s)::int, sum(h)::int, sum(pm)::int, sum(pc)::int, sum(pd)::int
  from x group by x.period order by x.period desc limit 12
$$;
revoke execute on function public.work_report(uuid) from public, anon;
grant execute on function public.work_report(uuid) to authenticated, service_role;
