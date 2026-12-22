#!/usr/bin/env bash
# Nightly copy (cron 03:00, as deploy): the database and the files (lesson videos, voice and photo answers).
# 1. pg_dump of the whole database (custom format) + the roles
# 2. the Storage folder (both buckets): files-copy.sh, once a month everything, every other night only the new files
# 3. both encrypted with age for the owner's PUBLIC key: the server cannot read its own copies;
#    the private key stays with the owner (README, part «Ключ копий»)
# 4. database copies: kept here 7 days, sent to the second provider (rclone remote "copy2"), deleted there after 14 days;
#    file copies: moved to the second provider, 2 months kept there (without it: this month stays here)
# 5. a Telegram message: done with sizes, or what went wrong
set -euo pipefail
OUT=/var/backups/levelline
RECIPIENT_FILE=/etc/levelline/backup-recipient.txt     # the age public key, one line "age1..."
STAMP=$(date +%Y-%m-%d_%H%M)
NOTIFY=/opt/levelline/tools/notify.sh
PLAIN=""
trap 'rc=$?; [ -n "$PLAIN" ] && rm -f "$PLAIN"; [ $rc -ne 0 ] && "$NOTIFY" "❌ Ночная копия НЕ сделана (шаг: ${STEP:-?}, код $rc). Нужно проверить."' EXIT

STEP="ключ"; [ -s "$RECIPIENT_FILE" ] || { echo "no $RECIPIENT_FILE"; exit 3; }
STEP="место"; FREE=$(df --output=avail -BG "$OUT" | tail -1 | tr -dc 0-9); [ "$FREE" -gt 5 ] || exit 4

STEP="база"
PLAIN=$(mktemp -p "$OUT" .db.XXXXXX)
# supabase_admin, not postgres: only it owns auth and storage, and restore-test.sh proved a postgres-made copy loses the accounts
docker exec supabase-db pg_dump -U supabase_admin -d postgres -Fc > "$PLAIN"
# The copy must be readable before it is encrypted: pg_restore lists what is inside.
# (grep -c reads to the end: grep -q would stop early, break the pipe and pipefail would call it a failure)
LIST=$(docker exec -i supabase-db pg_restore --list < "$PLAIN") || { STEP="копия базы не читается"; exit 6; }
for t in 'pilot_private prototype_workspaces' 'auth users' 'storage objects'; do
  printf '%s\n' "$LIST" | grep -c "TABLE DATA $t " >/dev/null || { STEP="в копии нет таблицы $t"; exit 6; }
done
/usr/local/bin/age -R "$RECIPIENT_FILE" < "$PLAIN" > "$OUT/db_$STAMP.dump.age"
rm -f "$PLAIN"
docker exec supabase-db pg_dumpall -U supabase_admin --roles-only \
  | /usr/local/bin/age -R "$RECIPIENT_FILE" > "$OUT/roles_$STAMP.sql.age"

STEP="файлы"
FILES=$(/opt/levelline/tools/files-copy.sh)

STEP="проверка"
for f in "$OUT"/*_"$STAMP".*.age; do [ -s "$f" ] || exit 5; done
DB=$(du -h "$OUT/db_$STAMP.dump.age" | cut -f1)

STEP="старые копии"
find "$OUT" -maxdepth 1 -name '*.age' -mtime +7 -delete

STEP="второе место"
REMOTE="не настроено"
if rclone listremotes 2>/dev/null | grep -q '^copy2:'; then
  rclone copy "$OUT" "copy2:levelline-backups/$(hostname)" --include "*_$STAMP.*" --retries 5 -q
  rclone delete "copy2:levelline-backups/$(hostname)" --max-depth 1 --min-age 14d -q || true   # a key without the right to delete is safer
  REMOTE="отправлено"
fi

STEP=""
"$NOTIFY" "✅ Ночная копия готова: база $DB (второе место: $REMOTE); файлы: $FILES"
