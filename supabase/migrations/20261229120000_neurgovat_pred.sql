-- „Neurgovať pred dňom X“ pri klientovi a podklade. Vzniká z pravidla v príručke alebo ručne v úprave klienta.
alter table public.client_doc_types add column if not exists remind_from_day int
  check (remind_from_day is null or remind_from_day between 1 and 31);
alter table public.client_doc_types add column if not exists remind_rule_id uuid references public.handbook(id) on delete set null;
-- kedy robot pravidlo prečítal a zistil, či mení termín urgencií
alter table public.handbook add column if not exists checked_at timestamptz;

-- Deň sa počíta v mesiaci po období: december s dňom 14 sa urguje najskôr 14. januára.
create or replace function public.app_may_remind(p_client uuid, p_doc_type uuid, p_period text) returns boolean
language sql stable set search_path = public as $$
  select coalesce((select current_date >= (to_date(p_period || '-01', 'YYYY-MM-DD') + interval '1 month')::date + (cd.remind_from_day - 1)
                   from public.client_doc_types cd where cd.client_id = p_client and cd.doc_type_id = p_doc_type and cd.remind_from_day is not null), true)
$$;
revoke execute on function public.app_may_remind(uuid, uuid, text) from public, anon;
grant execute on function public.app_may_remind(uuid, uuid, text) to authenticated, service_role;

-- Keď sa pravidlo z príručky odstráni, zruší sa aj nastavenie, ktoré z neho vzniklo.
create or replace function public.app_rule_removed() returns trigger language plpgsql set search_path = public as $$
begin
  update public.client_doc_types set remind_from_day = null, remind_rule_id = null where remind_rule_id = old.id;
  return old;
end $$;
revoke execute on function public.app_rule_removed() from public, anon;
drop trigger if exists handbook_removed on public.handbook;
create trigger handbook_removed before delete on public.handbook for each row execute function public.app_rule_removed();

create or replace function public.prepare_reminders(p_office uuid, p_period text, p_now boolean default false, p_client uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare
  o public.offices; c record; v_list text; v_sent int; v_last timestamptz; v_n int := 0; v_deadline date; v_status text;
begin
  if not (public.app_is_member(p_office) or auth.role() = 'service_role') then raise exception 'Bez prístupu'; end if;
  select * into o from public.offices where id = p_office;
  v_deadline := public.app_deadline(p_period, o.deadline_day);
  if not p_now and (o.reminder_mode = 'vypnute' or current_date < v_deadline - o.reminder_start_days) then return 0; end if;
  for c in
    select cl.* from public.clients cl
    where cl.office_id = p_office and cl.active and cl.email <> '' and (p_client is null or cl.id = p_client)
      and (p_now or cl.reminders_paused_until is null or cl.reminders_paused_until <= current_date)
      and exists (select 1 from public.requirements r where r.client_id = cl.id and r.period = p_period and r.status in ('chyba','vratene')
                    and not public.app_awaits_confirm(r.client_id, r.doc_type_id, r.period)
                    and (p_now or public.app_may_remind(r.client_id, r.doc_type_id, r.period)))
  loop
    if exists (select 1 from public.reminders r where r.client_id = c.id and r.period = p_period and r.status in ('koncept','schvalena')) then continue; end if;
    select count(*), max(sent_at) into v_sent, v_last from public.reminders r where r.client_id = c.id and r.period = p_period and r.status = 'odoslana';
    if v_sent >= o.reminder_max then continue; end if;
    if v_last is not null and v_last > now() - make_interval(days => o.reminder_gap_days) then continue; end if;
    select string_agg('– ' || lower(d.label) || case when r.status = 'vratene' then ' (oprava: ' || r.return_reason || ')' else '' end, E'\n' order by d.position)
      into v_list
      from public.requirements r join public.doc_types d on d.id = r.doc_type_id
      where r.client_id = c.id and r.period = p_period and r.status in ('chyba','vratene')
        and not public.app_awaits_confirm(r.client_id, r.doc_type_id, r.period)
                    and (p_now or public.app_may_remind(r.client_id, r.doc_type_id, r.period));
    v_status := case when o.reminder_mode = 'automaticky' and not p_now then 'schvalena' else 'koncept' end;
    insert into public.reminders(office_id, client_id, period, to_email, subject, body, stage, status, approved_at)
    values (p_office, c.id, p_period, c.email,
      replace(replace(o.subject_tpl,'{obdobie}',public.app_period_label(p_period)),'{klient}',c.name),
      replace(replace(replace(replace(replace(o.body_tpl,
        '{obdobie}',public.app_period_label(p_period)),
        '{klient}',c.name),
        '{zoznam}',coalesce(v_list,'')),
        '{termin}',to_char(v_deadline,'FMDD. FMMM. YYYY')),
        '{podpis}',o.signature),
      v_sent + 1, v_status, case when v_status = 'schvalena' then now() end);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
