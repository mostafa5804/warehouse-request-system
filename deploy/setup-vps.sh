#!/usr/bin/env bash
set -euo pipefail

DOMAIN="warehouse.example.com"
APP_DIR="/var/www/nasr-anbar"
BACKUP_DIR="/root/backups/nasr-anbar"

echo "=========================================="
echo "  Nasr Warehouse System - VPS Installer"
echo "  Domain: https://${DOMAIN}"
echo "=========================================="

# 1. Create 2GB Swap (prevents OOM on 2GB RAM VPS during Next.js build)
if [ ! -f /swapfile ]; then
  echo "[1/7] Creating 2GB swap file..."
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 2. System packages & Node.js 22 LTS
echo "[2/7] Installing system packages, Node.js 22, Nginx, Certbot..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git nginx certbot python3-certbot-nginx sqlite3 openssl

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

npm install -g pm2

# 3. Extract project if archive exists in /root/nasr-anbar-deploy.tar.gz
echo "[3/7] Preparing application directory (${APP_DIR})..."
mkdir -p "${APP_DIR}"
if [ -f /root/nasr-anbar-deploy.tar.gz ]; then
  tar -xzf /root/nasr-anbar-deploy.tar.gz -C "${APP_DIR}"
fi

cd "${APP_DIR}"

# 4. Production .env with strong random JWT_SECRET
if [ ! -f .env ]; then
  JWT_RAND=$(openssl rand -hex 32)
  cat > .env <<EOF
DATABASE_URL="file:./dev.db"
JWT_SECRET="${JWT_RAND}"
USE_HTTPS="true"
EOF
  echo "Created production .env with strong JWT_SECRET"
fi

# 5. Install dependencies, initialize DB, set QR publicBaseUrl, and build
echo "[4/7] Installing npm packages and building production app..."
npm install
npx prisma db push

# Only seed if database has no users yet
USER_COUNT=$(sqlite3 prisma/dev.db "SELECT COUNT(*) FROM User;" 2>/dev/null || echo "0")
if [ "${USER_COUNT}" = "0" ]; then
  npm run db:seed
fi

# Set default QR publicBaseUrl to https://warehouse.example.com
sqlite3 prisma/dev.db "UPDATE SystemSetting SET publicBaseUrl='https://${DOMAIN}' WHERE id='default' AND (publicBaseUrl IS NULL OR publicBaseUrl='');" || true

NODE_OPTIONS="--max-old-space-size=1536" npm run build

# 6. Start with PM2
echo "[5/7] Starting service with PM2..."
pm2 delete nasr-anbar 2>/dev/null || true
pm2 start npm --name "nasr-anbar" -- start
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

# 7. Configure Nginx Reverse Proxy
echo "[6/7] Configuring Nginx for ${DOMAIN}..."
cat > "/etc/nginx/sites-available/${DOMAIN}" <<EOF
server {
    listen 80;
    server_name ${DOMAIN};

    client_max_body_size 15M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
    }
}
EOF

ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

# 8. Daily Automatic Backup Cron (keeps last 14 days)
echo "[7/7] Setting up daily automatic backups at 03:00..."
mkdir -p "${BACKUP_DIR}"
cat > /usr/local/bin/backup-nasr-anbar.sh <<EOF
#!/usr/bin/env bash
DATE=\$(date +%F_%H-%M)
mkdir -p "${BACKUP_DIR}"
sqlite3 "${APP_DIR}/prisma/dev.db" ".backup '${BACKUP_DIR}/dev-\${DATE}.db'"
if [ -d "${APP_DIR}/public/uploads" ]; then
  tar -czf "${BACKUP_DIR}/uploads-\${DATE}.tar.gz" -C "${APP_DIR}/public" uploads
fi
find "${BACKUP_DIR}" -type f -mtime +14 -delete
EOF
chmod +x /usr/local/bin/backup-nasr-anbar.sh
(crontab -l 2>/dev/null | grep -v backup-nasr-anbar.sh; echo "0 3 * * * /usr/local/bin/backup-nasr-anbar.sh") | crontab -

echo ""
echo "=========================================="
echo "  INSTALLATION COMPLETE!"
echo "  App running on: http://${DOMAIN}"
echo "  Next: For HTTPS (Let's Encrypt), run:"
echo "  certbot --nginx -d ${DOMAIN}"
echo "  (Note: If Cloudflare Proxy is ON with Flexible/Full SSL,"
echo "   https://${DOMAIN} may already work immediately!)"
echo "=========================================="
