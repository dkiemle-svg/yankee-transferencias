-- =====================================================================
--  Ponto: escala da loja, folgas, tolerância e justificativas
--  Rode depois do painel_ponto.sql
-- =====================================================================

-- Escala padrão da loja por dia da semana (0 = domingo … 6 = sábado).
-- Saída menor que a entrada = saída no dia seguinte (ex.: 00:30).
-- Intervalo coletivo: intervalo_inicio/fim fixos. Flexível: só a duração máxima.
create table if not exists ponto_escala (
  dia_semana       int primary key check (dia_semana between 0 and 6),
  entrada          time not null,
  intervalo_inicio time,
  intervalo_fim    time,
  intervalo_max_min int not null default 60,
  saida            time not null
);
insert into ponto_escala (dia_semana, entrada, intervalo_inicio, intervalo_fim, saida) values
  (0, '14:30', '16:00', '17:00', '23:30'), (1, '14:30', '16:00', '17:00', '23:30'), (2, '14:30', '16:00', '17:00', '23:30'),
  (3, '14:30', '16:00', '17:00', '23:30'), (4, '14:30', '16:00', '17:00', '23:30'),
  (5, '15:30', null, null, '00:30'), (6, '15:30', null, null, '00:30')
on conflict (dia_semana) do nothing;

-- Tolerância (minutos) para atraso, saída antecipada, hora extra e intervalo
alter table ponto_config add column if not exists tolerancia_min int not null default 10;
-- Faltas só são apontadas a partir desta data (dias antes do ponto existir não contam)
alter table ponto_config add column if not exists faltas_desde date not null default current_date;
insert into ponto_config (id) values (1) on conflict (id) do nothing;

-- Folgas fixas por funcionário (dias da semana). null = ainda não configurado:
-- enquanto for null, o alerta de falta fica desligado para essa pessoa.
alter table ponto_funcionarios add column if not exists folgas int[];

-- Justificativas de ausência (uma por funcionário e dia)
create table if not exists ponto_justificativas (
  id             uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references ponto_funcionarios(id) on delete cascade,
  dia            date not null,
  tipo           text not null check (tipo in ('falta_justificada','atestado','folga','servico_externo','outro')),
  obs            text,
  por            uuid,
  em             timestamptz not null default now(),
  unique (funcionario_id, dia)
);

alter table ponto_escala enable row level security;
alter table ponto_justificativas enable row level security;
revoke all on ponto_escala, ponto_justificativas from anon;

drop policy if exists pe_all on ponto_escala;
create policy pe_all on ponto_escala for all to authenticated using (has_panel('ponto')) with check (has_panel('ponto'));
drop policy if exists pj_all on ponto_justificativas;
create policy pj_all on ponto_justificativas for all to authenticated using (has_panel('ponto')) with check (has_panel('ponto'));

-- Config (raio/tolerância) passa a ser editável direto pelo painel
drop policy if exists pc_update on ponto_config;
create policy pc_update on ponto_config for update to authenticated using (has_panel('ponto')) with check (has_panel('ponto'));
grant update (tolerancia_min, faltas_desde) on ponto_config to authenticated;
