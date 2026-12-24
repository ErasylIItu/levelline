#!/usr/bin/env bash
# Step 3, as deploy, from the project folder on this computer:
#   scp -i ~/.ssh/levelline_servercore tools/server/*.sh deploy@IP:/opt/levelline/tools/   (make the folder first)
#   ssh deploy@IP 'bash /opt/levelline/tools/03-automation.sh'
# Puts the night copy, the deletion of old voice recordings, the 5-minute health check and the weekly restore test into cron.
set -euo pipefail
T=/opt/levelline/tools
chmod 750 "$T"/*.sh
crontab - <<EOF
# Level Line (tools/server/03-automation.sh). Times are Almaty.
30 2 * * * $T/voice-cleanup.sh >> /var/tmp/levelline-voice.log 2>&1
0 3 * * * $T/backup.sh >> /var/backups/levelline/backup.log 2>&1
*/5 * * * * $T/health.sh >> /var/tmp/levelline-health.log 2>&1
0 5 * * 0 $T/restore-test.sh >> /var/backups/levelline/restore-test.log 2>&1
EOF
crontab -l
"$T/notify.sh" "🔔 Уведомления сервера работают"
