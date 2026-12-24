#!/usr/bin/env bash
# Nightly (cron 02:30, as deploy, before the copy of 03:00): voice recordings 3 months after the end of a student's course.
# Whose recordings are deleted is decided by the database, and only if the admin turned it on (page «Команда»).
set -uo pipefail
NOTIFY=${NOTIFY:-/opt/levelline/tools/notify.sh}; ENV=${ENV_FILE:-/opt/levelline/supabase-project/.env}
DOMAIN=$(grep '^SUPABASE_PUBLIC_URL=' "$ENV" | cut -d= -f2)
PUBKEY=$(grep '^SUPABASE_PUBLISHABLE_KEY=' "$ENV" | cut -d= -f2-)
for _ in $(seq 200); do      # one call works about 40 seconds; "more" = there is still something left
  OUT=$(curl -fsS --max-time 120 -X POST -H "apikey: $PUBKEY" -H 'content-type: application/json' -d '{}' "$DOMAIN/functions/v1/voice-cleanup" 2>&1) \
    || { echo "$(date '+%F %T') ошибка: $OUT"; "$NOTIFY" "⚠️ Ночное удаление голосовых не сработало"; exit 1; }
  echo "$(date '+%F %T') $OUT"
  grep -q '"more":true' <<<"$OUT" || break
done
