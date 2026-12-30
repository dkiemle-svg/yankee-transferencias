#!/usr/bin/env bash
# Testa supabase/painel_ponto.sql num Postgres 16 temporário (precisa de postgresql-16 instalado)
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=/usr/lib/postgresql/16/bin
D=$(mktemp -d); chmod 777 "$D"; PORT=55432
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
run "$BIN/initdb -D $D/db -A trust -U postgres" >/dev/null
run "$BIN/pg_ctl -D $D/db -o '-p $PORT -k $D' -l $D/log -w start" >/dev/null
trap 'run "$BIN/pg_ctl -D $D/db -m immediate stop" >/dev/null; rm -rf "$D"' EXIT
P="psql -q -X -v ON_ERROR_STOP=1 -h $D -p $PORT -U postgres -d postgres"
$P -f supabase/tests/ponto_stub.sql >/dev/null
$P -f supabase/painel_ponto.sql >/dev/null
$P -f supabase/tests/ponto_test.sql
$P -f supabase/ponto_escala.sql >/dev/null
$P -f supabase/tests/ponto_escala_test.sql
$P -f supabase/ponto_feriados.sql >/dev/null
$P -f supabase/tests/ponto_feriados_test.sql
