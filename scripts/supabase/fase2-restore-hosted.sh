#!/usr/bin/env bash
set +x
set -euo pipefail
umask 077
finished_at_start=$(date +%s%3N)

scripts=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
backup=$(realpath -- "${1:?Indica el directorio del respaldo cifrado.}")
fd=${FASE2_BACKUP_PASSPHRASE_FD:?Indica el descriptor privado de la frase.}
[[ $fd =~ ^[0-9]+$ ]]
IFS= read -r -u "$fd" passphrase || [[ -n $passphrase ]]
[[ ${#passphrase} -ge 32 ]]
cd -- "$backup"
sha256sum --check --strict checksums.sha256 >&2
work=$(mktemp -d "/run/user/$(id -u)/expresiones-restore.XXXXXX")
container="expresiones-fase2-isolated-${BASHPID}-${RANDOM}"
created=0
cleanup() {
  local status=$? errors=0
  if [[ $created == 1 ]]; then podman rm -f "$container" >/dev/null || errors=1; fi
  rm -rf -- "$work" || errors=1
  unset passphrase
  (( status == 0 )) || exit "$status"
  exit "$errors"
}
trap cleanup EXIT
mkdir -m 700 "$work/gnupg"

decrypt() {
  gpg --no-options --homedir "$work/gnupg" --batch --no-tty --quiet --pinentry-mode loopback \
    --no-symkey-cache --passphrase-fd 3 --decrypt "$backup/$1" 3<<< "$passphrase"
}

db=exp_fase2_real_restore
image=public.ecr.aws/supabase/postgres:17.12.0.006
podman run --pull=never --rm -d --name "$container" --network none \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,size=768m --security-opt=no-new-privileges \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_PASSWORD=synthetic-restore-only \
  "$image" postgres -D /etc/postgresql -c 'listen_addresses=' \
  -c "cron.database_name=$db" -c cron.launch_active_jobs=off >/dev/null
created=1
for attempt in $(seq 1 30); do
  if podman logs "$container" 2>&1 | grep -F 'PostgreSQL init process complete; ready for start up.' >/dev/null && \
    podman exec "$container" pg_isready -U supabase_admin >/dev/null 2>&1; then break; fi
  sleep 1
done
[[ $(podman inspect --format '{{.HostConfig.NetworkMode}}' "$container") == none ]]
podman exec "$container" pg_isready -U supabase_admin >&2

psql_local=(podman exec -i "$container" psql -X -qAt -v ON_ERROR_STOP=1 -U supabase_admin)
decrypt roles-sin-contrasenas.sql.gpg | python3 "$scripts/fase2-restore-ddl.py" roles | "${psql_local[@]}" -d postgres >/dev/null
podman exec "$container" createdb -U supabase_admin -T template0 "$db"
decrypt huella-esquema.json.gpg > "$work/source-schema.json"
decrypt huella-datos.jsonl.gpg > "$work/source-data.jsonl"
# The hosted ensure_rls trigger needs its function owner elevated while being created.
"${psql_local[@]}" -d postgres -c 'ALTER ROLE postgres SUPERUSER'
started=$(date +%s%3N)
decrypt esquema-y-datos.dump.gpg |
  pg_restore --no-subscriptions --exit-on-error --file=- |
  python3 "$scripts/fase2-restore-ddl.py" extensions "$work/source-schema.json" |
  podman exec -i -e 'PGOPTIONS=-c session_preload_libraries=' "$container" \
    psql -X -q --set ON_ERROR_STOP=1 --single-transaction -U supabase_admin -d "$db" -f - > "$work/restore.log" 2>&1 || {
    printf 'Falló la restauración aislada. SQLSTATE y resumen del error:\n' >&2
    grep -m1 -oE 'ERROR:  [a-zA-Z0-9 _-]+' "$work/restore.log" >&2 || true
    exit 1
  }
restore_ms=$(( $(date +%s%3N) - started ))
"${psql_local[@]}" -d postgres -c 'ALTER ROLE postgres NOSUPERUSER'
"${psql_local[@]}" -d "$db" < "$scripts/fase2-schema-fingerprint.sql" > "$work/restored-schema.json"
"${psql_local[@]}" -d "$db" < "$scripts/fase2-data-fingerprint.sql" > "$work/restored-data.jsonl"
cmp -s "$work/source-schema.json" "$work/restored-schema.json" || { printf 'La huella de esquema difiere.\n' >&2; exit 1; }
cmp -s "$work/source-data.jsonl" "$work/restored-data.jsonl" || { printf 'La huella de datos difiere.\n' >&2; exit 1; }
jq -s --argjson elapsed "$restore_ms" --argjson total "$(( $(date +%s%3N) - finished_at_start ))" \
  --arg schemaSha "$(sha256sum < "$work/restored-schema.json" | cut -d ' ' -f1)" \
  --arg dataSha "$(sha256sum < "$work/restored-data.jsonl" | cut -d ' ' -f1)" \
  '{restoreMs:$elapsed, verificationMs:$total, schemaSha256:$schemaSha, dataSha256:$dataSha,
    tables:([.[]|select(.kind=="table")]|length), rows:([.[]|select(.kind=="table")|.rows]|add),
    sequences:([.[]|select(.kind=="sequence")]|length)}' "$work/restored-data.jsonl"
