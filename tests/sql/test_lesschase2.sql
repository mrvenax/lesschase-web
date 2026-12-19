-- LessChase 2: príručka, otázky, rozhovor a pozastavenie urgencií pod RLS
\set ON_ERROR_STOP 1
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@x.sk'),('00000000-0000-0000-0000-00000000000b','b@x.sk');
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select public.create_office('Kancelária A','Eva A') as office_a \gset
insert into clients(office_id,name,email) values (:'office_a','Novák s.r.o.','novak@x.sk') returning id as cl \gset
insert into client_doc_types(client_id,doc_type_id,office_id) select :'cl', id, office_id from doc_types where office_id=:'office_a' and default_required;
select public.ensure_period(:'office_a','2026-11');
insert into handbook(office_id,text) values (:'office_a','Novák posiela výpisy až 10.');
insert into chat_messages(office_id,role,content) values (:'office_a','user','Ahoj');
select public.pause_reminders(:'cl', current_date + 5, 'sľúbil v piatok');
select public.prepare_reminders(:'office_a','2026-11',false) as paused_gets_0;
select public.prepare_reminders(:'office_a','2026-11',true) as explicit_now_gets_1;
select public.pause_reminders(:'cl', null);
select reminders_paused_until is null as resumed from clients;
insert into inbox(office_id,subject,status) values (:'office_a','foto','na_potvrdenie') returning id as ib \gset
select id as pf from doc_types where office_id=:'office_a' and key='pf' \gset
insert into questions(office_id,inbox_id,text,options) values (:'office_a',:'ib','Zaradiť?',
  jsonb_build_array(jsonb_build_object('label','Áno','action','confirm','client_id',:'cl','doc_type_id',:'pf','period','2026-11','rule','Fotky od Nováka sú faktúry.'))) returning id as q \gset
select public.answer_question(:'q', 0) as act;
select status from questions;
select status from requirements where doc_type_id=:'pf';
select count(*) as rules from handbook;
do $$ begin perform public.answer_question((select id from questions limit 1), 0); raise exception 'ANSWERED TWICE'; exception when raise_exception then raise notice 'second answer refused OK: %', sqlerrm; end $$;
do $$ begin update offices set ai_available=true; raise exception 'AI FLAG WRITABLE'; exception when insufficient_privilege then raise notice 'ai_available protected OK'; end $$;
update offices set notify_email='eva@x.sk', notify_questions=false;
-- user B nevidí nič z A
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select (select count(*) from handbook) + (select count(*) from chat_messages) + (select count(*) from questions) as b_sees_0;
do $$ begin insert into handbook(office_id,text) values ((select id from offices limit 1),'x'); raise notice 'b has no office rows: insert target none'; exception when others then raise notice 'b insert refused OK'; end $$;
do $$ begin perform public.pause_reminders('00000000-0000-0000-0000-000000000000', null); exception when others then raise notice 'pause unknown client refused OK'; end $$;
