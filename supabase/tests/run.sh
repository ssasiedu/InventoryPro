#!/usr/bin/env bash
# Runs the SQL test suites against a database that already has the migrations and seed applied.
#   Local Supabase:  supabase db reset && npm run test:db
#   Any Postgres:    DATABASE_URL=postgres://… npm run test:db
# Each suite runs inside a transaction that is rolled back, so it never changes your data.
set -euo pipefail
cd "$(dirname "$0")"
DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
fail=0
for t in acceptance_test.sql smoke_test.sql rls_test.sql; do
  out=$(psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$t" 2>&1) || fail=1
  printf '%-22s %3d passed\n' "$t" "$(grep -c 'PASS' <<<"$out" || true)"
  grep -E 'FAIL|ERROR' <<<"$out" | head -5 || true
done
exit $fail
