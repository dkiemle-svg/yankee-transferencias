\set ON_ERROR_STOP 1
select set_config('test.uid', '00000000-0000-0000-0000-00000000000a', false);
-- e1 escala padrão carregada
do $$ begin
  if (select count(*) from ponto_escala) <> 7 then raise exception 'escala: % linhas', (select count(*) from ponto_escala); end if;
  if (select entrada from ponto_escala where dia_semana = 5) <> '15:30' or (select saida from ponto_escala where dia_semana = 6) <> '00:30' then raise exception 'escala sex/sab'; end if;
  if (select intervalo_inicio from ponto_escala where dia_semana = 0) <> '16:00' or (select intervalo_inicio from ponto_escala where dia_semana = 5) is not null then raise exception 'escala intervalo'; end if;
  if (select tolerancia_min from ponto_config where id = 1) <> 10 then raise exception 'tolerancia'; end if;
  if (select faltas_desde from ponto_config where id = 1) is null then raise exception 'faltas_desde'; end if;
end $$;
-- e2 justificativa: uma por funcionário e dia; gestor grava
insert into ponto_justificativas (funcionario_id, dia, tipo, obs, por) values ('10000000-0000-0000-0000-000000000001', '2026-12-10', 'atestado', 'médico', auth.uid());
do $$ begin
  begin insert into ponto_justificativas (funcionario_id, dia, tipo) values ('10000000-0000-0000-0000-000000000001', '2026-12-10', 'folga');
  exception when unique_violation then return; end;
  raise exception 'justificativa duplicada aceita';
end $$;
-- e3 folgas no funcionário (null = não configurado)
do $$ begin
  if (select folgas from ponto_funcionarios where id = '10000000-0000-0000-0000-000000000001') is not null then raise exception 'folgas deveria ser null'; end if;
  update ponto_funcionarios set folgas = '{1}' where id = '10000000-0000-0000-0000-000000000001';
end $$;
-- e4 permissões: authenticated sem 'ponto' não vê; anon não vê
grant select, insert, update, delete on ponto_escala, ponto_justificativas to authenticated;
select set_config('test.uid', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
do $$ begin
  if (select count(*) from ponto_justificativas) <> 0 or (select count(*) from ponto_escala) <> 0 then raise exception 'master sem ponto viu dados'; end if;
  begin insert into ponto_justificativas (funcionario_id, dia, tipo) values ('10000000-0000-0000-0000-000000000002', '2026-12-11', 'folga');
  exception when insufficient_privilege then return; end;
  raise exception 'master sem ponto gravou justificativa';
end $$;
reset role;
set role anon;
do $$ begin
  begin perform 1 from ponto_justificativas; exception when insufficient_privilege then
    begin perform 1 from ponto_escala; exception when insufficient_privilege then return; end; end;
  raise exception 'anon leu escala/justificativas';
end $$;
reset role;
\echo OK: escala 4 testes
