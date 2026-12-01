#!/usr/bin/env bash
set +x
set -euo pipefail
umask 077

root=$(git -C "$(dirname -- "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
scripts="$root/scripts/supabase"
artifacts="$root/supabase/.temp/fase2"
schema_sql="$scripts/fase2-schema-fingerprint.sql"
source_db="exp_fase2_src_${BASHPID}_${RANDOM}"
restored_db="exp_fase2_dst_${BASHPID}_${RANDOM}"
source_created=0
restored_created=0

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

# Evita que una configuración libpq heredada modifique el servidor o la sesión.
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
export PGCONNECT_TIMEOUT=5 PGPASSWORD="${FASE2_SUPABASE_DB_PASSWORD:-postgres}"
connection=(--host 127.0.0.1 --port 54322 --username supabase_admin --no-password)
query=(psql -X --quiet --no-align --tuples-only -v ON_ERROR_STOP=1 "${connection[@]}")
use_db_container=${FASE2_BACKUP_PG_CONTAINER:-0}

postgres_backup_client() {
  local executable=$1
  shift
  if [[ $use_db_container == 1 ]]; then
    docker exec --interactive --env PGPASSWORD supabase_db_expresiones "$executable" \
      --host 127.0.0.1 --port 5432 --username supabase_admin --no-password "$@"
  else
    "$executable" "${connection[@]}" "$@"
  fi
}

[[ -r $schema_sql ]] || fail 'Falta la huella SQL del esquema.'
git -C "$root" check-ignore -q -- "$artifacts/respaldo.gpg" ||
  fail 'El directorio de respaldo debe estar ignorado por Git.'
fingerprint=$("${query[@]}" -d postgres -c "
  select current_database() || ':' || current_user || ':' ||
    (to_regclass('supabase_migrations.schema_migrations') is not null) || ':' ||
    (to_regclass('auth.users') is not null) || ':' ||
    (to_regclass('storage.objects') is not null);
")
[[ $fingerprint == postgres:supabase_admin:true:true:true ]] ||
  fail 'Se requiere el Supabase local de Expresiones en 127.0.0.1:54322.'
if [[ $use_db_container == 1 ]]; then
  # El runner puede tener clientes PG16. Usa los del contenedor PG17 del mismo clúster.
  identify_cluster='select system_identifier from pg_control_system()'
  cluster=$("${query[@]}" -d postgres -c "$identify_cluster")
  container_cluster=$(postgres_backup_client psql -XqAtv ON_ERROR_STOP=1 -d postgres -c "$identify_cluster")
  [[ -n $cluster && $container_cluster == "$cluster" ]] ||
    fail 'El contenedor PostgreSQL y el puerto local pertenecen a clústeres distintos.'
fi
[[ $source_db =~ ^exp_fase2_src_[0-9]+_[0-9]+$ && $restored_db =~ ^exp_fase2_dst_[0-9]+_[0-9]+$ ]] ||
  fail 'Identificadores inválidos para las bases desechables.'

mkdir -p -- "$artifacts"
work=$(mktemp -d "$artifacts/restauracion.XXXXXX")
gpg_home="$work/gnupg"
mkdir -m 700 -- "$gpg_home"
archive="$work/esquema-y-datos.dump.gpg"
roles_archive="$work/roles-sin-contrasenas.sql.gpg"

cleanup() {
  local result=$? errors=0
  if [[ $restored_created == 1 ]]; then
    dropdb "${connection[@]}" --maintenance-db=postgres "$restored_db" || errors=1
  fi
  if [[ $source_created == 1 ]]; then
    dropdb "${connection[@]}" --maintenance-db=postgres "$source_db" || errors=1
  fi
  rm -rf -- "$gpg_home" || errors=1
  unset passphrase
  (( result == 0 )) || exit "$result"
  exit "$errors"
}
trap cleanup EXIT

# Opcionalmente recibe una frase de un descriptor privado para conservar el respaldo utilizable.
# Sin ese descriptor, la frase aleatoria vive solo durante este ensayo.
passphrase=''
if [[ -n ${FASE2_BACKUP_PASSPHRASE_FD:-} ]]; then
  [[ $FASE2_BACKUP_PASSPHRASE_FD =~ ^[0-9]+$ ]] ||
    fail 'El descriptor de la frase debe ser numérico.'
  IFS= read -r -u "$FASE2_BACKUP_PASSPHRASE_FD" passphrase ||
    [[ -n $passphrase ]] || fail 'No se pudo leer la frase de respaldo.'
  (( ${#passphrase} >= 32 )) || fail 'Usa una frase de respaldo de al menos 32 caracteres.'
  key_mode='externa'
else
  passphrase=$(openssl rand -hex 32)
  key_mode='efimera'
fi

gpg_command=(gpg --no-options --homedir "$gpg_home" --batch --no-tty
  --pinentry-mode loopback --no-symkey-cache --passphrase-fd 3)
encrypt() {
  "${gpg_command[@]}" --cipher-algo AES256 --s2k-mode 3 --s2k-digest-algo SHA512 --s2k-count 65011712 \
    --compress-algo none --output "$1" --symmetric 3<<< "$passphrase"
}
decrypt() {
  "${gpg_command[@]}" --decrypt "$1" 3<<< "$passphrase"
}

printf 'Evidencia local en %s\n' "$work"
started=$(date +%s%3N)
createdb "${connection[@]}" --maintenance-db=postgres --template=template0 "$source_db"
source_created=1
postgres_backup_client pg_dump --dbname=postgres --schema-only --format=custom |
  postgres_backup_client pg_restore --dbname="$source_db" --single-transaction
"${query[@]}" -d "$source_db" -f "$scripts/fase2-fixture.sql"
"${query[@]}" -d postgres -f "$schema_sql" > "$work/esquema-base.jsonl"
"${query[@]}" -d "$source_db" -f "$schema_sql" > "$work/esquema-origen.jsonl"
cmp -s "$work/esquema-base.jsonl" "$work/esquema-origen.jsonl" ||
  fail 'El esquema copiado al origen sintético difiere del esquema local.'
"${query[@]}" -d "$source_db" -f "$scripts/fase2-data-fingerprint.sql" > "$work/datos-origen.jsonl"
jq -e -s '
  any(.[]; .schema == "auth" and .name == "users" and .rows == 2) and
  any(.[]; .schema == "public" and .name == "customer_profiles" and .rows == 1) and
  any(.[]; .schema == "public" and .name == "customer_orders" and .rows == 1) and
  any(.[]; .schema == "storage" and .name == "objects" and .rows == 1)
' "$work/datos-origen.jsonl" >/dev/null || fail 'No se reconocieron los fixtures.'
fixture_ms=$(( $(date +%s%3N) - started ))

started=$(date +%s%3N)
postgres_backup_client pg_dump --dbname="$source_db" --format=custom |
  encrypt "$archive"
postgres_backup_client pg_dumpall --database=postgres --roles-only --no-role-passwords |
  encrypt "$roles_archive"
backup_ms=$(( $(date +%s%3N) - started ))

started=$(date +%s%3N)
decrypt "$archive" >/dev/null
decrypt "$roles_archive" | awk '
  /^CREATE ROLE anon;$/ { anon = 1 }
  /^CREATE ROLE authenticated;$/ { authenticated = 1 }
  /^CREATE ROLE service_role;$/ { service_role = 1 }
  END { exit !(anon && authenticated && service_role) }
' || fail 'El respaldo cifrado de roles no contiene los roles requeridos.'
integrity_ms=$(( $(date +%s%3N) - started ))

started=$(date +%s%3N)
createdb "${connection[@]}" --maintenance-db=postgres --template=template0 "$restored_db"
restored_created=1
decrypt "$archive" |
  postgres_backup_client pg_restore --dbname="$restored_db" --single-transaction
restore_ms=$(( $(date +%s%3N) - started ))

started=$(date +%s%3N)
"${query[@]}" -d "$restored_db" -f "$schema_sql" > "$work/esquema-restaurado.jsonl"
"${query[@]}" -d "$restored_db" -f "$scripts/fase2-data-fingerprint.sql" > "$work/datos-restaurados.jsonl"
cmp -s "$work/esquema-origen.jsonl" "$work/esquema-restaurado.jsonl" ||
  fail 'La restauración produjo un esquema distinto.'
cmp -s "$work/datos-origen.jsonl" "$work/datos-restaurados.jsonl" ||
  fail 'La restauración produjo datos o secuencias distintos.'
verify_ms=$(( $(date +%s%3N) - started ))

dropdb "${connection[@]}" --maintenance-db=postgres "$restored_db"
restored_created=0
dropdb "${connection[@]}" --maintenance-db=postgres "$source_db"
source_created=0

hash_file() {
  sha256sum < "$1" | cut -d ' ' -f 1
}
jq -n \
  --arg scope 'Supabase local, solo datos sintéticos' \
  --arg passphrase "$key_mode" \
  --arg database_sha256 "$(hash_file "$archive")" \
  --arg roles_sha256 "$(hash_file "$roles_archive")" \
  --arg schema_sha256 "$(hash_file "$work/esquema-origen.jsonl")" \
  --arg data_sha256 "$(hash_file "$work/datos-origen.jsonl")" \
  --argjson archive_bytes "$(stat -c '%s' "$archive")" \
  --argjson roles_bytes "$(stat -c '%s' "$roles_archive")" \
  --argjson fixture_ms "$fixture_ms" --argjson backup_ms "$backup_ms" \
  --argjson integrity_ms "$integrity_ms" --argjson restore_ms "$restore_ms" \
  --argjson verification_ms "$verify_ms" \
  --slurpfile data "$work/datos-origen.jsonl" '
  {
    scope: $scope,
    encryption: "GnuPG AES256 + S2K SHA512",
    passphrase: $passphrase,
    backup: { database_bytes: $archive_bytes, database_sha256: $database_sha256,
      roles_bytes: $roles_bytes, roles_sha256: $roles_sha256 },
    restore: { schema_sha256: $schema_sha256, data_sha256: $data_sha256,
      tables: ([$data[] | select(.kind == "table")] | length),
      rows: ([$data[] | select(.kind == "table") | .rows] | add),
      sequences: ([$data[] | select(.kind == "sequence")] | length),
      schema_matches: true, data_matches: true, disposable_databases_removed: true },
    elapsed_ms: { fixture: $fixture_ms, backup: $backup_ms, integrity: $integrity_ms,
      restore: $restore_ms, verification: $verification_ms }
  }
' | tee "$work/reporte.json"
