#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/nasr-anbar"
BACKUP_DIR="/root/backups/nasr-anbar"
DATE=$(date +%F_%H-%M)

echo "=========================================="
echo "  Nasr Warehouse System - Safe VPS Update"
echo "=========================================="

mkdir -p "${BACKUP_DIR}"
if [ -f "${APP_DIR}/prisma/dev.db" ]; then
  sqlite3 "${APP_DIR}/prisma/dev.db" ".backup '${BACKUP_DIR}/pre-update-${DATE}.db'"
  echo "✅ Database backed up to ${BACKUP_DIR}/pre-update-${DATE}.db"
fi

cd "${APP_DIR}"
tar -xzf /root/nasr-anbar-deploy.tar.gz -C "${APP_DIR}"

# Ensure ADMIN_RECOVERY_CODE exists in .env
if ! grep -q "ADMIN_RECOVERY_CODE" .env; then
  echo 'ADMIN_RECOVERY_CODE="NASR-ADMIN-1405"' >> .env
fi

# Ensure admin is active
sqlite3 prisma/dev.db "UPDATE User SET isActive = 1 WHERE username = 'admin';" || true

npm install
npx prisma db push --accept-data-loss
pm2 stop nasr-anbar || true
rm -rf .next
NODE_OPTIONS="--max-old-space-size=1536" npm run build

pm2 restart nasr-anbar --update-env || pm2 start npm --name "nasr-anbar" -- start
pm2 save

echo "✅ VPS Update Complete!"
