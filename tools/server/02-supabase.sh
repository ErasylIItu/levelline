#!/usr/bin/env bash
# Step 2, as deploy: ssh deploy@IP 'bash -s' < tools/server/02-supabase.sh   (optional: API_DOMAIN=api.example.com SITE_URL=...)
# Self-hosted Supabase through its official setup (latest self-hosted release tag; secrets and the new
# sb_publishable / sb_secret keys made by its own utils), then our protection on top:
# - every container port listens on 127.0.0.1 only: from outside only Caddy (80/443) and SSH are reachable
# - Caddy lets through only the API the site uses (auth, rest, storage, functions, realtime); Studio is NOT public,
#   open it through an SSH tunnel: ssh -L 8000:127.0.0.1:8000 deploy@IP, then http://127.0.0.1:8000
# - secrets stay in /opt/levelline/supabase-project/.env (chmod 600), never in git
set -euo pipefail
BASE=/opt/levelline
DIR=$BASE/supabase-project
IP=$(curl -fsS --max-time 10 https://api.ipify.org)
API_DOMAIN=${API_DOMAIN:-${IP//./-}.sslip.io}     # a real HTTPS name even before we have a domain
SITE_URL=${SITE_URL:-https://levelline.pages.dev}

if [ ! -f "$DIR/.env" ]; then
  cd "$BASE"
  curl -fsSL https://raw.githubusercontent.com/supabase/supabase/master/docker/setup.sh -o /tmp/supabase-setup.sh
  sh /tmp/supabase-setup.sh -y --skip-deps --project-dir supabase-project
fi
cd "$DIR"
chmod 600 .env
echo "supabase self-hosted base: $(cat .supabase-version 2>/dev/null || echo unknown)"

set_env() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
set_env SUPABASE_PUBLIC_URL "https://$API_DOMAIN"
set_env API_EXTERNAL_URL "https://$API_DOMAIN/auth/v1"
set_env SITE_URL "$SITE_URL"
set_env ADDITIONAL_REDIRECT_URLS "$SITE_URL/**,http://127.0.0.1:8793/**"
set_env ENABLE_EMAIL_AUTOCONFIRM false
set_env ENABLE_ANONYMOUS_USERS false
set_env ENABLE_PHONE_SIGNUP false
set_env ENABLE_PHONE_AUTOCONFIRM false
# The S3 door of Storage: the example file ships fixed keys, new ones here.
set_env S3_PROTOCOL_ACCESS_KEY_ID "$(openssl rand -hex 16)"
set_env S3_PROTOCOL_ACCESS_KEY_SECRET "$(openssl rand -hex 32)"
# SMTP (Brevo) is entered by the owner later: tools/server/README.md, part «Письма».

# Ports on 127.0.0.1 only. Docker would otherwise open them to the internet past ufw.
cat > docker-compose.override.yml <<'EOF'
services:
  api-gw:
    ports: !override
      - "127.0.0.1:8000:8000"
  supavisor:
    ports: !override
      - "127.0.0.1:5432:5432"
      - "127.0.0.1:6543:6543"
EOF
grep -q 'docker-compose.override.yml' .env || sed -i 's|^COMPOSE_FILE=\(.*\)$|COMPOSE_FILE=\1:docker-compose.override.yml|' .env

docker compose pull -q
docker compose up -d

# Caddy: HTTPS with Let's Encrypt, only the API paths, the rest is 404.
if ! command -v caddy >/dev/null; then
  sudo apt-get install -yq debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | sudo gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -q && sudo apt-get install -yq caddy
fi
sudo tee /etc/caddy/Caddyfile >/dev/null <<EOF
$API_DOMAIN {
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options nosniff
		-Server
	}
	@api path /auth/v1/* /rest/v1/* /storage/v1/* /functions/v1/* /realtime/v1/*
	handle @api {
		reverse_proxy 127.0.0.1:8000
	}
	handle {
		respond 404
	}
}
EOF
sudo systemctl reload caddy || sudo systemctl restart caddy

# Nothing but SSH and Caddy may listen on the outside.
sleep 30
OPEN=$(sudo ss -Htlnp | awk '{print $4}' | grep -Ev '^(127\.|\[::1\]|\[?::ffff:127)' | grep -Ev ':(22|80|443)$' || true)
if [ -n "$OPEN" ]; then echo "STOP: ports open to the internet:"; echo "$OPEN"; exit 1; fi

echo "Supabase is up: https://$API_DOMAIN"
echo "Public key for the site (may be shown): $(grep '^SUPABASE_PUBLISHABLE_KEY=' .env | cut -d= -f2)"
docker compose ps --format 'table {{.Name}}\t{{.Status}}'
