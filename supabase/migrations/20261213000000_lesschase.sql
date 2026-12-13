-- LessChase – webová aplikácia, databáza (Supabase / PostgreSQL)
-- Spustiť raz na prázdnom projekte. Všetko je v schéme public, prístup chráni Row Level Security.

create extension if not exists pgcrypto;

-- ---------- Tabuľky ----------
create table public.offices (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  ico text not null default '',
  email text not null default '',
  phone text not null default '',
  signature text not null default '',
  deadline_day int not null default 15 check (deadline_day between 1 and 28),
  reminder_mode text not null default 'schvalit' check (reminder_mode in ('vypnute','schvalit','automaticky')),
  reminder_start_days int not null default 5 check (reminder_start_days between 0 and 28),
  reminder_gap_days int not null default 3 check (reminder_gap_days between 1 and 14),
  reminder_max int not null default 4 check (reminder_max between 1 and 10),
  send_hour int not null default 8 check (send_hour between 6 and 20),
  auto_threshold int not null default 90 check (auto_threshold between 50 and 100),
  ai_enabled boolean not null default false,
  ai_available boolean not null default false,
  subject_tpl text not null default 'Podklady za {obdobie} – {klient}',
  body_tpl text not null default E'Dobrý deň,\n\nna spracovanie účtovníctva za {obdobie} nám ešte chýba:\n{zoznam}\n\nTermín je {termin}. Doklady pošlite odpoveďou na tento e-mail, priradíme ich automaticky.\n\n{podpis}',
  is_demo boolean not null default false,
  last_reminder_run date,
  created_at timestamptz not null default now()
);

create table public.members (
  office_id uuid not null references public.offices(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','member')),
  full_name text not null default '',
  created_at timestamptz not null default now(),
  primary key (office_id, user_id)
);
create index members_user on public.members(user_id);

create table public.doc_types (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  key text not null,
  label text not null,
  short text not null,
  keywords text not null default '',
  position int not null default 0,
  default_required boolean not null default true,
  unique (office_id, key)
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  ico text not null default '',
  dic text not null default '',
  ic_dph text not null default '',
  vat_mode text not null default 'nie' check (vat_mode in ('nie','mesacne','stvrtrocne')),
  frequency text not null default 'mesacne' check (frequency in ('mesacne','stvrtrocne')),
  contact_name text not null default '',
  email text not null default '',
  sender_emails text not null default '',
  phone text not null default '',
  note text not null default '',
  active boolean not null default true,
  upload_token text not null unique default encode(gen_random_bytes(12),'hex'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index clients_office on public.clients(office_id);

create table public.client_doc_types (
  client_id uuid not null references public.clients(id) on delete cascade,
  doc_type_id uuid not null references public.doc_types(id) on delete cascade,
  office_id uuid not null references public.offices(id) on delete cascade,
  primary key (client_id, doc_type_id)
);

create table public.requirements (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  doc_type_id uuid not null references public.doc_types(id) on delete cascade,
  period text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status text not null default 'chyba' check (status in ('chyba','prijate','vratene','netreba')),
  received_at timestamptz,
  return_reason text not null default '',
  note text not null default '',
  updated_at timestamptz not null default now(),
  unique (client_id, period, doc_type_id),
  check (status <> 'vratene' or length(trim(return_reason)) > 0)
);
create index requirements_office_period on public.requirements(office_id, period);

create table public.inbox (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  source text not null default 'email' check (source in ('email','odkaz','rucne')),
  message_id text not null default '',
  from_email text not null default '',
  from_name text not null default '',
  subject text not null default '',
  excerpt text not null default '',
  received_at timestamptz not null default now(),
  status text not null default 'na_potvrdenie' check (status in ('na_potvrdenie','neznamy','priradene','potvrdene','vratene','ignorovane')),
  client_id uuid references public.clients(id) on delete set null,
  doc_type_id uuid references public.doc_types(id) on delete set null,
  period text check (period is null or period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  confidence int not null default 0,
  reason text not null default '',
  fields jsonb not null default '[]'::jsonb,
  processed boolean not null default false,
  return_reason text not null default '',
  created_at timestamptz not null default now()
);
create index inbox_office_status on public.inbox(office_id, status, received_at desc);
create unique index inbox_message on public.inbox(office_id, message_id) where message_id <> '';

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  inbox_id uuid not null references public.inbox(id) on delete cascade,
  filename text not null,
  mime text not null default '',
  size bigint not null default 0,
  storage_path text not null unique,
  created_at timestamptz not null default now()
);
create index attachments_inbox on public.attachments(inbox_id);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  period text not null,
  to_email text not null,
  subject text not null,
  body text not null,
  stage int not null default 1,
  status text not null default 'koncept' check (status in ('koncept','schvalena','odoslana','chyba','zrusena')),
  error text not null default '',
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  sent_at timestamptz
);
create index reminders_office on public.reminders(office_id, status, created_at desc);

create table public.events (
  id bigint generated always as identity primary key,
  office_id uuid not null references public.offices(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  period text,
  kind text not null,
  text text not null,
  actor uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index events_client on public.events(client_id, created_at desc);

create table public.mailbox (
  office_id uuid primary key references public.offices(id) on delete cascade,
  provider text not null default 'gmail',
  email text not null default '',
  imap_host text not null default 'imap.gmail.com',
  imap_port int not null default 993,
  imap_folder text not null default 'INBOX',
  smtp_host text not null default 'smtp.gmail.com',
  smtp_port int not null default 465,
  username text not null default '',
  enabled boolean not null default false,
  has_password boolean not null default false,
  last_uid bigint not null default 0,
  uid_validity bigint not null default 0,
  last_sync timestamptz,
  last_error text not null default '',
  updated_at timestamptz not null default now()
);

-- heslo k schránke: čítať ho vie len server (service role), nie prehliadač
create table public.mailbox_secret (
  office_id uuid primary key references public.offices(id) on delete cascade,
  password text not null
);

-- ---------- Pomocné funkcie ----------
create or replace function public.app_is_member(p_office uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where m.office_id = p_office and m.user_id = auth.uid());
$$;

create or replace function public.app_is_member_text(p_office text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where m.office_id::text = p_office and m.user_id = auth.uid());
$$;

create or replace function public.app_period_label(p text) returns text
language sql immutable as $$
  select (array['január','február','marec','apríl','máj','jún','júl','august','september','október','november','december'])[substr(p,6,2)::int]
         || ' ' || substr(p,1,4);
$$;

create or replace function public.app_deadline(p_period text, p_day int) returns date
language sql immutable as $$
  select (to_date(p_period || '-01','YYYY-MM-DD') + interval '1 month')::date + (p_day - 1);
$$;

create or replace function public.app_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger clients_touch before update on public.clients for each row execute function public.app_touch();
create trigger requirements_touch before update on public.requirements for each row execute function public.app_touch();
create trigger mailbox_touch before update on public.mailbox for each row execute function public.app_touch();

create or replace function public.app_events_readonly() returns trigger language plpgsql as $$
begin raise exception 'História je nemenná'; end $$;
create trigger events_no_update before update or delete on public.events for each row execute function public.app_events_readonly();

-- ---------- Row Level Security ----------
alter table public.offices enable row level security;
alter table public.members enable row level security;
alter table public.doc_types enable row level security;
alter table public.clients enable row level security;
alter table public.client_doc_types enable row level security;
alter table public.requirements enable row level security;
alter table public.inbox enable row level security;
alter table public.attachments enable row level security;
alter table public.reminders enable row level security;
alter table public.events enable row level security;
alter table public.mailbox enable row level security;
alter table public.mailbox_secret enable row level security;

create policy offices_sel on public.offices for select to authenticated using (public.app_is_member(id));
create policy offices_upd on public.offices for update to authenticated using (public.app_is_member(id)) with check (public.app_is_member(id));
create policy members_sel on public.members for select to authenticated using (public.app_is_member(office_id));
create policy members_upd on public.members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['doc_types','clients','client_doc_types','requirements','inbox','attachments','reminders','mailbox'] loop
    execute format('create policy %1$s_all on public.%1$s for all to authenticated using (public.app_is_member(office_id)) with check (public.app_is_member(office_id))', t);
  end loop;
end $$;
create policy events_sel on public.events for select to authenticated using (public.app_is_member(office_id));
create policy events_ins on public.events for insert to authenticated with check (public.app_is_member(office_id));
-- mailbox_secret: žiadna politika = prehliadač ho nečíta ani nezapisuje (len cez funkciu nižšie)

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on public.mailbox_secret from authenticated, anon;
revoke update on public.mailbox from authenticated;
grant update (provider, email, imap_host, imap_port, imap_folder, smtp_host, smtp_port, username, enabled, last_error, updated_at) on public.mailbox to authenticated;
revoke update on public.offices from authenticated;
grant update (name, ico, email, phone, signature, deadline_day, reminder_mode, reminder_start_days, reminder_gap_days, reminder_max, send_hour, auto_threshold, ai_enabled, subject_tpl, body_tpl, is_demo) on public.offices to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ---------- Funkcie pre aplikáciu ----------
create or replace function public.seed_doc_types(p_office uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.doc_types (office_id, key, label, short, keywords, position, default_required) values
   (p_office,'pf','Prijaté faktúry','PF','faktura,faktúra,fa,invoice,dodavatel,dodávateľ',1,true),
   (p_office,'vf','Vydané faktúry','VF','vydane,vydané,odberatel,odberateľ,vystavene',2,true),
   (p_office,'bv','Bankový výpis','BV','vypis,výpis,banka,ucet,účet,statement,iban',3,true),
   (p_office,'pk','Pokladničné doklady','PK','pokladna,pokladňa,blok,ekasa,e-kasa,ucetenka,účtenka',4,false),
   (p_office,'mz','Mzdové podklady','MZ','mzdy,mzda,dochadzka,dochádzka,vyplata,výplata,mzdove',5,false)
  on conflict (office_id, key) do nothing;
$$;

-- Vytvorí kanceláriu pre prihláseného používateľa (prvé prihlásenie).
create or replace function public.create_office(p_name text, p_full_name text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Nie ste prihlásený'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    select office_id into v from public.members where user_id = auth.uid() limit 1;
    return v;
  end if;
  insert into public.offices(name, signature) values (coalesce(nullif(trim(p_name),''),'Moja kancelária'),
    coalesce(nullif(trim(p_full_name),''),'') || E'\n' || coalesce(nullif(trim(p_name),''),'')) returning id into v;
  insert into public.members(office_id, user_id, role, full_name) values (v, auth.uid(), 'owner', coalesce(p_full_name,''));
  perform public.seed_doc_types(v);
  insert into public.mailbox(office_id) values (v);
  return v;
end $$;

-- Pripraví zoznam podkladov na obdobie pre všetkých aktívnych klientov.
create or replace function public.ensure_period(p_office uuid, p_period text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (public.app_is_member(p_office) or auth.role() = 'service_role') then raise exception 'Bez prístupu'; end if;
  insert into public.requirements(office_id, client_id, doc_type_id, period)
  select c.office_id, c.id, cd.doc_type_id, p_period
  from public.clients c join public.client_doc_types cd on cd.client_id = c.id
  where c.office_id = p_office and c.active
    and (c.frequency = 'mesacne' or substr(p_period,6,2) in ('03','06','09','12'))
  on conflict (client_id, period, doc_type_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Nastaví stav jedného podkladu (ručne v aplikácii).
create or replace function public.set_requirement(p_client uuid, p_doc_type uuid, p_period text, p_status text, p_reason text default '') returns void
language plpgsql security invoker set search_path = public as $$
declare v_office uuid; v_label text; v_old text;
begin
  select office_id into v_office from public.clients where id = p_client;
  if v_office is null then raise exception 'Klient neexistuje'; end if;
  select label into v_label from public.doc_types where id = p_doc_type;
  select status into v_old from public.requirements where client_id = p_client and doc_type_id = p_doc_type and period = p_period;
  insert into public.requirements(office_id, client_id, doc_type_id, period, status, received_at, return_reason)
  values (v_office, p_client, p_doc_type, p_period, p_status, case when p_status='prijate' then now() end, case when p_status='vratene' then p_reason else '' end)
  on conflict (client_id, period, doc_type_id) do update
    set status = excluded.status,
        received_at = case when excluded.status='prijate' then coalesce(public.requirements.received_at, now()) else public.requirements.received_at end,
        return_reason = excluded.return_reason;
  insert into public.events(office_id, client_id, period, kind, text)
  values (v_office, p_client, p_period, 'stav', v_label || ': ' ||
    case p_status when 'prijate' then 'prijaté' when 'chyba' then 'chýba' when 'netreba' then 'tento mesiac netreba' else 'vrátené – ' || p_reason end
    || coalesce(' (predtým ' || case v_old when 'prijate' then 'prijaté' when 'chyba' then 'chýba' when 'netreba' then 'netreba' when 'vratene' then 'vrátené' end || ')',''));
end $$;

-- Potvrdí doklad z Doručených: priradí ku klientovi a odškrtne podklad.
create or replace function public.confirm_inbox(p_id uuid, p_client uuid, p_doc_type uuid, p_period text) returns void
language plpgsql security invoker set search_path = public as $$
declare v public.inbox; v_label text;
begin
  select * into v from public.inbox where id = p_id;
  if v.id is null then raise exception 'Doklad neexistuje'; end if;
  update public.inbox set status = 'potvrdene', client_id = p_client, doc_type_id = p_doc_type, period = p_period, processed = true where id = p_id;
  insert into public.requirements(office_id, client_id, doc_type_id, period, status, received_at)
  values (v.office_id, p_client, p_doc_type, p_period, 'prijate', now())
  on conflict (client_id, period, doc_type_id) do update set status = 'prijate', received_at = coalesce(public.requirements.received_at, now()), return_reason = '';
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

-- Vráti doklad klientovi na opravu.
create or replace function public.return_inbox(p_id uuid, p_client uuid, p_doc_type uuid, p_period text, p_reason text) returns void
language plpgsql security invoker set search_path = public as $$
declare v public.inbox; v_label text;
begin
  if length(trim(coalesce(p_reason,''))) = 0 then raise exception 'Napíšte dôvod vrátenia'; end if;
  select * into v from public.inbox where id = p_id;
  update public.inbox set status = 'vratene', client_id = p_client, doc_type_id = p_doc_type, period = p_period, return_reason = p_reason, processed = true where id = p_id;
  insert into public.requirements(office_id, client_id, doc_type_id, period, status, return_reason)
  values (v.office_id, p_client, p_doc_type, p_period, 'vratene', p_reason)
  on conflict (client_id, period, doc_type_id) do update set status = 'vratene', return_reason = p_reason;
  select label into v_label from public.doc_types where id = p_doc_type;
  insert into public.events(office_id, client_id, period, kind, text)
  values (v.office_id, p_client, p_period, 'vratenie', v_label || ' vrátené: ' || p_reason);
end $$;

-- Pripraví urgencie pre klientov, ktorým chýbajú podklady. p_now = true: hneď, bez čakania na začiatok urgovania.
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

-- Ukážkové údaje pre predvádzanie (len do prázdnej kancelárie).
create or replace function public.seed_demo(p_office uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  per text := to_char((date_trunc('month', current_date) - interval '1 month'), 'YYYY-MM');
  c record; t record; v uuid; i int := 0;
  demo jsonb := '[
   ["Novák Stavby s.r.o.","36811274","mesacne","Peter Novák","uctovnictvo@novakstavby.sk","pf:prijate,vf:prijate,bv:chyba,pk:chyba,mz:prijate"],
   ["Kaviareň Pod Hradom s.r.o.","50123457","stvrtrocne","Martina Šimková","kaviaren.podhradom@gmail.com","pf:prijate,vf:prijate,bv:prijate,pk:prijate,mz:prijate"],
   ["MUDr. Jana Kováčová","42234561","nie","Jana Kováčová","ambulancia.kovacova@gmail.com","pf:prijate,vf:prijate,bv:chyba"],
   ["AutoServis Hron s.r.o.","46345672","mesacne","Marek Hronec","faktury@autoservishron.sk","pf:chyba,vf:prijate,bv:prijate,pk:prijate,mz:chyba"],
   ["Elektro Brezina s.r.o.","47456783","mesacne","Tomáš Brezina","brezina@elektrobrezina.sk","pf:chyba,vf:chyba,bv:chyba,mz:chyba"],
   ["Green Garden s.r.o.","51567894","stvrtrocne","Lenka Zelená","office@greengarden.sk","pf:prijate,vf:prijate,bv:prijate,mz:prijate"],
   ["Ing. Peter Hudec","44678905","nie","Peter Hudec","peter.hudec@post.sk","pf:prijate,vf:prijate,bv:prijate"],
   ["Pekáreň Lipa s.r.o.","48789016","mesacne","Ján Lipták","pekaren.lipa@gmail.com","pf:prijate,vf:prijate,bv:vratene,pk:prijate,mz:prijate"],
   ["Kvetinárstvo Margaréta","45903118","nie","Margita Vargová","margareta.kvety@gmail.com","pf:chyba,vf:prijate,bv:prijate,pk:chyba"],
   ["Horváth Logistics s.r.o.","52890127","mesacne","Gabriel Horváth","gh@horvathlogistics.sk","pf:prijate,vf:chyba,bv:prijate,mz:prijate"]
  ]'::jsonb;
  row jsonb; part text;
begin
  if not public.app_is_member(p_office) then raise exception 'Bez prístupu'; end if;
  if exists (select 1 from public.clients where office_id = p_office) then raise exception 'Ukážkové údaje sa dajú nahrať len do prázdnej kancelárie'; end if;
  update public.offices set is_demo = true where id = p_office;
  for row in select * from jsonb_array_elements(demo) loop
    insert into public.clients(office_id, name, ico, vat_mode, contact_name, email, note)
    values (p_office, row->>0, row->>1, row->>2, row->>3, row->>4, 'Ukážkový klient') returning id into v;
    foreach part in array string_to_array(row->>5, ',') loop
      select * into t from public.doc_types where office_id = p_office and key = split_part(part, ':', 1);
      insert into public.client_doc_types values (v, t.id, p_office);
      insert into public.requirements(office_id, client_id, doc_type_id, period, status, received_at, return_reason)
      values (p_office, v, t.id, per, split_part(part, ':', 2),
              case when split_part(part, ':', 2) = 'prijate' then now() - (random() * interval '10 days') end,
              case when split_part(part, ':', 2) = 'vratene' then 'Výpis končí 27. deň mesiaca, chýbajú posledné dni.' else '' end);
    end loop;
    i := i + 1;
  end loop;
  insert into public.inbox(office_id, source, from_email, from_name, subject, excerpt, received_at, status, client_id, doc_type_id, period, confidence, reason, fields, processed)
  select p_office, 'email', cl.email, cl.contact_name, x.subj, 'Dobrý deň, posielam podklady.', now() - x.ago, 'na_potvrdenie', cl.id, d.id, per, x.conf, x.why, x.f::jsonb, true
  from (values
    ('Novák Stavby s.r.o.','bv','Výpis z účtu za mesiac', interval '40 minutes', 85, 'Odosielateľ je uložený pri klientovi Novák Stavby s.r.o. Typ „Bankový výpis“ podľa názvu súboru.',
     '[{"label":"Typ dokladu","value":"Bankový výpis"},{"label":"Obdobie","value":"celý mesiac"},{"label":"Konečný zostatok","value":"18 402,16 €"}]'),
    ('AutoServis Hron s.r.o.','pf','FA dodávatelia (3 prílohy)', interval '2 hours', 80, 'Odosielateľ patrí klientovi AutoServis Hron s.r.o. IČO odberateľa sa zhoduje.',
     '[{"label":"Typ dokladu","value":"Prijatá faktúra"},{"label":"Dodávateľ","value":"AutoDiely Centrum s.r.o."},{"label":"Suma spolu","value":"1 284,60 €"},{"label":"DPH","value":"240,21 €"}]')
  ) as x(cname, dkey, subj, ago, conf, why, f)
  join public.clients cl on cl.office_id = p_office and cl.name = x.cname
  join public.doc_types d on d.office_id = p_office and d.key = x.dkey;
  insert into public.inbox(office_id, source, from_email, from_name, subject, received_at, status, period, confidence, reason, processed)
  values (p_office, 'email', 'info@neznama-firma.sk', 'Neznámy odosielateľ', 'Doklady', now() - interval '3 hours', 'neznamy', per, 0,
          'Odosielateľa ani IČO nepoznám. Priraďte klienta, nabudúce to LessChase urobí sám.', true);
  insert into public.events(office_id, client_id, period, kind, text)
  select p_office, c2.id, per, 'info', 'Ukážkové údaje nahraté' from public.clients c2 where c2.office_id = p_office;
  return i;
end $$;

-- Heslo k schránke sa len zapisuje, späť sa nedá prečítať.
create or replace function public.set_mailbox_password(p_office uuid, p_password text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.app_is_member(p_office) then raise exception 'Bez prístupu'; end if;
  insert into public.mailbox_secret(office_id, password) values (p_office, replace(p_password,' ',''))
  on conflict (office_id) do update set password = excluded.password;
  update public.mailbox set has_password = true, last_error = '' where office_id = p_office;
end $$;

-- Zmena schránky alebo priečinka = načítať znova od posledných 14 dní.
create or replace function public.reset_mailbox_sync(p_office uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.app_is_member(p_office) then raise exception 'Bez prístupu'; end if;
  update public.mailbox set last_uid = 0, uid_validity = 0, last_error = '' where office_id = p_office;
end $$;

-- ---------- Nahrávací odkaz pre klienta (bez prihlásenia) ----------
create or replace function public.app_upload_ok(p_office text, p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.clients c where c.upload_token = p_token and c.office_id::text = p_office and c.active and length(p_token) >= 16);
$$;

create or replace function public.public_upload_info(p_token text) returns table(client_name text, office_name text, office_id uuid)
language sql stable security definer set search_path = public as $$
  select c.name, o.name, o.id from public.clients c join public.offices o on o.id = c.office_id
  where c.upload_token = p_token and c.active and length(p_token) >= 16;
$$;

create or replace function public.public_upload_register(p_token text, p_path text, p_filename text, p_mime text, p_size bigint, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare c public.clients; v_inbox uuid;
begin
  select * into c from public.clients where upload_token = p_token and active and length(p_token) >= 16;
  if c.id is null then raise exception 'Neplatný odkaz'; end if;
  if p_path not like c.office_id::text || '/odkaz/' || p_token || '/%' then raise exception 'Neplatná cesta'; end if;
  if p_size > 26214400 then raise exception 'Súbor je väčší ako 25 MB'; end if;
  insert into public.inbox(office_id, source, from_name, subject, excerpt, status, client_id, confidence, reason)
  values (c.office_id, 'odkaz', c.name, 'Nahraté cez odkaz: ' || left(p_filename,120), left(coalesce(p_note,''),500), 'na_potvrdenie', c.id, 80,
          'Klient nahral súbor cez svoj nahrávací odkaz.')
  returning id into v_inbox;
  insert into public.attachments(office_id, inbox_id, filename, mime, size, storage_path)
  values (c.office_id, v_inbox, left(p_filename,200), left(coalesce(p_mime,''),100), p_size, p_path);
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.public_upload_info(text) to anon;
grant execute on function public.app_upload_ok(text, text) to anon;
grant execute on function public.public_upload_register(text, text, text, text, bigint, text) to anon;

-- ---------- Úložisko súborov ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('doklady', 'doklady', false, 26214400)
on conflict (id) do nothing;

create policy doklady_read on storage.objects for select to authenticated
  using (bucket_id = 'doklady' and public.app_is_member_text((storage.foldername(name))[1]));
create policy doklady_write on storage.objects for insert to authenticated
  with check (bucket_id = 'doklady' and public.app_is_member_text((storage.foldername(name))[1]));
create policy doklady_delete on storage.objects for delete to authenticated
  using (bucket_id = 'doklady' and public.app_is_member_text((storage.foldername(name))[1]));
create policy doklady_upload_link on storage.objects for insert to anon
  with check (bucket_id = 'doklady' and (storage.foldername(name))[2] = 'odkaz'
    and public.app_upload_ok((storage.foldername(name))[1], (storage.foldername(name))[3]));
