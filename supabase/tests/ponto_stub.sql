-- Ambiente mínimo que imita o Supabase para testar painel_ponto.sql localmente
create role anon nologin; create role authenticated nologin;
create schema auth; create schema extensions;
create extension pgcrypto schema extensions;
grant usage on schema public, extensions, auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table profiles (id uuid primary key, email text, role text default 'pending', master boolean default false, access text[] default '{}');
grant select on profiles to authenticated;
create or replace function has_panel(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid()
     and ((master and p <> 'financeiro') or p = any(access) or (p = 'estoque' and role = 'estoque')));
$$;
create or replace function is_master() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select master from profiles where id = auth.uid()), false) $$;
insert into profiles values
 ('00000000-0000-0000-0000-00000000000a','daniel@x','admin',true,'{financeiro,ponto}'),
 ('00000000-0000-0000-0000-00000000000b','henrique@x','admin',true,'{}');
-- como no Supabase: tabelas e funções novas ficam liberadas por padrão para anon/authenticated
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
