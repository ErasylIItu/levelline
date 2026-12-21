# Сервер в Казахстане: установка, защита, копии, уведомления

Скрипты для сервера Servercore (Ubuntu 24.04). Запускает Claude с этого компьютера по SSH-ключу `~/.ssh/levelline_servercore`.
Секреты (пароли базы, токен бота, ключи хранилища) в git не попадают никогда.

## Порядок

| Шаг | Кто | Что |
|---|---|---|
| 0 | Владелец | В панели Servercore создаёт сервер: kz-1a, 4 vCPU, 8 ГБ, сетевой диск 100 ГБ, публичный IP, Ubuntu 24.04, SSH-ключ из `~/.ssh/levelline_servercore.pub`. Присылает IP |
| 1 | Claude | `ssh -i ~/.ssh/levelline_servercore root@IP 'bash -s' < tools/server/01-harden.sh` — пользователь deploy, вход только по ключу, root закрыт, firewall (22/80/443), fail2ban, обновления безопасности, swap, Docker |
| 2 | Claude | `ssh deploy@IP 'bash -s' < tools/server/02-supabase.sh` — своя копия Supabase, все порты только внутри сервера, снаружи только HTTPS через Caddy и только API сайта. Studio — только через SSH-туннель |
| 3 | Владелец | Telegram-бот и ключ копий (ниже) |
| 4 | Claude | Копирует скрипты в `/opt/levelline/tools/`, запускает `03-automation.sh` — ночные копии 03:00, проверка здоровья каждые 5 минут, проверка восстановления по воскресеньям 05:00 |
| 5 | Владелец + Claude | Второе место для копий (Яндекс, Караганда): аккаунт и ключи — владелец, настройка `rclone` — Claude |

## Telegram-бот (владелец, 3 минуты)

1. В Telegram открыть **@BotFather** → `/newbot` → имя, например `LevelLine Server` → получить токен.
2. Написать своему боту любое сообщение.
3. Открыть в браузере `https://api.telegram.org/bot<ТОКЕН>/getUpdates` и найти `"chat":{"id":...}` — это номер чата.
4. На сервере (Claude даст точную команду с адресом) выполнить **самому**:
   ```
   sudo install -m 640 -g deploy /dev/stdin /etc/levelline/telegram.env <<'EOF'
   TELEGRAM_TOKEN=токен
   TELEGRAM_CHAT_ID=номер
   EOF
   ```
Токен не присылать в чат Claude и никуда не публиковать.

## Ключ копий (владелец, один раз)

Копии шифруются так, что сам сервер их прочитать не может: открыть их можно только закрытым ключом владельца.
1. На своём компьютере: `winget install FiloSottile.age`, затем `age-keygen -o levelline-backup-key.txt`.
2. Файл `levelline-backup-key.txt` — это **закрытый ключ**. Хранить в двух местах вне сервера (флешка + менеджер паролей). Потерян ключ — копии не открыть.
3. Строку `Public key: age1...` (открытая часть, её показывать можно) положить на сервер в `/etc/levelline/backup-recipient.txt`.
**Версия age.** В Ubuntu 24.04 age 1.1.1 не понимает постквантовые ключи `age1pq1…`, поэтому на сервере стоит официальная age v1.4.0 в `/usr/local/bin` (поставлена 2026-12-21, sha256 `63d2f666…867cd`). Её не обновляют автообновления Ubuntu: раз в полгода проверять github.com/FiloSottile/age/releases.

4. Один раз проверить вручную: скачать одну копию и открыть `age -d -i levelline-backup-key.txt db_....dump.age > db.dump`.

## Восстановление (проверено 2026-12-21)

Копию делает и восстанавливает только `supabase_admin`: у `postgres` нет прав на схемы `auth` и `storage`, и восстановленная им копия теряет все аккаунты (проверено: 0 из 1011).
1. Расшифровать у себя: `age -d -i levelline-backup-key.txt db_….dump.age > db.dump` (и `storage_….tar.age` > `storage.tar`).
2. На чистом сервере поставить Supabase (`02-supabase.sh`), остановить всё кроме `db`.
3. Создать роли, которых нет в чистом образе: `create role supabase_realtime_admin nologin; create role supabase_functions_admin nologin;`
4. `pg_restore -U supabase_admin -d postgres --clean --if-exists db.dump` — несколько предупреждений про объекты образа нормальны.
5. Распаковать `storage.tar` в `volumes/`, поднять всё, сверить числа как в `restore-test.sh`.

## Что приходит в Telegram

- ✅ / ❌ ночная копия (размеры базы и файлов, ушла ли во второе место)
- ⚠️ диск больше 80%, памяти меньше 10%, упал контейнер, API не отвечает, нет свежей копии больше 26 часов — один раз, и ✅ когда прошло
- ✅ / ❌ еженедельная проверка, что копия восстанавливается (сравнение числа аккаунтов, работ, уроков, ответов)

Если упадёт **весь** сервер, он сам об этом не сообщит. Для этого нужна внешняя проверка (второй сервер или бесплатный сервис проверки сайтов) — настраивается после теста.

## Письма (SMTP)

Настройки Brevo вписывает владелец в `/opt/levelline/supabase-project/.env` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_ADMIN_EMAIL`, `SMTP_SENDER_NAME`), затем Claude перезапускает `auth`.
