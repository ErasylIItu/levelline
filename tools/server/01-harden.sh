#!/usr/bin/env bash
# Step 1 on a fresh Ubuntu 24.04 server, as root: ssh root@IP 'bash -s' < tools/server/01-harden.sh
# - user "deploy" with sudo, the same SSH key as root; root and passwords can no longer sign in
# - firewall: only SSH, HTTP, HTTPS are open; fail2ban against password guessing
# - automatic security updates, swap 4 GB, time zone Almaty, Docker
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get update -q
apt-get upgrade -yq
apt-get install -yq ufw fail2ban unattended-upgrades curl ca-certificates gnupg git jq age rclone cron

timedatectl set-timezone Asia/Almaty

# The deploy user gets root's key (put there by the panel when the server was made).
if ! id deploy >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" deploy
  usermod -aG sudo deploy
  echo "deploy ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/90-deploy && chmod 440 /etc/sudoers.d/90-deploy
fi
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
install -m 600 -o deploy -g deploy /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys

# SSH: keys only, no root. Checked before restart so a typo cannot lock us out.
cat > /etc/ssh/sshd_config.d/90-levelline.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
MaxAuthTries 3
X11Forwarding no
AllowUsers deploy
EOF
sshd -t
systemctl reload ssh

ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

cat > /etc/fail2ban/jail.d/sshd.local <<'EOF'
[sshd]
enabled = true
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban

# Security updates by themselves; the server restarts at 04:30 only when an update needs it.
cat > /etc/apt/apt.conf.d/52levelline <<'EOF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
EOF
dpkg-reconfigure -f noninteractive unattended-upgrades

if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
sysctl -w vm.swappiness=10 >/dev/null && echo 'vm.swappiness=10' > /etc/sysctl.d/90-levelline.conf

# Docker from Docker's own repository.
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -q && apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
usermod -aG docker deploy
# Docker writes its own firewall rules past ufw: containers publish ports on 127.0.0.1 only (see 02-supabase.sh).

install -d -m 750 -o root -g deploy /etc/levelline
install -d -m 750 -o deploy -g deploy /opt/levelline /var/backups/levelline
echo "Step 1 done. From now on: ssh -i ~/.ssh/levelline_servercore deploy@$(hostname -I | awk '{print $1}')"
