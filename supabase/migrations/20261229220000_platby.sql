-- Skutočná úplnosť: platby z bankového výpisu sa porovnajú s doručenými faktúrami.
-- Prvá faktúra už neodškrtne celý podklad. Prijaté a vydané faktúry sú „čiastočne“, kým ich nepotvrdí overený výpis alebo človek.

alter table public.requirements drop constraint if exists requirements_status_check;
alter table public.requirements add constraint requirements_status_check check (status in ('chyba','ciastocne','prijate','vratene','netreba'));
-- stav nastavil človek: robot ho sám nemení
alter table public.requirements add column if not exists manual boolean not null default false;
update public.requirements r set manual = true from public.doc_types d
  where d.id = r.doc_type_id and d.key in ('pf','vf') and r.status = 'prijate';

-- údaje prečítané z dokladu: faktúra {suma, cislo, vs, dodavatel, …}, výpis {vypis: {precitany, overeny, od, do, …}}
alter table public.inbox add column if not exists data jsonb;
alter table public.inbox add column if not exists data_tries int not null default 0;

-- text urgencie, ako ho pripravil LessChase: kým ho človek neupraví, drží sa aktuálneho stavu
alter table public.reminders add column if not exists auto_body text not null default '';
alter table public.reminders add column if not exists forced boolean not null default false;

create table public.bank_payments (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  period text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  inbox_id uuid not null references public.inbox(id) on delete cascade,   -- výpis
  day date not null,
  amount numeric(14,2) not null,                                          -- záporná = odišla z účtu
  currency text not null default 'EUR',
  party text not null default '',
  iban text not null default '',
  vs text not null default '',
  note text not null default '',
  status text not null default 'chyba' check (status in ('chyba','na_kontrolu','sparovane','netreba')),
  doc_id uuid references public.inbox(id) on delete set null,             -- faktúra
  reason text not null default '',
  decided_by text not null default 'robot' check (decided_by in ('robot','clovek')),
  remember boolean not null default false,                                -- „pri tomto príjemcovi faktúru netreba nikdy“
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index bank_payments_client on public.bank_payments(client_id, period);
create index bank_payments_office on public.bank_payments(office_id, period);
create index bank_payments_inbox on public.bank_payments(inbox_id);
create index bank_payments_doc on public.bank_payments(doc_id) where doc_id is not null;
create trigger bank_payments_touch before update on public.bank_payments for each row execute function public.app_touch();
alter table public.bank_payments enable row level security;
create policy bank_payments_all on public.bank_payments for all to authenticated
  using (public.app_is_member(office_id)) with check (public.app_is_member(office_id));
revoke all on public.bank_payments from anon;
grant select, insert, update, delete on public.bank_payments to authenticated, service_role;

-- ---------- Stav prijatých a vydaných faktúr podľa výpisu ----------
create or replace function public.refresh_completeness(p_client uuid, p_period text) returns void
language plpgsql security invoker set search_path = public as $$
declare r record; v_ok boolean; v_docs int; v_open int; v_new text;
        v_first date := to_date(p_period || '-01','YYYY-MM-DD');
        v_last date := (to_date(p_period || '-01','YYYY-MM-DD') + interval '1 month')::date - 1;
begin
  -- výpis musí byť prečítaný, musia sedieť zostatky a musí pokrývať celý mesiac
  select count(*) > 0 and coalesce(bool_and(coalesce((i.data->'vypis'->>'overeny')::boolean, false)), false)
         and coalesce(min((i.data->'vypis'->>'od')::date), v_first) <= v_first + 3
         and coalesce(max((i.data->'vypis'->>'do')::date), v_last) >= v_last - 3
    into v_ok
    from public.inbox i join public.doc_types d on d.id = i.doc_type_id
    where i.client_id = p_client and i.period = p_period and d.key = 'bv' and i.kind = 'doklad' and i.status in ('priradene','potvrdene');
  for r in select q.*, d.key, d.label from public.requirements q join public.doc_types d on d.id = q.doc_type_id
           where q.client_id = p_client and q.period = p_period and d.key in ('pf','vf') and not q.manual and q.status in ('chyba','ciastocne','prijate')
  loop
    select count(*) into v_docs from public.inbox i where i.client_id = p_client and i.period = p_period and i.doc_type_id = r.doc_type_id
      and i.kind = 'doklad' and i.status in ('priradene','potvrdene');
    select count(*) into v_open from public.bank_payments b where b.client_id = p_client and b.period = p_period
      and b.status in ('chyba','na_kontrolu') and (b.amount < 0) = (r.key = 'pf');
    v_new := case when v_docs = 0 then 'chyba' when v_ok and v_open = 0 then 'prijate' else 'ciastocne' end;
    if v_new <> r.status then
      update public.requirements set status = v_new where id = r.id;
      if v_new = 'prijate' then
        insert into public.events(office_id, client_id, period, kind, text, actor)
        values (r.office_id, p_client, p_period, 'stav', r.label || ': kompletné, každá platba z výpisu má faktúru', null);
      end if;
    end if;
  end loop;
  -- otázka k platbám sa zavrie, keď už niet čo rozhodnúť
  update public.questions q set status = 'zodpovedana', answer = 'Vybavené v Platbách', answered_at = now()
    where q.client_id = p_client and q.kind = 'ine' and q.status = 'otvorena'
      and exists (select 1 from public.bank_payments b where b.inbox_id = q.inbox_id and b.period = p_period)
      and not exists (select 1 from public.bank_payments b where b.inbox_id = q.inbox_id and b.status = 'na_kontrolu');
end $$;

-- Zapíše prijatie dokladu. Volá ho robot aj potvrdenie v aplikácii.
create or replace function public.accept_doc(p_client uuid, p_doc_type uuid, p_period text) returns void
language plpgsql security invoker set search_path = public as $$
declare v_office uuid; v_multi boolean;
begin
  select office_id into v_office from public.clients where id = p_client;
  if v_office is null then raise exception 'Klient neexistuje'; end if;
  select key in ('pf','vf') into v_multi from public.doc_types where id = p_doc_type;
  insert into public.requirements(office_id, client_id, doc_type_id, period, status, received_at)
  values (v_office, p_client, p_doc_type, p_period, case when v_multi then 'ciastocne' else 'prijate' end, now())
  on conflict (client_id, period, doc_type_id) do update set
    status = case when v_multi and not (public.requirements.status = 'prijate') then 'ciastocne' else 'prijate' end,
    manual = v_multi and public.requirements.status = 'prijate' and public.requirements.manual,
    received_at = coalesce(public.requirements.received_at, now()), return_reason = '';
  perform public.refresh_completeness(p_client, p_period);
end $$;

create or replace function public.set_requirement(p_client uuid, p_doc_type uuid, p_period text, p_status text, p_reason text default '') returns void
language plpgsql security invoker set search_path = public as $$
declare v_office uuid; v_label text; v_old text;
begin
  select office_id into v_office from public.clients where id = p_client;
  if v_office is null then raise exception 'Klient neexistuje'; end if;
  select label into v_label from public.doc_types where id = p_doc_type;
  select status into v_old from public.requirements where client_id = p_client and doc_type_id = p_doc_type and period = p_period;
  insert into public.requirements(office_id, client_id, doc_type_id, period, status, received_at, return_reason, manual)
  values (v_office, p_client, p_doc_type, p_period, p_status, case when p_status='prijate' then now() end, case when p_status='vratene' then p_reason else '' end, true)
  on conflict (client_id, period, doc_type_id) do update
    set status = excluded.status, manual = true,
        received_at = case when excluded.status='prijate' then coalesce(public.requirements.received_at, now()) else public.requirements.received_at end,
        return_reason = excluded.return_reason;
  insert into public.events(office_id, client_id, period, kind, text)
  values (v_office, p_client, p_period, 'stav', v_label || ': ' ||
    case p_status when 'prijate' then 'prijaté' when 'chyba' then 'chýba' when 'ciastocne' then 'čiastočne' when 'netreba' then 'tento mesiac netreba' else 'vrátené – ' || p_reason end
    || coalesce(' (predtým ' || case v_old when 'prijate' then 'prijaté' when 'chyba' then 'chýba' when 'ciastocne' then 'čiastočne' when 'netreba' then 'netreba' when 'vratene' then 'vrátené' end || ')',''));
end $$;

create or replace function public.confirm_inbox(p_id uuid, p_client uuid, p_doc_type uuid, p_period text) returns void
language plpgsql security invoker set search_path = public as $$
declare v public.inbox; v_label text;
begin
  select * into v from public.inbox where id = p_id;
  if v.id is null then raise exception 'Doklad neexistuje'; end if;
  update public.inbox set status = 'potvrdene', client_id = p_client, doc_type_id = p_doc_type, period = p_period, processed = true where id = p_id;
  perform public.accept_doc(p_client, p_doc_type, p_period);
  select label into v_label from public.doc_types where id = p_doc_type;
  insert into public.events(office_id, client_id, period, kind, text)
  values (v.office_id, p_client, p_period, 'doklad', v_label || ' potvrdené: ' || coalesce(nullif(v.subject,''), 'doklad') ||
    case when v.from_email <> '' then ' (' || v.from_email || ')' else '' end);
  -- zapamätať si odosielateľa pri klientovi
  if v.from_email <> '' and v.source = 'email' then
    update public.clients c set sender_emails = trim(both ', ' from c.sender_emails || ', ' || lower(v.from_email))
    where c.id = p_client and lower(c.email) <> lower(v.from_email)
      and position(lower(v.from_email) in lower(c.sender_emails)) = 0;
  end if;
end $$;

create or replace function public.return_inbox(p_id uuid, p_client uuid, p_doc_type uuid, p_period text, p_reason text) returns void
language plpgsql security invoker set search_path = public as $$
declare v public.inbox; v_label text;
begin
  if length(trim(coalesce(p_reason,''))) = 0 then raise exception 'Napíšte dôvod vrátenia'; end if;
  select * into v from public.inbox where id = p_id;
  update public.inbox set status = 'vratene', client_id = p_client, doc_type_id = p_doc_type, period = p_period, return_reason = p_reason, processed = true where id = p_id;
  insert into public.requirements(office_id, client_id, doc_type_id, period, status, return_reason)
  values (v.office_id, p_client, p_doc_type, p_period, 'vratene', p_reason)
  on conflict (client_id, period, doc_type_id) do update set status = 'vratene', return_reason = p_reason, manual = false;
  select label into v_label from public.doc_types where id = p_doc_type;
  insert into public.events(office_id, client_id, period, kind, text)
  values (v.office_id, p_client, p_period, 'vratenie', v_label || ' vrátené: ' || p_reason);
end $$;

-- Vráti jeden doklad späť na potvrdenie. Podklad ostane prijatý, ak k nemu prišli aj iné doklady.
create or replace function public.undo_inbox(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare v public.inbox;
begin
  select * into v from public.inbox where id = p_id;
  if v.id is null then raise exception 'Doklad neexistuje'; end if;
  update public.inbox set status = 'na_potvrdenie', return_reason = '' where id = p_id;
  if v.status in ('priradene','potvrdene','vratene') and v.client_id is not null and v.doc_type_id is not null and v.period is not null then
    if not exists (select 1 from public.inbox i where i.client_id = v.client_id and i.doc_type_id = v.doc_type_id and i.period = v.period
                   and i.id <> p_id and i.kind = 'doklad' and i.status in ('priradene','potvrdene')) then
      update public.requirements set status = 'chyba', manual = false, return_reason = ''
        where client_id = v.client_id and doc_type_id = v.doc_type_id and period = v.period;
    elsif v.status = 'vratene' then
      perform public.accept_doc(v.client_id, v.doc_type_id, v.period);
    end if;
    insert into public.events(office_id, client_id, period, kind, text)
    values (v.office_id, v.client_id, v.period, 'doklad', 'Doklad vrátený na potvrdenie: ' || coalesce(nullif(v.subject,''), 'doklad'));
    perform public.refresh_completeness(v.client_id, v.period);
  end if;
end $$;

-- ---------- Keď sa zmení zaradenie dokladu, platby sa prispôsobia ----------
create or replace function public.app_inbox_payments() returns trigger language plpgsql security definer set search_path = public as $$
declare v_was boolean := old.status in ('priradene','potvrdene'); v_is boolean := new.status in ('priradene','potvrdene');
        v_bv boolean := exists (select 1 from public.doc_types where id = new.doc_type_id and key = 'bv');
begin
  if exists (select 1 from public.bank_payments where inbox_id = new.id) then
    if not (v_is and v_bv) then
      delete from public.bank_payments where inbox_id = new.id;
      -- ten istý výpis mohol prísť dvakrát: ostatné výpisy klienta sa prečítajú znova
      update public.inbox i set data = null, data_tries = 0 where i.id = new.id or (i.client_id = old.client_id and i.period = old.period
        and i.status in ('priradene','potvrdene') and i.doc_type_id in (select id from public.doc_types where key = 'bv' and office_id = new.office_id));
    elsif new.client_id is distinct from old.client_id then
      update public.bank_payments set client_id = new.client_id, period = new.period, status = 'chyba', doc_id = null, reason = '', decided_by = 'robot', remember = false
        where inbox_id = new.id;
    elsif new.period is distinct from old.period then
      update public.bank_payments set period = new.period where inbox_id = new.id;
    end if;
  elsif new.doc_type_id is distinct from old.doc_type_id and old.data is not null
        and (v_bv or exists (select 1 from public.doc_types where id = old.doc_type_id and key = 'bv')) then
    update public.inbox set data = null, data_tries = 0 where id = new.id;  -- iný typ dokladu sa číta inak
  end if;
  if (v_was and not v_is) or new.client_id is distinct from old.client_id then
    update public.bank_payments set status = 'chyba', doc_id = null, reason = '', decided_by = 'robot' where doc_id = new.id;
  end if;
  if old.client_id is not null and old.period is not null and (old.client_id, old.period) is distinct from (new.client_id, new.period) then
    perform public.refresh_completeness(old.client_id, old.period);
  end if;
  if new.client_id is not null and new.period is not null then perform public.refresh_completeness(new.client_id, new.period); end if;
  return new;
end $$;
drop trigger if exists inbox_payments on public.inbox;
create trigger inbox_payments after update of status, client_id, doc_type_id, period on public.inbox for each row
  when ((old.status, old.client_id, old.doc_type_id, old.period) is distinct from (new.status, new.client_id, new.doc_type_id, new.period))
  execute function public.app_inbox_payments();

-- ---------- Rozhodnutie kancelárie o platbe ----------
-- p_status: sparovane (p_doc = faktúra, alebo null = faktúru máme inak), netreba, chyba (urgovať), robot (vrátiť na automatické posúdenie)
create or replace function public.decide_payment(p_id uuid, p_status text, p_doc uuid default null, p_remember boolean default false) returns void
language plpgsql security invoker set search_path = public as $$
declare b public.bank_payments; r record;
begin
  select * into b from public.bank_payments where id = p_id;
  if b.id is null then raise exception 'Platba neexistuje'; end if;
  if p_status not in ('sparovane','netreba','chyba','robot') then raise exception 'Neplatný stav'; end if;
  if p_doc is not null and not exists (select 1 from public.inbox where id = p_doc and client_id = b.client_id) then
    raise exception 'Doklad nepatrí tomuto klientovi';
  end if;
  update public.bank_payments set status = case when p_status = 'robot' then 'na_kontrolu' else p_status end,
    doc_id = case when p_status = 'sparovane' then p_doc end, remember = p_status = 'netreba' and p_remember,
    decided_by = case when p_status = 'robot' then 'robot' else 'clovek' end,
    reason = case p_status when 'robot' then 'LessChase platbu znova posúdi pri najbližšej kontrole.' when 'netreba' then 'Rozhodla kancelária: faktúru netreba.'
      when 'chyba' then 'Rozhodla kancelária: faktúra chýba.' else 'Rozhodla kancelária: faktúru máme.' end
    where id = p_id;
  if p_status = 'netreba' and p_remember then
    update public.bank_payments x set status = 'netreba', doc_id = null, reason = 'Podľa vášho rozhodnutia pri tomto príjemcovi.'
      where x.client_id = b.client_id and x.decided_by = 'robot' and x.status in ('chyba','na_kontrolu') and (x.amount < 0) = (b.amount < 0)
        and ((b.iban <> '' and x.iban = b.iban) or (b.party <> '' and lower(x.party) = lower(b.party)));
  end if;
  insert into public.events(office_id, client_id, period, kind, text)
  values (b.office_id, b.client_id, b.period, 'platba', public.app_payment_text(b) || ': ' ||
    case p_status when 'sparovane' then 'faktúra je' when 'netreba' then 'faktúru netreba' || case when p_remember then ' (platí aj nabudúce)' else '' end
      when 'chyba' then 'faktúra chýba' else 'na nové posúdenie' end);
  for r in select distinct period from public.bank_payments where client_id = b.client_id loop
    perform public.refresh_completeness(b.client_id, r.period);
  end loop;
end $$;

-- ---------- Urgencie s presným zoznamom platieb ----------
create or replace function public.app_payment_text(b public.bank_payments) returns text
language sql immutable set search_path = public as $$
  select to_char(b.day, 'FMDD. FMMM. YYYY') || ', ' || translate(to_char(abs(b.amount), 'FM999,999,999,990.00'), ',.', ' ,') || ' ' ||
         case when b.currency = 'EUR' then '€' else b.currency end ||
         coalesce(', ' || nullif(left(coalesce(nullif(b.party, ''), b.note), 60), ''), '') || case when b.vs <> '' then ', VS ' || b.vs else '' end
$$;

-- Jeden riadok zoznamu v urgencii, alebo null, keď sa o podklad neurguje.
create or replace function public.app_missing_text(p_req uuid, p_now boolean) returns text
language plpgsql stable set search_path = public as $$
declare r record; v_n int; v_list text; v_out text;
begin
  select q.*, d.key, d.label into r from public.requirements q join public.doc_types d on d.id = q.doc_type_id where q.id = p_req;
  if r.status not in ('chyba','ciastocne','vratene') or public.app_awaits_confirm(r.client_id, r.doc_type_id, r.period)
     or not (p_now or public.app_may_remind(r.client_id, r.doc_type_id, r.period)) then return null; end if;
  if r.key in ('pf','vf') then
    select count(*), string_agg('   • ' || t, E'\n' order by day, t) filter (where n <= 20) into v_n, v_list from (
      select b.day, public.app_payment_text(b) as t, row_number() over (order by b.day, b.id) as n from public.bank_payments b
      where b.client_id = r.client_id and b.period = r.period and b.status = 'chyba' and (b.amount < 0) = (r.key = 'pf')) x;
  end if;
  if r.status = 'vratene' then v_out := '– ' || lower(r.label) || ' (oprava: ' || r.return_reason || ')';
  elsif r.status = 'chyba' and coalesce(v_n, 0) = 0 then return '– ' || lower(r.label);
  elsif r.status = 'ciastocne' and coalesce(v_n, 0) = 0 then return null;
  end if;
  if coalesce(v_n, 0) > 0 then
    v_out := coalesce(v_out || E'\n', '') || '– ' || lower(r.label) || case when r.key = 'pf' then ' k platbám z účtu:' else ' k prijatým platbám na účet:' end
      || E'\n' || v_list || case when v_n > 20 then E'\n   • a ďalšie platby (' || (v_n - 20) || ')' else '' end;
  end if;
  return v_out;
end $$;

create or replace function public.app_missing_list(p_client uuid, p_period text, p_now boolean) returns text
language sql stable set search_path = public as $$
  select string_agg(public.app_missing_text(r.id, p_now), E'\n' order by d.position)
  from public.requirements r join public.doc_types d on d.id = r.doc_type_id where r.client_id = p_client and r.period = p_period
$$;

create or replace function public.app_reminder_body(o public.offices, p_client text, p_period text, p_list text) returns text
language sql stable set search_path = public as $$
  select replace(replace(replace(replace(replace(o.body_tpl, '{obdobie}', public.app_period_label(p_period)), '{klient}', p_client),
    '{zoznam}', p_list), '{termin}', to_char(public.app_deadline(p_period, o.deadline_day), 'FMDD. FMMM. YYYY')), '{podpis}', o.signature)
$$;

create or replace function public.prepare_reminders(p_office uuid, p_period text, p_now boolean default false, p_client uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare
  o public.offices; c record; v_list text; v_sent int; v_last timestamptz; v_n int := 0; v_deadline date; v_status text; v_body text;
begin
  if not (public.app_is_member(p_office) or auth.role() = 'service_role') then raise exception 'Bez prístupu'; end if;
  select * into o from public.offices where id = p_office;
  v_deadline := public.app_deadline(p_period, o.deadline_day);
  if not p_now and (o.reminder_mode = 'vypnute' or current_date < v_deadline - o.reminder_start_days) then return 0; end if;
  for c in
    select cl.* from public.clients cl
    where cl.office_id = p_office and cl.active and cl.email <> '' and (p_client is null or cl.id = p_client)
      and (p_now or cl.reminders_paused_until is null or cl.reminders_paused_until <= current_date)
  loop
    if exists (select 1 from public.reminders r where r.client_id = c.id and r.period = p_period and r.status in ('koncept','schvalena')) then continue; end if;
    select count(*), max(sent_at) into v_sent, v_last from public.reminders r where r.client_id = c.id and r.period = p_period and r.status = 'odoslana';
    if v_sent >= o.reminder_max then continue; end if;
    if v_last is not null and v_last > now() - make_interval(days => o.reminder_gap_days) then continue; end if;
    v_list := public.app_missing_list(c.id, p_period, p_now);
    if v_list is null then continue; end if;
    v_status := case when o.reminder_mode = 'automaticky' and not p_now then 'schvalena' else 'koncept' end;
    v_body := public.app_reminder_body(o, c.name, p_period, v_list);
    insert into public.reminders(office_id, client_id, period, to_email, subject, body, auto_body, forced, stage, status, approved_at)
    values (p_office, c.id, p_period, c.email,
      replace(replace(o.subject_tpl,'{obdobie}',public.app_period_label(p_period)),'{klient}',c.name),
      v_body, v_body, p_now, v_sent + 1, v_status, case when v_status = 'schvalena' then now() end);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Neodoslané urgencie, ktoré človek neupravil, sa pred odoslaním zosúladia so skutočnosťou. Keď už nič nechýba, zrušia sa.
create or replace function public.refresh_drafts(p_office uuid) returns int
language plpgsql security definer set search_path = public as $$
declare o public.offices; r record; v_list text; v_body text; v_n int := 0;
begin
  if not (public.app_is_member(p_office) or auth.role() = 'service_role') then raise exception 'Bez prístupu'; end if;
  select * into o from public.offices where id = p_office;
  for r in select x.*, c.name from public.reminders x join public.clients c on c.id = x.client_id
           where x.office_id = p_office and x.status in ('koncept','schvalena') and x.auto_body <> '' and x.body = x.auto_body
  loop
    v_list := public.app_missing_list(r.client_id, r.period, r.forced);
    if v_list is null then
      update public.reminders set status = 'zrusena' where id = r.id;
      v_n := v_n + 1;
    else
      v_body := public.app_reminder_body(o, r.name, r.period, v_list);
      if v_body <> r.body then update public.reminders set body = v_body, auto_body = v_body where id = r.id; v_n := v_n + 1; end if;
    end if;
  end loop;
  return v_n;
end $$;

revoke execute on function public.refresh_completeness(uuid, text), public.accept_doc(uuid, uuid, text), public.undo_inbox(uuid), public.app_inbox_payments(),
  public.decide_payment(uuid, text, uuid, boolean), public.app_payment_text(public.bank_payments), public.app_missing_text(uuid, boolean),
  public.app_missing_list(uuid, text, boolean), public.app_reminder_body(public.offices, text, text, text), public.refresh_drafts(uuid) from public, anon;
grant execute on function public.refresh_completeness(uuid, text), public.accept_doc(uuid, uuid, text), public.undo_inbox(uuid),
  public.decide_payment(uuid, text, uuid, boolean), public.app_payment_text(public.bank_payments), public.app_missing_text(uuid, boolean),
  public.app_missing_list(uuid, text, boolean), public.refresh_drafts(uuid) to authenticated, service_role;

-- ---------- Ukážkové platby k ukážkovým klientom ----------
create or replace function public.seed_demo_payments(p_office uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_cl uuid; v_bv uuid; v_pf uuid; v_vf uuid; v_st uuid; per text; m date; f record; v_doc uuid;
begin
  if not public.app_is_member(p_office) then raise exception 'Bez prístupu'; end if;
  if not exists (select 1 from public.offices where id = p_office and is_demo) or exists (select 1 from public.bank_payments where office_id = p_office) then return 0; end if;
  per := to_char(date_trunc('month', current_date) - interval '1 month', 'YYYY-MM');
  m := to_date(per || '-01', 'YYYY-MM-DD');
  select id into v_cl from public.clients where office_id = p_office and name = 'AutoServis Hron s.r.o.' and note = 'Ukážkový klient';
  if v_cl is null then return 0; end if;
  select id into v_bv from public.doc_types where office_id = p_office and key = 'bv';
  select id into v_pf from public.doc_types where office_id = p_office and key = 'pf';
  select id into v_vf from public.doc_types where office_id = p_office and key = 'vf';
  insert into public.inbox(office_id, source, from_email, from_name, subject, received_at, status, client_id, doc_type_id, period, confidence, reason, processed, data)
  values (p_office, 'email', 'faktury@autoservishron.sk', 'Marek Hronec', 'Výpis z účtu', now() - interval '1 day', 'priradene', v_cl, v_bv, per, 95,
    'Odosielateľ patrí klientovi.', true, jsonb_build_object('vypis', jsonb_build_object('precitany', true, 'overeny', true, 'od', m, 'do', (m + interval '1 month')::date - 1, 'pohyby', 9)))
  returning id into v_st;
  for f in select * from (values
    (2, -412.80, 'AutoDiely Centrum s.r.o.', '20260418', 'pf'), (4, -84.50, 'Orange Slovensko, a.s.', '2026117', ''), (6, -1284.60, 'AutoDiely Centrum s.r.o.', '20260431', 'pf'),
    (9, -236.40, 'Pneu Štefánik s.r.o.', '7741', ''), (12, 1860.00, 'Taxi Senec s.r.o.', '26045', 'vf'), (15, -940.00, 'Sociálna poisťovňa', '4634567200', 'n'),
    (19, -58.90, 'Slovnaft, a.s.', '', 'k'), (23, 640.00, 'Stavby Javor s.r.o.', '26049', 'vf'), (27, -7.00, 'Poplatok za vedenie účtu', '', 'n')) as t(d, amt, who, sym, kind)
  loop
    v_doc := null;
    if f.kind in ('pf','vf','k') then
      insert into public.inbox(office_id, source, from_email, from_name, subject, received_at, status, client_id, doc_type_id, period, confidence, reason, processed, data)
      values (p_office, 'email', 'faktury@autoservishron.sk', 'Marek Hronec', case when f.kind = 'k' then 'Doklad za palivo' else 'Faktúra ' || f.sym end, now() - interval '2 days', 'priradene', v_cl,
        case when f.kind = 'vf' then v_vf else v_pf end, per, 95, 'Odosielateľ patrí klientovi.', true,
        jsonb_build_object('suma', abs(f.amt)::text, 'cislo', f.sym, 'vs', f.sym, 'dodavatel', case when f.kind = 'k' then 'Čerpacia stanica' when f.amt < 0 then f.who else '' end, 'odberatel', case when f.amt > 0 then f.who else '' end, 'iban', '', 'datum', m + f.d - 2))
      returning id into v_doc;
    end if;
    insert into public.bank_payments(office_id, client_id, period, inbox_id, day, amount, party, vs, status, doc_id, reason)
    values (p_office, v_cl, per, v_st, m + f.d - 1, f.amt, f.who, f.sym,
      case f.kind when 'n' then 'netreba' when 'k' then 'na_kontrolu' when '' then 'chyba' else 'sparovane' end, v_doc,
      case f.kind when 'n' then case when f.amt = -7 then 'Bankový poplatok alebo úrok.' else 'Dane a odvody.' end when 'k' then 'Suma sedí, variabilný symbol alebo názov nie.'
        when '' then '' else 'Sedí suma a variabilný symbol, účet alebo názov.' end);
  end loop;
  update public.requirements set status = 'ciastocne', manual = false where client_id = v_cl and period = per and doc_type_id = v_pf;
  perform public.refresh_completeness(v_cl, per);
  return 9;
end $$;
revoke execute on function public.seed_demo_payments(uuid) from public, anon;
grant execute on function public.seed_demo_payments(uuid) to authenticated;
