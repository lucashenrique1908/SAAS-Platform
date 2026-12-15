#!/usr/bin/env bash
set -euo pipefail
# Only for the disposable CI postgres service, after the TypeORM E2E checks.
[[ "${GITHUB_ACTIONS:-}" == true && "${POSTGRES_HOST:-}:${POSTGRES_PORT:-}" == 127.0.0.1:5433 ]]
[[ "${POSTGRES_USER:-}/${POSTGRES_DB:-}" == saas_test/saas_auth_test ]]
db=(docker exec -i "$1")
sql=("${db[@]}" psql -XAtq -v ON_ERROR_STOP=1 -U saas_test -d saas_auth_test)
[[ "$("${sql[@]}" -c "select current_database() || '/' || current_user")" == saas_auth_test/saas_test ]]
"${sql[@]}" <<'SQL'
CREATE SCHEMA restore_probe;
CREATE TABLE restore_probe.payments(id integer PRIMARY KEY, cents integer NOT NULL CHECK(cents>0));
INSERT INTO restore_probe.payments VALUES (1,599),(2,5990);
SQL
snapshot() {
  "${sql[@]}" -c 'SELECT id,cents FROM restore_probe.payments ORDER BY id'
}
before=$(snapshot)
[[ "$before" == $'1|599\n2|5990' ]]
archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
"${db[@]}" pg_dump -U saas_test -d saas_auth_test -Fc -n restore_probe > "$archive"
sha256sum "$archive"
"${sql[@]}" -c 'ALTER SCHEMA restore_probe RENAME TO original_probe'
"${db[@]}" pg_restore -U saas_test -d saas_auth_test -1 --exit-on-error < "$archive"
[[ "$(snapshot)" == "$before" ]]
[[ "$("${sql[@]}" -c "SELECT count(*) FROM pg_constraint WHERE conrelid='restore_probe.payments'::regclass AND contype IN ('p','c')")" == 2 ]]
echo "Synthetic restore verified for $GITHUB_SHA"
