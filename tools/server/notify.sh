#!/usr/bin/env bash
# Sends one message to the Telegram chat of the owner: notify.sh "text".
# The bot token and chat id live in /etc/levelline/telegram.env (made by the owner, see README), never in git.
set -uo pipefail
CONF=/etc/levelline/telegram.env
[ -r "$CONF" ] || { echo "no $CONF: message not sent: $*" >&2; exit 0; }
# shellcheck disable=SC1090
. "$CONF"
[ -n "${TELEGRAM_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ] || exit 0
curl -fsS --max-time 15 -o /dev/null "https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage" \
  --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
  --data-urlencode "text=[$(hostname)] $*" || echo "telegram failed: $*" >&2
