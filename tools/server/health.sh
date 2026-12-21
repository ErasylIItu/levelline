#!/usr/bin/env bash
# Every 5 minutes (cron, as deploy): disk, memory, containers, the API answering, the copy not too old.
# A problem is sent to Telegram once, and once more when it is gone (state in /var/tmp/levelline-health).
set -uo pipefail
NOTIFY=/opt/levelline/tools/notify.sh
STATE=/var/tmp/levelline-health; mkdir -p "$STATE"
ENV=/opt/levelline/supabase-project/.env
DOMAIN=$(grep '^SUPABASE_PUBLIC_URL=' "$ENV" | cut -d= -f2)
PUBKEY=$(grep '^SUPABASE_PUBLISHABLE_KEY=' "$ENV" | cut -d= -f2-)   # public key: without it the gateway answers 401

check() {  # check <name> <message if bad> <message when fixed> <command that succeeds when all is fine>
  local name=$1 msg=$2 was=$3; shift 3
  if "$@" >/dev/null 2>&1; then
    [ -f "$STATE/$name" ] && { rm -f "$STATE/$name"; "$NOTIFY" "✅ Починилось: $was"; }
  else
    [ -f "$STATE/$name" ] || { touch "$STATE/$name"; "$NOTIFY" "⚠️ $msg"; }
  fi
}
disk_ok() { [ "$(df --output=pcent / | tail -1 | tr -dc 0-9)" -lt 80 ]; }
mem_ok() { awk '/MemTotal/{t=$2}/MemAvailable/{a=$2}END{exit !(a/t > 0.10)}' /proc/meminfo; }
containers_ok() { ! docker ps -a --filter name=supabase --format '{{.Status}}' | grep -Eqi 'unhealthy|exited|restarting'; }
api_ok() { curl -fsS --max-time 10 -o /dev/null -H "apikey: $PUBKEY" "$DOMAIN/auth/v1/health" && curl -fsS --max-time 10 -o /dev/null -H "apikey: $PUBKEY" -H 'content-type: application/json' -d '{"p_token":"health-check"}' "$DOMAIN/rest/v1/rpc/prototype_invite_info"; }
backup_fresh() { [ -n "$(find /var/backups/levelline -name 'db_*.age' -mmin -1560 | head -1)" ]; }   # 26 h

check disk "Диск заполнен больше чем на 80%" "диск был заполнен больше 80%" disk_ok
check mem "Свободной памяти меньше 10%" "не хватало памяти" mem_ok
check containers "Какой-то контейнер Supabase упал или нездоров" "контейнер Supabase падал" containers_ok
check api "API не отвечает: $DOMAIN" "API не отвечал" api_ok
check backup "Свежей ночной копии нет больше 26 часов" "не было свежей копии" backup_fresh
exit 0
