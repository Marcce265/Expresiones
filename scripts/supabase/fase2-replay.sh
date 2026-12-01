#!/usr/bin/env bash
set -euo pipefail
umask 077

root=$(git -C "$(dirname -- "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
source_db="exp_fase2_checkpoint_${BASHPID}_${RANDOM}"
restored_db="exp_fase2_upgrade_${BASHPID}_${RANDOM}"
source_created=0
restored_created=0
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
export PGPASSWORD="${FASE2_SUPABASE_DB_PASSWORD:-postgres}" PGCONNECT_TIMEOUT=5
conn=(-h 127.0.0.1 -p 54322 -U postgres --no-password)
sql=(psql -X -qAt -v ON_ERROR_STOP=1 "${conn[@]}")
workspace=$(mktemp -d)

cleanup() {
  local status=$? errors=0
  if [[ $restored_created == 1 ]]; then
    dropdb "${conn[@]}" --maintenance-db=postgres "$restored_db" || errors=1
  fi
  if [[ $source_created == 1 ]]; then
    dropdb "${conn[@]}" --maintenance-db=postgres "$source_db" || errors=1
  fi
  rm -f -- "$workspace/managed.dump" || errors=1
  rmdir -- "$workspace" || errors=1
  (( status == 0 )) || exit "$status"
  exit "$errors"
}
trap cleanup EXIT

[[ $("${sql[@]}" -d postgres -c "select current_user || ':' || (to_regclass('supabase_migrations.schema_migrations') is not null) || ':' || (to_regclass('storage.objects') is not null)") == postgres:true:true ]]

# Bootstrap the managed schemas from the local stack without application bindings.
pg_dump "${conn[@]}" -d postgres --format=custom --schema-only --schema=auth --schema=storage \
  --no-owner --no-privileges --file="$workspace/managed.dump"
createdb "${conn[@]}" --maintenance-db=postgres --template=template0 "$source_db"
source_created=1
"${sql[@]}" -d "$source_db" -c 'create schema extensions'
pg_restore "${conn[@]}" -d "$source_db" --no-owner --no-privileges --exit-on-error \
  --use-list=<(pg_restore --list "$workspace/managed.dump" | awk '!/ TRIGGER auth users create_customer_profile_after_signup | POLICY storage objects catalog_admin_(delete|insert|list|update) /') \
  "$workspace/managed.dump"
[[ $("${sql[@]}" -d "$source_db" -c "select count(*) from pg_tables where schemaname='public'") == 0 ]]

pending=(202611190001_legal_consents_and_compliance.sql 202612010001_revoke_authenticated_availability_delete.sql)
applied=0
for migration in "$root"/supabase/migrations/*.sql; do
  if [[ ${migration##*/} == "${pending[0]}" || ${migration##*/} == "${pending[1]}" ]]; then continue; fi
  "${sql[@]}" -d "$source_db" -f "$migration" >/dev/null
  applied=$(( applied + 1 ))
done
[[ $applied == 16 ]]
[[ $("${sql[@]}" -d "$source_db" -c "select (to_regclass('public.legal_consents') is null) || ':' || has_table_privilege('authenticated', 'public.availability', 'DELETE')") == true:true ]]

# A catalog row and price tier exercise migration on a non-empty checkpoint.
"${sql[@]}" -d "$source_db" >/dev/null <<'SQL'
insert into public.families (id, slug, name, category_id, base_price, stock_count)
select '30000000-0000-4000-8000-000000000002', 'cinta-checkpoint', 'Cinta checkpoint', id, 4, 20
from public.categories where slug = 'materials';
insert into public.family_price_tiers (family_id, min_qty, unit_price)
values ('30000000-0000-4000-8000-000000000002', 2, 3.50);
SQL

createdb "${conn[@]}" --maintenance-db=postgres --template=template0 "$restored_db"
restored_created=1
pg_dump "${conn[@]}" -d "$source_db" --format=custom |
  pg_restore "${conn[@]}" -d "$restored_db" --single-transaction

fingerprint() {
  "${sql[@]}" -d "$1" -f "$root/scripts/supabase/fase2-data-fingerprint.sql" |
    jq -sc 'map(select(.schema == "public" and .name != "legal_consents"))' |
    sha256sum | cut -d ' ' -f1
}
original=$(fingerprint "$source_db")
[[ $(fingerprint "$restored_db") == "$original" ]]
for name in "${pending[@]}"; do
  "${sql[@]}" -d "$restored_db" -f "$root/supabase/migrations/$name" >/dev/null
done
[[ $(fingerprint "$restored_db") == "$original" ]]
[[ $("${sql[@]}" -d "$restored_db" -c "select (to_regclass('public.legal_consents') is not null) || ':' || has_table_privilege('authenticated', 'public.availability', 'DELETE')") == true:false ]]

checks=0
for contract in "$root"/supabase/tests/*.sql; do
  tap=$("${sql[@]}" -d "$restored_db" -f "$contract")
  plan=$(awk '/^1\.\.[0-9]+$/ {sub(/^1\.\./, ""); print}' <<< "$tap")
  passed=$(awk '/^ok [0-9]+/ {n++} END {print n+0}' <<< "$tap")
  [[ $plan =~ ^[0-9]+$ && $plan -gt 0 && $plan -eq $passed ]]
  ! grep -Eiq '^(not ok|Bail out!)|# (skip|todo)' <<< "$tap"
  checks=$(( checks + passed ))
done
printf 'Checkpoint sintético: %d migraciones de base, %d pendientes, %d contratos aprobados, datos previos sin cambios. SHA-256 %s\n' \
  "$applied" "${#pending[@]}" "$checks" "$original"
