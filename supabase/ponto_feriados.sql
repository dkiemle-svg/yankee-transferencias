-- =====================================================================
--  Ponto: calendário de feriados (Recife/PE) para hora extra 100%
--  ativo = conta como feriado no fechamento. Pontos facultativos entram
--  desativados (empresa privada não é obrigada a folgar).
--  Rode depois do ponto_escala.sql
-- =====================================================================
create table if not exists ponto_feriados (
  dia   date primary key,
  nome  text not null,
  tipo  text not null check (tipo in ('nacional','estadual','municipal','facultativo','outro')),
  ativo boolean not null default true
);
alter table ponto_feriados enable row level security;
revoke all on ponto_feriados from anon;
drop policy if exists pfer_all on ponto_feriados;
create policy pfer_all on ponto_feriados for all to authenticated using (has_panel('ponto')) with check (has_panel('ponto'));

insert into ponto_feriados (dia, nome, tipo, ativo) values
  ('2026-01-01','Confraternização Universal','nacional',true),
  ('2026-02-16','Carnaval','facultativo',false),
  ('2026-02-17','Carnaval','facultativo',false),
  ('2026-03-06','Data Magna de Pernambuco','estadual',true),
  ('2026-04-03','Sexta-feira Santa','nacional',true),
  ('2026-04-21','Tiradentes','nacional',true),
  ('2026-05-01','Dia do Trabalho','nacional',true),
  ('2026-06-04','Corpus Christi','facultativo',false),
  ('2026-06-24','São João','estadual',true),
  ('2026-07-16','Nossa Senhora do Carmo','municipal',true),
  ('2026-09-07','Independência do Brasil','nacional',true),
  ('2026-10-12','Nossa Senhora Aparecida','nacional',true),
  ('2026-11-02','Finados','nacional',true),
  ('2026-11-15','Proclamação da República','nacional',true),
  ('2026-11-20','Consciência Negra','nacional',true),
  ('2026-12-08','Nossa Senhora da Conceição','municipal',true),
  ('2026-12-25','Natal','nacional',true),
  ('2027-01-01','Confraternização Universal','nacional',true),
  ('2027-02-08','Carnaval','facultativo',false),
  ('2027-02-09','Carnaval','facultativo',false),
  ('2027-03-06','Data Magna de Pernambuco','estadual',true),
  ('2027-03-26','Sexta-feira Santa','nacional',true),
  ('2027-04-21','Tiradentes','nacional',true),
  ('2027-05-01','Dia do Trabalho','nacional',true),
  ('2027-05-27','Corpus Christi','facultativo',false),
  ('2027-06-24','São João','estadual',true),
  ('2027-07-16','Nossa Senhora do Carmo','municipal',true),
  ('2027-09-07','Independência do Brasil','nacional',true),
  ('2027-10-12','Nossa Senhora Aparecida','nacional',true),
  ('2027-11-02','Finados','nacional',true),
  ('2027-11-15','Proclamação da República','nacional',true),
  ('2027-11-20','Consciência Negra','nacional',true),
  ('2027-12-08','Nossa Senhora da Conceição','municipal',true),
  ('2027-12-25','Natal','nacional',true)
on conflict (dia) do nothing;
