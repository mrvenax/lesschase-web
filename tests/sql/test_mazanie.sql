\set ON_ERROR_STOP 1
-- Spúšťa sa po test_rls.sql: kancelária A už má klienta Novák s.r.o. s históriou.
select id as office_a from offices where name = 'Kancelária A' \gset
reset role;
insert into handbook(office_id, text) values (:'office_a', 'Pravidlo na skúšku mazania');
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
update members set full_name = 'Eva Nová' where user_id = auth.uid();
do $$ begin update members set office_id = gen_random_uuid(); raise exception 'MEMBERSHIP MOVABLE'; exception when insufficient_privilege then raise notice 'membership fixed OK'; end $$;
do $$ begin update members set role = 'member'; raise exception 'ROLE CHANGEABLE'; exception when insufficient_privilege then raise notice 'role fixed OK'; end $$;
reset role;
do $$ begin delete from events; raise exception 'EVENTS DELETABLE'; exception when others then if sqlerrm <> 'História je nemenná' then raise; end if; raise notice 'direct delete blocked OK'; end $$;
do $$ begin update events set text = 'x'; raise exception 'EVENTS UPDATABLE'; exception when others then if sqlerrm <> 'História je nemenná' then raise; end if; raise notice 'update blocked OK'; end $$;
set role authenticated;
delete from clients where name = 'Novák s.r.o.';
select count(*) = 0 as client_gone from clients where name = 'Novák s.r.o.';
reset role;
delete from offices where id = :'office_a';
select count(*) = 0 as office_gone from events where office_id = :'office_a';
