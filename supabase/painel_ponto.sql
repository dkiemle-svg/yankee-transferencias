-- =====================================================================
--  Ponto de funcionários
--  - Página sem login (ponto.html): só chama ponto_lista, ponto_status e
--    ponto_bater. Nenhuma tabela do ponto pode ser lida por anon.
--  - Batida exige PIN (hash bcrypt) e localização dentro do raio da loja.
--  - Painel "Ponto" na Central: só quem tem 'ponto' em profiles.access
--    (restrito como o Financeiro: ser master não basta).
--  - Toda inclusão/alteração/exclusão manual fica em ponto_ajustes com motivo.
--  Rode depois do painel_eventos.sql (SQL Editor → New query → Run)
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

-- Painel restrito: masters não herdam 'ponto'
create or replace function has_panel(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
     where id = auth.uid()
       and ((master and p not in ('financeiro','ponto'))
            or p = any(access)
            or (p = 'transferencias' and role in ('admin','hub'))
            or (p = 'nutricao' and role = 'nutri')
            or (p = 'estoque' and role = 'estoque'))
  );
$$;

create table if not exists ponto_funcionarios (
  id     uuid primary key default gen_random_uuid(),
  nome   text not null unique check (length(trim(nome)) > 0),
  ativo  boolean not null default true,
  ordem  int not null default 0
);

create table if not exists ponto_pins (
  funcionario_id uuid primary key references ponto_funcionarios(id) on delete cascade,
  pin_hash       text not null,
  atualizado_em  timestamptz not null default now()
);

create table if not exists ponto_marcacoes (
  id             uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references ponto_funcionarios(id) on delete restrict,
  tipo           text not null check (tipo in ('entrada','intervalo_inicio','intervalo_fim','saida')),
  ts             timestamptz not null,
  turno_dia      date not null,                 -- data local da entrada do turno
  lat            float8, lng float8, precisao float8,
  distancia_m    int,                           -- distância até a loja na batida
  origem         text not null default 'app' check (origem in ('app','manual')),
  motivo         text,
  criado_por     uuid,
  criado_em      timestamptz not null default now()
);
create index if not exists ponto_marcacoes_func_ts on ponto_marcacoes (funcionario_id, ts);
create index if not exists ponto_marcacoes_dia on ponto_marcacoes (turno_dia);

create table if not exists ponto_ajustes (
  id             bigserial primary key,
  marcacao_id    uuid not null,                 -- sem FK: o histórico sobrevive à exclusão
  funcionario_id uuid not null,
  acao           text not null check (acao in ('incluir','alterar','excluir')),
  antes          jsonb, depois jsonb,
  motivo         text not null,
  por            uuid,
  em             timestamptz not null default now()
);

create table if not exists ponto_tentativas (
  funcionario_id uuid not null,
  em             timestamptz not null default now(),
  ok             boolean not null
);
create index if not exists ponto_tentativas_func on ponto_tentativas (funcionario_id, em);

create table if not exists ponto_config (
  id       int primary key default 1 check (id = 1),
  loja_lat float8, loja_lng float8,
  raio_m   int not null default 150 check (raio_m between 30 and 2000)
);

-- Segurança: RLS em tudo; anon não lê nenhuma tabela
alter table ponto_funcionarios enable row level security;
alter table ponto_pins         enable row level security;
alter table ponto_marcacoes    enable row level security;
alter table ponto_ajustes      enable row level security;
alter table ponto_tentativas   enable row level security;
alter table ponto_config       enable row level security;
revoke all on ponto_funcionarios, ponto_pins, ponto_marcacoes, ponto_ajustes, ponto_tentativas, ponto_config from anon;
revoke all on ponto_pins, ponto_tentativas from authenticated;

drop policy if exists pf_read on ponto_funcionarios;
create policy pf_read on ponto_funcionarios for select to authenticated using (has_panel('ponto'));
drop policy if exists pf_insert on ponto_funcionarios;
create policy pf_insert on ponto_funcionarios for insert to authenticated with check (has_panel('ponto'));
drop policy if exists pf_update on ponto_funcionarios;
create policy pf_update on ponto_funcionarios for update to authenticated using (has_panel('ponto')) with check (has_panel('ponto'));
drop policy if exists pf_delete on ponto_funcionarios;
create policy pf_delete on ponto_funcionarios for delete to authenticated using (has_panel('ponto'));
drop policy if exists pm_read on ponto_marcacoes;
create policy pm_read on ponto_marcacoes for select to authenticated using (has_panel('ponto'));
drop policy if exists pa_read on ponto_ajustes;
create policy pa_read on ponto_ajustes for select to authenticated using (has_panel('ponto'));
drop policy if exists pc_read on ponto_config;
create policy pc_read on ponto_config for select to authenticated using (has_panel('ponto'));
revoke insert, update, delete on ponto_marcacoes, ponto_ajustes, ponto_config from authenticated;

-- ---------- funções internas (sem acesso direto) ----------
drop function if exists ponto_turno_dia(uuid, timestamptz);
-- p_ignorar: marcação sendo corrigida (não conta como a saída que fecha o turno)
create or replace function ponto_turno_dia(p_func uuid, p_ts timestamptz, p_ignorar uuid default null) returns date
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select turno_dia from ponto_marcacoes
      where funcionario_id = p_func and tipo = 'entrada' and ts <= p_ts and ts > p_ts - interval '16 hours'
        and not exists (select 1 from ponto_marcacoes s where s.funcionario_id = p_func and s.tipo = 'saida'
                          and s.ts > ponto_marcacoes.ts and s.ts < p_ts and s.id is distinct from p_ignorar)
      order by ts desc limit 1),
    (p_ts at time zone 'America/Sao_Paulo')::date);
$$;

-- Estado do turno mais recente (entrada nas últimas 16 h)
create or replace function ponto_estado(p_func uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e record; ult text; marcs jsonb; prox text; permite boolean := false;
begin
  select * into e from ponto_marcacoes
   where funcionario_id = p_func and tipo = 'entrada' and ts > now() - interval '16 hours'
   order by ts desc limit 1;
  if not found then
    return jsonb_build_object('ok', true, 'proxima', 'entrada', 'permite_saida', false, 'turno_dia', null, 'marcacoes', '[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'ts', ts) order by ts, array_position(array['entrada','intervalo_inicio','intervalo_fim','saida'], tipo)), '[]'::jsonb),
         (array_agg(tipo order by ts desc, array_position(array['entrada','intervalo_inicio','intervalo_fim','saida'], tipo) desc))[1]
    into marcs, ult
    from ponto_marcacoes where funcionario_id = p_func and ts >= e.ts;
  prox := case ult when 'entrada' then 'intervalo_inicio' when 'intervalo_inicio' then 'intervalo_fim'
                   when 'intervalo_fim' then 'saida' else 'entrada' end;
  permite := ult = 'entrada';
  return jsonb_build_object('ok', true, 'proxima', prox, 'permite_saida', permite, 'turno_dia', e.turno_dia, 'marcacoes', marcs);
end $$;

-- Confere funcionário e PIN; devolve o código do erro ou null
create or replace function ponto_autentica(p_func uuid, p_pin text) returns text
language plpgsql volatile security definer set search_path = public, extensions as $$
declare h text;
begin
  if not exists (select 1 from ponto_funcionarios where id = p_func and ativo) then return 'inativo'; end if;
  select pin_hash into h from ponto_pins where funcionario_id = p_func;
  if h is null then return 'sem_pin'; end if;
  delete from ponto_tentativas where em < now() - interval '1 day';
  if (select count(*) from ponto_tentativas where funcionario_id = p_func and not ok and em > now() - interval '15 minutes') >= 5 then
    return 'bloqueado';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' or crypt(p_pin, h) <> h then
    insert into ponto_tentativas (funcionario_id, ok) values (p_func, false);
    return 'pin';
  end if;
  insert into ponto_tentativas (funcionario_id, ok) values (p_func, true);
  return null;
end $$;

-- ---------- página sem login ----------
create or replace function ponto_lista() returns table (id uuid, nome text)
language sql stable security definer set search_path = public as $$
  select id, nome from ponto_funcionarios where ativo order by ordem, nome;
$$;

create or replace function ponto_status(p_func uuid, p_pin text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare err text;
begin
  err := ponto_autentica(p_func, p_pin);
  if err is not null then return jsonb_build_object('ok', false, 'erro', err); end if;
  return ponto_estado(p_func);
end $$;

create or replace function ponto_bater(p_func uuid, p_pin text, p_tipo text, p_lat float8, p_lng float8, p_precisao float8)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare err text; c ponto_config; dist float8; est jsonb; dia date;
begin
  perform pg_advisory_xact_lock(hashtext('ponto:' || p_func::text));
  err := ponto_autentica(p_func, p_pin);
  if err is not null then return jsonb_build_object('ok', false, 'erro', err); end if;

  select * into c from ponto_config where id = 1;
  if c.loja_lat is null then return jsonb_build_object('ok', false, 'erro', 'loja_sem_local'); end if;
  if p_lat is null or p_lng is null then return jsonb_build_object('ok', false, 'erro', 'sem_local'); end if;
  if p_precisao is null or p_precisao > 200 then return jsonb_build_object('ok', false, 'erro', 'impreciso'); end if;
  dist := 2 * 6371000 * asin(sqrt(
            power(sin(radians(p_lat - c.loja_lat) / 2), 2)
          + cos(radians(c.loja_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - c.loja_lng) / 2), 2)));
  if dist > c.raio_m then return jsonb_build_object('ok', false, 'erro', 'longe', 'distancia_m', round(dist)); end if;

  est := ponto_estado(p_func);
  if not (p_tipo = est->>'proxima' or (p_tipo = 'saida' and (est->>'permite_saida')::boolean)) then
    raise exception 'Marcação fora de ordem: a próxima é %', est->>'proxima';
  end if;
  dia := case when p_tipo = 'entrada' then (now() at time zone 'America/Sao_Paulo')::date else (est->>'turno_dia')::date end;
  insert into ponto_marcacoes (funcionario_id, tipo, ts, turno_dia, lat, lng, precisao, distancia_m, origem)
  values (p_func, p_tipo, now(), dia, p_lat, p_lng, p_precisao, round(dist), 'app');
  return ponto_estado(p_func) || jsonb_build_object('registrada', p_tipo, 'hora', now());
end $$;

-- ---------- painel (login com 'ponto') ----------
create or replace function ponto_exige_painel() returns void language plpgsql stable security definer set search_path = public as $$
begin if not has_panel('ponto') then raise exception 'Sem acesso ao painel Ponto.'; end if; end $$;

create or replace function ponto_ajustar(p_id uuid, p_func uuid, p_tipo text, p_ts timestamptz, p_motivo text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare antes ponto_marcacoes; novo ponto_marcacoes; dia date;
begin
  perform ponto_exige_painel();
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Informe o motivo da alteração.'; end if;
  dia := case when p_tipo = 'entrada' then (p_ts at time zone 'America/Sao_Paulo')::date else ponto_turno_dia(p_func, p_ts, p_id) end;
  if p_id is null then
    insert into ponto_marcacoes (funcionario_id, tipo, ts, turno_dia, origem, motivo, criado_por)
    values (p_func, p_tipo, p_ts, dia, 'manual', trim(p_motivo), auth.uid()) returning * into novo;
    insert into ponto_ajustes (marcacao_id, funcionario_id, acao, depois, motivo, por)
    values (novo.id, p_func, 'incluir', jsonb_build_object('tipo', novo.tipo, 'ts', novo.ts), trim(p_motivo), auth.uid());
  else
    select * into antes from ponto_marcacoes where id = p_id for update;
    if not found then raise exception 'Marcação não encontrada.'; end if;
    update ponto_marcacoes set tipo = p_tipo, ts = p_ts, turno_dia = dia, motivo = trim(p_motivo) where id = p_id returning * into novo;
    insert into ponto_ajustes (marcacao_id, funcionario_id, acao, antes, depois, motivo, por)
    values (p_id, antes.funcionario_id, 'alterar', jsonb_build_object('tipo', antes.tipo, 'ts', antes.ts),
            jsonb_build_object('tipo', novo.tipo, 'ts', novo.ts), trim(p_motivo), auth.uid());
  end if;
  return novo.id;
end $$;

create or replace function ponto_excluir(p_id uuid, p_motivo text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare antes ponto_marcacoes;
begin
  perform ponto_exige_painel();
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Informe o motivo da exclusão.'; end if;
  delete from ponto_marcacoes where id = p_id returning * into antes;
  if not found then raise exception 'Marcação não encontrada.'; end if;
  insert into ponto_ajustes (marcacao_id, funcionario_id, acao, antes, motivo, por)
  values (p_id, antes.funcionario_id, 'excluir', jsonb_build_object('tipo', antes.tipo, 'ts', antes.ts), trim(p_motivo), auth.uid());
end $$;

create or replace function ponto_definir_pin(p_func uuid, p_pin text) returns void
language plpgsql volatile security definer set search_path = public, extensions as $$
begin
  perform ponto_exige_painel();
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then raise exception 'O PIN precisa ter 4 números.'; end if;
  insert into ponto_pins (funcionario_id, pin_hash) values (p_func, crypt(p_pin, gen_salt('bf')))
  on conflict (funcionario_id) do update set pin_hash = excluded.pin_hash, atualizado_em = now();
  delete from ponto_tentativas where funcionario_id = p_func;   -- trocar o PIN desbloqueia
end $$;

-- Quem já tem PIN (sem expor o PIN)
create or replace function ponto_com_pin() returns setof uuid
language sql stable security definer set search_path = public as $$
  select funcionario_id from ponto_pins where has_panel('ponto');
$$;

create or replace function ponto_definir_local(p_lat float8, p_lng float8, p_raio int) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform ponto_exige_painel();
  insert into ponto_config (id, loja_lat, loja_lng, raio_m) values (1, p_lat, p_lng, coalesce(p_raio, 150))
  on conflict (id) do update set loja_lat = excluded.loja_lat, loja_lng = excluded.loja_lng, raio_m = excluded.raio_m;
end $$;

-- Permissões das funções: internas fechadas; página sem login só nas 3 públicas
revoke execute on function ponto_turno_dia(uuid, timestamptz, uuid), ponto_estado(uuid), ponto_autentica(uuid, text) from public, anon, authenticated;
revoke execute on function ponto_ajustar(uuid, uuid, text, timestamptz, text), ponto_excluir(uuid, text), ponto_definir_pin(uuid, text),
  ponto_definir_local(float8, float8, int), ponto_com_pin(), ponto_exige_painel() from public, anon;
grant execute on function ponto_ajustar(uuid, uuid, text, timestamptz, text), ponto_excluir(uuid, text), ponto_definir_pin(uuid, text),
  ponto_definir_local(float8, float8, int), ponto_com_pin() to authenticated;
grant execute on function ponto_lista(), ponto_status(uuid, text), ponto_bater(uuid, text, text, float8, float8, float8) to anon, authenticated;
