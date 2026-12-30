\set ON_ERROR_STOP 1
do $$ begin
  if (select count(*) from ponto_feriados) <> 34 then raise exception 'feriados: %', (select count(*) from ponto_feriados); end if;
  if (select ativo from ponto_feriados where dia = '2026-02-16') or not (select ativo from ponto_feriados where dia = '2026-12-25') then raise exception 'ativo'; end if;
end $$;
select set_config('test.uid', '00000000-0000-0000-0000-00000000000b', false);
grant select, insert, update, delete on ponto_feriados to authenticated;
set role authenticated;
do $$ begin if (select count(*) from ponto_feriados) <> 0 then raise exception 'master sem ponto viu feriados'; end if; end $$;
reset role;
set role anon;
do $$ begin begin perform 1 from ponto_feriados; exception when insufficient_privilege then return; end; raise exception 'anon leu feriados'; end $$;
reset role;
\echo OK: feriados 3 testes
