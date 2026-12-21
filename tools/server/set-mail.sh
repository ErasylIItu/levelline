#!/usr/bin/env bash
# Mail for sign-up codes and password reset (Supabase Auth -> SMTP, Brevo). The OWNER runs it; nothing secret is shown or saved elsewhere.
#   From the laptop (PowerShell):  ssh -t -i ~/.ssh/levelline_servercore deploy@213.148.5.185 "bash /opt/levelline/tools/set-mail.sh"
# Asks for the Brevo SMTP login, the SMTP key (hidden while typing), the sender address confirmed in Brevo and the sender name,
# writes them into the Supabase .env (a copy of the old file is kept as .env.before-mail), restarts only auth,
# and checks that auth is healthy again.
set -euo pipefail
DIR=/opt/levelline/supabase-project
ENV="$DIR/.env"
[ -w "$ENV" ] || { echo "Нет доступа к $ENV"; exit 1; }

echo "Настройка писем (Brevo). Данные: Brevo -> SMTP & API -> вкладка SMTP."
read -r -p "SMTP-сервер [smtp-relay.brevo.com]: " HOST;  HOST=${HOST:-smtp-relay.brevo.com}
read -r -p "Порт [587]: " PORT;                          PORT=${PORT:-587}
read -r -p "Логин SMTP (вида 1234abc@smtp-brevo.com): " USER_
read -r -s -p "Ключ SMTP (не будет виден при вводе): " PASS; echo
read -r -p "Адрес отправителя (подтверждён в Brevo): " FROM
read -r -p "Имя отправителя [Level Line]: " NAME;          NAME=${NAME:-Level Line}
for v in HOST PORT USER_ PASS FROM; do [ -n "${!v}" ] || { echo "Пустое значение: $v. Ничего не изменено."; exit 1; }; done
case "$PORT" in *[!0-9]*) echo "Порт должен быть числом. Ничего не изменено."; exit 1;; esac

cp -p "$ENV" "$ENV.before-mail"
setv() {   # setv NAME VALUE: replace the line NAME=... (or add it), the value is written as is
  local tmp; tmp=$(mktemp)
  awk -v k="$1" -v val="$2" 'BEGIN{done=0} index($0, k"=")==1 {print k"="val; done=1; next} {print} END{if(!done) print k"="val}' "$ENV" > "$tmp"
  cat "$tmp" > "$ENV"; rm -f "$tmp"
}
setv SMTP_HOST "$HOST"; setv SMTP_PORT "$PORT"; setv SMTP_USER "$USER_"; setv SMTP_PASS "$PASS"
setv SMTP_ADMIN_EMAIL "$FROM"; setv SMTP_SENDER_NAME "$NAME"
unset PASS

cd "$DIR"
docker compose up -d auth >/dev/null 2>&1 || sudo docker compose up -d auth >/dev/null
for i in $(seq 1 30); do
  if curl -fsS -o /dev/null http://127.0.0.1:8000/auth/v1/health -H "apikey: $(grep '^SUPABASE_PUBLISHABLE_KEY=' "$ENV" | cut -d= -f2-)"; then
    echo "Готово: письма настроены, auth работает. Старые настройки: $ENV.before-mail"; exit 0; fi
  sleep 2
done
echo "auth не поднялся за минуту. Вернуть как было: cp $ENV.before-mail $ENV && docker compose up -d auth"; exit 1
