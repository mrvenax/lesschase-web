-- Výsledky: počty zo záznamov, predpoklady odhadu, oddelenie kancelárií
\set ON_ERROR_STOP 1
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@x.sk'),('00000000-0000-0000-0000-00000000000b','b@x.sk');
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select public.create_office('Kancelária A','Eva A') as oa \gset
insert into clients(office_id,name,email) values (:'oa','Novák s.r.o.','n@x.sk') returning id as cl \gset
select id as pf from doc_types where office_id=:'oa' and key='pf' \gset
select id as bv from doc_types where office_id=:'oa' and key='bv' \gset
insert into inbox(office_id,subject,source) select :'oa', s, case when s='rucne' then 'rucne' else 'email' end
  from unnest(array['auto','auto2','auto-opravene','potvrdene','zmenene','neznamy','rucne','caka','ignor','vratene']) s;
-- robot spracuje
update inbox set processed=true, client_id=:'cl', doc_type_id=:'pf', period='2026-11',
  status=case when subject in ('auto','auto2','auto-opravene','rucne') then 'priradene' else 'na_potvrdenie' end where subject<>'neznamy';
update inbox set processed=true, status='neznamy', period='2026-11' where subject='neznamy';
-- kancelária
select public.confirm_inbox(id,:'cl',case when subject in ('auto-opravene','zmenene') then :'bv' else :'pf' end::uuid,'2026-11')
  from inbox where subject in ('auto-opravene','potvrdene','zmenene','neznamy');
select public.return_inbox(id,:'cl',:'pf','2026-11','rozmazané') from inbox where subject='vratene';
update inbox set status='ignorovane' where subject='ignor';
insert into reminders(office_id,client_id,period,to_email,subject,body,status,created_at,approved_at,sent_at) values
 (:'oa',:'cl','2026-11','n@x.sk','s','b','odoslana','2026-12-10 08:00','2026-12-10 08:00','2026-12-10 08:01'),
 (:'oa',:'cl','2026-11','n@x.sk','s','b','odoslana','2026-12-13 08:00','2026-12-13 09:30','2026-12-13 09:40'),
 (:'oa',:'cl','2026-11','n@x.sk','s','b','koncept','2026-12-16 08:00',null,null),
 (:'oa',:'cl','2026-10','n@x.sk','s','b','odoslana','2026-11-13 08:00','2026-11-13 08:00','2026-11-13 08:01');
insert into bank_payments(office_id,client_id,period,inbox_id,day,amount,status,decided_by)
 select :'oa',:'cl','2026-11',(select id from inbox where subject='auto'),'2026-11-05',-10,s,b
 from (values ('sparovane','robot'),('sparovane','robot'),('chyba','robot'),('na_kontrolu','robot'),('sparovane','clovek'),('netreba','clovek')) v(s,b);
select * from public.work_report(:'oa');
do $$ declare r record; begin
  select * into r from public.work_report((select id from offices)) where period='2026-11';
  if (r.docs_auto,r.docs_confirmed,r.docs_fixed,r.reminders_sent,r.reminders_approved) is distinct from (2,2,3,2,1) then raise exception 'ZLÉ POČTY: %', r; end if;
  if (r.payments_matched,r.payments_missing,r.payments_decided) is distinct from (2,1,2) then raise exception 'ZLÉ PLATBY: %', r; end if;
  if (select count(*) from public.work_report((select id from offices))) <> 2 then raise exception 'ZLÉ OBDOBIA'; end if;
  raise notice 'počty OK';
end $$;
update offices set save_doc_min=2.5, save_match_min=2, save_hour_rate=18, save_set_at=now();
do $$ begin update offices set save_doc_min=-1; raise exception 'ZÁPORNÉ MINÚTY'; exception when check_violation then raise notice 'záporné minúty odmietnuté OK'; end $$;
-- iná kancelária nevidí nič
select set_config('oa.id',:'oa',false);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
do $$ begin if exists (select 1 from public.work_report(current_setting('oa.id')::uuid)) then raise exception 'ÚNIK'; end if; raise notice 'cudzia kancelária OK'; end $$;
