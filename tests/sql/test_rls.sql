\set ON_ERROR_STOP 1
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@x.sk'),('00000000-0000-0000-0000-00000000000b','b@x.sk');
grant select, insert, update, delete on all tables in schema public to service_role;
-- user A
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select public.create_office('Kancelária A','Eva A') as office_a \gset
select public.create_office('Znova','') = :'office_a' as same_office_again;
insert into clients(office_id,name,ico,email) values (:'office_a','Novák s.r.o.','36811274','novak@x.sk') returning id as cl \gset
insert into client_doc_types(client_id,doc_type_id,office_id) select :'cl', id, office_id from doc_types where office_id=:'office_a' and default_required;
select public.ensure_period(:'office_a','2026-11') as created;
select status, count(*) from requirements group by 1;
insert into inbox(office_id,from_email,subject,status) values (:'office_a','uctaren@novak.sk','Výpis','na_potvrdenie') returning id as ib \gset
select id as bv from doc_types where office_id=:'office_a' and key='bv' \gset
select id as pf from doc_types where office_id=:'office_a' and key='pf' \gset
select public.confirm_inbox(:'ib', :'cl', :'bv', '2026-11');
select sender_emails from clients where id=:'cl';
insert into inbox(office_id,subject) values (:'office_a','FA') returning id as ib2 \gset
select public.return_inbox(:'ib2', :'cl', :'pf', '2026-11', 'Nečitateľná fotka');
select d.key, r.status, r.return_reason from requirements r join doc_types d on d.id=r.doc_type_id order by d.position;
select public.prepare_reminders(:'office_a','2026-11',true) as reminders;
select subject, body from reminders;
select public.prepare_reminders(:'office_a','2026-11',true) as second_should_be_0;
select public.set_requirement(:'cl', :'pf', '2026-11', 'netreba');
select text from events order by id;
select public.set_mailbox_password(:'office_a','abcd efgh ijkl mnop');
select has_password from mailbox;
do $$ begin perform * from mailbox_secret; raise exception 'SECRET READABLE'; exception when insufficient_privilege then raise notice 'secret not readable OK'; end $$;
do $$ begin update events set text='x'; raise exception 'EVENTS UPDATABLE'; exception when others then raise notice 'events immutable OK: %', sqlerrm; end $$;
select upload_token as tok from clients where id=:'cl' \gset
-- user B must see nothing of A
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select count(*) as b_sees_clients from clients;
select count(*) as b_sees_inbox from inbox;
select count(*) as b_sees_offices from offices;
do $$ begin perform public.ensure_period((select office_id from members limit 1),'2026-11'); end $$;
insert into storage.objects(bucket_id,name) values ('doklady', :'office_a' || '/x/a.pdf') ;
