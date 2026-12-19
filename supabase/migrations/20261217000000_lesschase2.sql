-- LessChase 2 – AI zamestnanec: rozhovor, otázky správcovi, pracovná príručka, pozastavenie urgencií.

-- ---------- Pracovná príručka firmy (čo sa LessChase naučil) ----------
create table public.handbook (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  text text not null check (length(trim(text)) > 0),
  source text not null default 'rucne' check (source in ('rucne','rozhovor','odpoved','nasadenie')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index handbook_office on public.handbook(office_id, created_at);

-- ---------- Rozhovor s LessChase ----------
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  actions jsonb not null default '[]'::jsonb,
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index chat_office on public.chat_messages(office_id, created_at desc);

-- ---------- Otázky správcovi (keď si LessChase nie je istý) ----------
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  inbox_id uuid references public.inbox(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  kind text not null default 'doklad' check (kind in ('doklad','sprava','ine')),
  text text not null,
  options jsonb not null default '[]'::jsonb,
  status text not null default 'otvorena' check (status in ('otvorena','zodpovedana','zrusena')),
  answer text not null default '',
  answered_by uuid,
  answered_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now()
);
create index questions_office on public.questions(office_id, status, created_at desc);
create unique index questions_inbox_open on public.questions(inbox_id) where status = 'otvorena';

-- ---------- Nové stĺpce ----------
alter table public.offices add column if not exists notify_email text not null default '';
alter table public.offices add column if not exists notify_questions boolean not null default true;
alter table public.offices alter column ai_enabled set default true;
update public.offices set ai_enabled = true where not ai_enabled;

alter table public.clients add column if not exists reminders_paused_until date;
alter table public.inbox add column if not exists kind text not null default 'doklad';
do $$ begin
  alter table public.inbox add constraint inbox_kind_chk check (kind in ('doklad','sprava'));
exception when duplicate_object then null; end $$;

revoke update on public.offices from authenticated;
grant update (name, ico, email, phone, signature, deadline_day, reminder_mode, reminder_start_days, reminder_gap_days, reminder_max, send_hour,
  auto_threshold, ai_enabled, subject_tpl, body_tpl, is_demo, notify_email, notify_questions) on public.offices to authenticated;

-- ---------- Row Level Security ----------
alter table public.handbook enable row level security;
alter table public.chat_messages enable row level security;
alter table public.questions enable row level security;
create policy handbook_all on public.handbook for all to authenticated using (public.app_is_member(office_id)) with check (public.app_is_member(office_id));
create policy chat_sel on public.chat_messages for select to authenticated using (public.app_is_member(office_id));
create policy chat_ins on public.chat_messages for insert to authenticated with check (public.app_is_member(office_id));
create policy chat_del on public.chat_messages for delete to authenticated using (public.app_is_member(office_id));
create policy questions_all on public.questions for all to authenticated using (public.app_is_member(office_id)) with check (public.app_is_member(office_id));
grant select, insert, update, delete on public.handbook, public.questions to authenticated;
grant select, insert, delete on public.chat_messages to authenticated;
grant select, insert, update, delete on public.handbook, public.questions, public.chat_messages to service_role;

-- ---------- Urgencie: rešpektovať pozastavenie pri klientovi ----------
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
      and exists (select 1 from public.requirements r where r.client_id = cl.id and r.period = p_period and r.status in ('chyba','vratene'))
  loop
    if exists (select 1 from public.reminders r where r.client_id = c.id and r.period = p_period and r.status in ('koncept','schvalena')) then continue; end if;
    select count(*), max(sent_at) into v_sent, v_last from public.reminders r where r.client_id = c.id and r.period = p_period and r.status = 'odoslana';
    if v_sent >= o.reminder_max then continue; end if;
    if v_last is not null and v_last > now() - make_interval(days => o.reminder_gap_days) then continue; end if;
    select string_agg('– ' || lower(d.label) || case when r.status = 'vratene' then ' (oprava: ' || r.return_reason || ')' else '' end, E'\n' order by d.position)
      into v_list
      from public.requirements r join public.doc_types d on d.id = r.doc_type_id
      where r.client_id = c.id and r.period = p_period and r.status in ('chyba','vratene');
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

-- ---------- Pozastaviť / obnoviť urgencie klienta ----------
create or replace function public.pause_reminders(p_client uuid, p_until date, p_reason text default '') returns void
language plpgsql security invoker set search_path = public as $$
declare v public.clients;
begin
  select * into v from public.clients where id = p_client;
  if v.id is null then raise exception 'Klient neexistuje'; end if;
  update public.clients set reminders_paused_until = p_until where id = p_client;
  -- koncepty, ktoré by inak odišli, sa zrušia
  if p_until is not null and p_until > current_date then
    update public.reminders set status = 'zrusena' where client_id = p_client and status in ('koncept','schvalena');
  end if;
  insert into public.events(office_id, client_id, kind, text)
  values (v.office_id, p_client, 'urgencia', case when p_until is null or p_until <= current_date then 'Urgencie obnovené'
    else 'Urgencie pozastavené do ' || to_char(p_until,'FMDD. FMMM. YYYY') end || coalesce(nullif(' – ' || p_reason, ' – '), ''));
end $$;

-- ---------- Odpoveď správcu na otázku ----------
-- p_choice = poradie možnosti (od 0). Možnosť: {"label": "...", "action": "confirm|ignore|open|remember|none",
--   "client_id", "doc_type_id", "period", "rule"}. Pri "confirm" sa doklad priradí, pri "remember" sa uloží pravidlo do príručky.
create or replace function public.answer_question(p_id uuid, p_choice int, p_note text default '') returns text
language plpgsql security invoker set search_path = public as $$
declare q public.questions; opt jsonb; act text; v_rule text;
begin
  select * into q from public.questions where id = p_id;
  if q.id is null then raise exception 'Otázka neexistuje'; end if;
  if q.status <> 'otvorena' then raise exception 'Otázka už bola zodpovedaná'; end if;
  opt := q.options -> p_choice;
  if opt is null then raise exception 'Neplatná možnosť'; end if;
  act := coalesce(opt->>'action', 'none');
  if act = 'confirm' then
    perform public.confirm_inbox(q.inbox_id, (opt->>'client_id')::uuid, (opt->>'doc_type_id')::uuid, opt->>'period');
  elsif act = 'ignore' and q.inbox_id is not null then
    update public.inbox set status = 'ignorovane', processed = true where id = q.inbox_id;
  end if;
  v_rule := nullif(trim(coalesce(opt->>'rule', '')), '');
  if v_rule is not null then
    insert into public.handbook(office_id, text, source) values (q.office_id, v_rule, 'odpoved');
  end if;
  if length(trim(coalesce(p_note,''))) > 0 then
    insert into public.handbook(office_id, text, source) values (q.office_id, trim(p_note), 'odpoved');
  end if;
  update public.questions set status = 'zodpovedana', answer = opt->>'label', answered_by = auth.uid(), answered_at = now() where id = p_id;
  return act;
end $$;

-- Ak správca vybaví doklad v Doručených sám, otvorená otázka k nemu sa zatvorí.
create or replace function public.app_close_question() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('potvrdene','vratene','ignorovane') and old.status is distinct from new.status then
    update public.questions set status = 'zodpovedana', answer = case when answer = '' then 'Vybavené v Doručených' else answer end,
      answered_at = coalesce(answered_at, now()) where inbox_id = new.id and status = 'otvorena';
  end if;
  return new;
end $$;
drop trigger if exists inbox_close_question on public.inbox;
create trigger inbox_close_question after update of status on public.inbox for each row execute function public.app_close_question();

revoke execute on function public.pause_reminders(uuid, date, text), public.answer_question(uuid, int, text), public.app_close_question() from public, anon;
grant execute on function public.pause_reminders(uuid, date, text), public.answer_question(uuid, int, text) to authenticated;
