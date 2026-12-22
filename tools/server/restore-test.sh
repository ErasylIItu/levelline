#!/usr/bin/env bash
# Weekly (cron Sunday 05:00, as deploy): proves a copy can really be restored.
# A fresh dump goes into a throwaway Postgres container of the same version, the rows of the main tables are counted
# and compared with the live database; then the container is removed. The result goes to Telegram.
# (The encrypted night copies are opened by the owner's private key only; that is tested by hand, README.)
set -euo pipefail
NOTIFY=/opt/levelline/tools/notify.sh
IMAGE=$(docker inspect supabase-db --format '{{.Config.Image}}')
NAME=levelline-restore-test
TMP=$(mktemp -d)
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap 'rc=$?; cleanup; [ $rc -ne 0 ] && "$NOTIFY" "❌ Проверка восстановления копии НЕ прошла (код $rc)"' EXIT

# The same way backup.sh makes the night copy, and the way a real restore must go (README «Восстановление»):
# as supabase_admin, replacing the empty auth/storage tables of a fresh image (--clean --if-exists).
docker exec supabase-db pg_dump -U supabase_admin -d postgres -Fc > "$TMP/db.dump"
chmod 755 "$TMP"; chmod 644 "$TMP"/*
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=restore-test -v "$TMP:/restore:ro" "$IMAGE" >/dev/null
for _ in $(seq 1 60); do docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 2; done
sleep 5
for r in supabase_realtime_admin supabase_functions_admin; do docker exec "$NAME" psql -U supabase_admin -d postgres -qc "create role $r nologin" >/dev/null 2>&1 || true; done
docker exec "$NAME" pg_restore -U supabase_admin -d postgres --clean --if-exists /restore/db.dump >/dev/null 2>&1 || true   # a few objects of the image only warn

Q="select (select count(*) from auth.users)||'/'||(select count(*) from auth.identities)||'/'||(select count(*) from storage.objects)||'/'||(select count(*) from pilot_private.prototype_workspaces)||'/'||(select count(*) from pilot_private.workspace_lessons)||'/'||(select count(*) from pilot_private.prototype_responses)||'/'||(select count(*) from pilot_private.prototype_roster)"
LIVE=$(docker exec supabase-db psql -U postgres -d postgres -Atc "$Q")
COPY=$(docker exec "$NAME" psql -U supabase_admin -d postgres -Atc "$Q")
[ "$LIVE" = "$COPY" ] || { "$NOTIFY" "❌ Копия восстановилась не вся: живая база $LIVE, копия $COPY (аккаунты/входы/файлы/работы/уроки/ответы/ученики)"; exit 7; }
# The files: 1) every file the database knew before the last copy is named in this month's archives (none was missed);
# 2) copy and restore really work, types of files included, on made-up files in a temporary folder.
CHAIN=$(find /var/backups/levelline/files -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | tail -1)
[ -n "$CHAIN" ] || { "$NOTIFY" "❌ Копии файлов нет"; exit 8; }
LAST=$(date -u -d "@$(( $(stat -c %Y "$CHAIN/state.snar") - 7200 ))" +%FT%TZ)   # 2 h back: the copy itself takes time
docker exec supabase-db psql -U postgres -d postgres -Atc "select 'storage/stub/stub/'||bucket_id||'/'||name||'/'||version from storage.objects where version is not null and coalesce(updated_at, created_at) < '$LAST'" | sort > "$TMP/known"
zcat "$CHAIN"/*.list.gz | sort -u > "$TMP/copied"
MISSED=$(comm -23 "$TMP/known" "$TMP/copied" | wc -l)
[ "$MISSED" = 0 ] || { "$NOTIFY" "❌ В копиях нет $MISSED файлов из $(wc -l < "$TMP/known")"; exit 9; }
/opt/levelline/tools/files-copy-test.sh > "$TMP/files-test" 2>&1 || { "$NOTIFY" "❌ Проверка копий файлов: $(grep -m1 BAD "$TMP/files-test" || tail -1 "$TMP/files-test")"; exit 10; }

"$NOTIFY" "✅ Копия восстанавливается (файлов в копиях: $(wc -l < "$TMP/known"), пропущенных нет): аккаунты/входы/файлы/работы/уроки/ответы/ученики = $COPY"
