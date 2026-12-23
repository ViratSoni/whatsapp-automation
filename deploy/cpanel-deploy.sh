#!/usr/bin/env bash
set -euo pipefail

# Ensure CloudLinux / cPanel Node.js 20 and PHP binaries are on PATH
export PATH="/opt/alt/alt-nodejs20/root/usr/bin:/opt/cpanel/ea-nodejs20/bin:/opt/cpanel/ea-php82/root/usr/bin:/usr/local/bin:$PATH"

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
PHP_BIN="${PHP_BIN:-php}"
COMPOSER_BIN="${COMPOSER_BIN:-composer}"

echo "==> Deploying WhatsApp Automation in $APP_DIR"

BACKEND_DIR="$APP_DIR/backend"
SERVICE_DIR="$APP_DIR/whatsapp-service"

mkdir -p \
  "$BACKEND_DIR/storage/app/public/whatsapp-media" \
  "$BACKEND_DIR/storage/framework/cache/data" \
  "$BACKEND_DIR/storage/framework/sessions" \
  "$BACKEND_DIR/storage/framework/views" \
  "$BACKEND_DIR/storage/logs" \
  "$BACKEND_DIR/bootstrap/cache"

chmod -R 775 "$BACKEND_DIR/storage" "$BACKEND_DIR/bootstrap/cache" || true

cleanup() {
    cd "$BACKEND_DIR" && $PHP_BIN artisan up >/dev/null 2>&1 || true
}
trap cleanup EXIT

cd "$BACKEND_DIR"

if [ ! -f ".env" ]; then
    echo "ERROR: $BACKEND_DIR/.env is missing. Create production .env on the server first."
    exit 1
fi

$PHP_BIN artisan down --retry=30 || true

echo "==> Installing PHP production dependencies..."
$COMPOSER_BIN install --no-dev --no-interaction --prefer-dist --optimize-autoloader

echo "==> Running database migrations..."
$PHP_BIN artisan migrate --force

if [ ! -L "$BACKEND_DIR/public/storage" ]; then
    $PHP_BIN artisan storage:link || true
fi

echo "==> Refreshing Laravel caches..."
$PHP_BIN artisan optimize:clear
$PHP_BIN artisan config:cache
$PHP_BIN artisan route:cache
$PHP_BIN artisan view:cache
$PHP_BIN artisan queue:restart || true

$PHP_BIN artisan up

echo "==> Updating whatsapp-service dependencies..."
cd "$SERVICE_DIR"
if command -v npm >/dev/null 2>&1; then
    npm ci --omit=dev
else
    echo "WARNING: npm not found on PATH; skipping npm ci."
fi

if command -v pm2 >/dev/null 2>&1; then
    echo "==> Reloading whatsapp-service via PM2..."
    if pm2 describe whatsapp-service >/dev/null 2>&1; then
        pm2 reload whatsapp-service --update-env
    else
        pm2 start src/index.js --name whatsapp-service
    fi
    pm2 save
elif [ -f ".env" ] && command -v node >/dev/null 2>&1; then
    echo "==> Restarting standalone whatsapp-service process..."
    pkill -f "$SERVICE_DIR/src/index.js" >/dev/null 2>&1 || true
    sleep 1
    nohup "$(command -v node)" "$SERVICE_DIR/src/index.js" >> "$SERVICE_DIR/service.log" 2>&1 < /dev/null &
    sleep 2
    curl -s http://127.0.0.1:3001/health || true
else
    echo "WARNING: node or .env missing; start whatsapp-service manually."
fi

echo "==> Deployment complete!"
