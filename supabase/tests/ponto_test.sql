-- Testes do painel_ponto.sql. Cada bloco dá erro se falhar.
\set ON_ERROR_STOP 1
select set_config('test.uid', '00000000-0000-0000-0000-00000000000a', false);
insert into ponto_funcionarios (id, nome, ordem) values
 ('10000000-0000-0000-0000-000000000001', 'Teste Um', 1),
 ('10000000-0000-0000-0000-000000000002', 'Teste Dois', 2),
 ('10000000-0000-0000-0000-000000000003', 'Teste Tres', 3),
 ('10000000-0000-0000-0000-000000000004', 'Teste Quatro', 4);
select ponto_definir_pin('10000000-0000-0000-0000-000000000001', '1234');
select ponto_definir_pin('10000000-0000-0000-0000-000000000002', '1234');
select ponto_definir_pin('10000000-0000-0000-0000-000000000003', '1234');
select ponto_definir_pin('10000000-0000-0000-0000-000000000004', '1234');

-- 1 local_obrigatorio (antes de configurar a loja: loja_sem_local)
do $$ declare r jsonb; f uuid := '10000000-0000-0000-0000-000000000004'; begin
  r := ponto_bater(f, '1234', 'entrada', -23.49955, -46.6, 30);
  if r->>'erro' is distinct from 'loja_sem_local' then raise exception 'local_obrigatorio/loja_sem_local: %', r; end if;
  perform ponto_definir_local(-23.5, -46.6, 150);
  r := ponto_bater(f, '1234', 'entrada', null, null, null);
  if r->>'erro' is distinct from 'sem_local' then raise exception 'local_obrigatorio/sem_local: %', r; end if;
  r := ponto_bater(f, '1234', 'entrada', -23.4955, -46.6, 30);
  if r->>'erro' is distinct from 'longe' then raise exception 'local_obrigatorio/longe: %', r; end if;
  r := ponto_bater(f, '1234', 'entrada', -23.49955, -46.6, 300);
  if r->>'erro' is distinct from 'impreciso' then raise exception 'local_obrigatorio/impreciso: %', r; end if;
  r := ponto_bater(f, '1234', 'entrada', -23.49955, -46.6, 30);
  if not (r->>'ok')::boolean then raise exception 'local_obrigatorio/ok: %', r; end if;
  if (select distancia_m from ponto_marcacoes where funcionario_id = f) not between 40 and 60 then raise exception 'local_obrigatorio/distancia'; end if;
  delete from ponto_marcacoes where funcionario_id = f;
end $$;

-- 2 bater_sequencia
do $$ declare r jsonb; f uuid := '10000000-0000-0000-0000-000000000001'; begin
  r := ponto_status(f, '1234');
  if r->>'proxima' <> 'entrada' then raise exception 'bater_sequencia/inicio: %', r; end if;
  r := ponto_bater(f, '1234', 'entrada', -23.49955, -46.6, 30);
  if r->>'proxima' <> 'intervalo_inicio' or not (r->>'permite_saida')::boolean then raise exception 'bater_sequencia/entrada: %', r; end if;
  r := ponto_bater(f, '1234', 'intervalo_inicio', -23.49955, -46.6, 30);
  if r->>'proxima' <> 'intervalo_fim' then raise exception 'bater_sequencia/ii: %', r; end if;
  r := ponto_bater(f, '1234', 'intervalo_fim', -23.49955, -46.6, 30);
  if r->>'proxima' <> 'saida' then raise exception 'bater_sequencia/if: %', r; end if;
  r := ponto_bater(f, '1234', 'saida', -23.49955, -46.6, 30);
  if r->>'proxima' <> 'entrada' or jsonb_array_length(r->'marcacoes') <> 4 then raise exception 'bater_sequencia/saida: %', r; end if;
end $$;

-- 3 tipo_fora_de_ordem
do $$ begin
  begin perform ponto_bater('10000000-0000-0000-0000-000000000002', '1234', 'saida', -23.49955, -46.6, 30);
  exception when others then return; end;
  raise exception 'tipo_fora_de_ordem: aceitou saída sem entrada';
end $$;

-- 4 duplo_toque
do $$ declare f uuid := '10000000-0000-0000-0000-000000000002'; begin
  perform ponto_bater(f, '1234', 'entrada', -23.49955, -46.6, 30);
  begin perform ponto_bater(f, '1234', 'entrada', -23.49955, -46.6, 30);
  exception when others then
    if (select count(*) from ponto_marcacoes where funcionario_id = f) <> 1 then raise exception 'duplo_toque: linhas'; end if;
    delete from ponto_marcacoes where funcionario_id = f; return; end;
  raise exception 'duplo_toque: aceitou duas entradas';
end $$;

-- 5 turno_meia_noite
do $$ declare f uuid := '10000000-0000-0000-0000-000000000002'; begin
  insert into ponto_marcacoes (funcionario_id, tipo, ts, turno_dia, origem) values (f, 'entrada', '2026-12-16 23:30-03', '2026-12-16', 'manual');
  if ponto_turno_dia(f, '2026-12-17 00:40-03') <> '2026-12-16' then raise exception 'turno_meia_noite'; end if;
  delete from ponto_marcacoes where funcionario_id = f;
end $$;

-- 6 turno_esquecido
do $$ declare r jsonb; f uuid := '10000000-0000-0000-0000-000000000002'; begin
  insert into ponto_marcacoes (funcionario_id, tipo, ts, turno_dia, origem) values (f, 'entrada', now() - interval '17 hours', ((now() - interval '17 hours') at time zone 'America/Sao_Paulo')::date, 'app');
  r := ponto_status(f, '1234');
  if r->>'proxima' <> 'entrada' then raise exception 'turno_esquecido: %', r; end if;
  delete from ponto_marcacoes where funcionario_id = f;
end $$;

-- 7 pin_errado_bloqueia
do $$ declare r jsonb; f uuid := '10000000-0000-0000-0000-000000000003'; begin
  for i in 1..5 loop r := ponto_status(f, '0000');
    if r->>'erro' <> 'pin' then raise exception 'pin_errado_bloqueia/pin: %', r; end if; end loop;
  r := ponto_status(f, '1234');
  if r->>'erro' is distinct from 'bloqueado' then raise exception 'pin_errado_bloqueia: %', r; end if;
end $$;

-- 8 master_sem_ponto
select set_config('test.uid', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  if has_panel('ponto') or not has_panel('estoque') then raise exception 'master_sem_ponto'; end if;
  begin perform ponto_definir_pin('10000000-0000-0000-0000-000000000003', '9999');
  exception when others then return; end;
  raise exception 'master_sem_ponto: definiu PIN sem acesso';
end $$;

-- 9 ajuste_registra
select set_config('test.uid', '00000000-0000-0000-0000-00000000000a', false);
do $$ declare mid uuid; f uuid := '10000000-0000-0000-0000-000000000002'; begin
  mid := ponto_ajustar(null, f, 'entrada', '2026-12-10 09:00-03', 'serviço externo');
  if (select count(*) from ponto_ajustes where marcacao_id = mid and acao = 'incluir') <> 1 then raise exception 'ajuste_registra/incluir'; end if;
  perform ponto_ajustar(mid, f, 'entrada', '2026-12-10 09:30-03', 'corrigido');
  if (select count(*) from ponto_ajustes where marcacao_id = mid and acao = 'alterar' and antes->>'ts' is not null) <> 1 then raise exception 'ajuste_registra/alterar'; end if;
  begin perform ponto_ajustar(null, f, 'saida', '2026-12-10 18:00-03', '  ');
  exception when others then
    perform ponto_excluir(mid, 'teste');
    if exists (select 1 from ponto_marcacoes where ponto_marcacoes.id = mid) then raise exception 'ajuste_registra/excluir'; end if;
    return; end;
  raise exception 'ajuste_registra: aceitou motivo vazio';
end $$;

-- 11 ajuste_saida_meia_noite
do $$ declare e uuid; sa uuid; f uuid := '10000000-0000-0000-0000-000000000003'; begin
  e := ponto_ajustar(null, f, 'entrada', '2026-12-10 22:00-03', 'teste');
  sa := ponto_ajustar(null, f, 'saida', '2026-12-10 23:00-03', 'teste');
  perform ponto_ajustar(sa, f, 'saida', '2026-12-11 01:00-03', 'corrigiu saída');
  if (select turno_dia from ponto_marcacoes where id = sa) <> '2026-12-10' then raise exception 'ajuste_saida_meia_noite: %', (select turno_dia from ponto_marcacoes where id = sa); end if;
end $$;

-- 10 anon_sem_tabelas
reset test.uid;
set role anon;
do $$ begin
  begin perform 1 from ponto_pins; exception when insufficient_privilege then
    begin perform 1 from ponto_marcacoes; exception when insufficient_privilege then
      if (select count(*) from ponto_lista()) <> 4 then raise exception 'anon_sem_tabelas/lista'; end if;
      return; end;
  end;
  raise exception 'anon_sem_tabelas: anon leu tabela';
end $$;
reset role;
\echo OK: 11 testes
