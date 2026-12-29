#!/usr/bin/env bash
# ==============================================================================
# RaspSMS Angular Frontend — Build & Deploy Script
# ==============================================================================
# Builds the Angular v22 production bundle and publishes static assets to
# WEB_DIR (default: /var/www/sms-app) for Nginx (or FastAPI static fallback).
#
# Usage:
#   sudo ./deploy/deploy-web.sh
#   WEB_DIR=/var/www/sms-app sudo -E ./deploy/deploy-web.sh
# ==============================================================================

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="${WEB_DIR:-/var/www/sms-app}"
APP_STATIC_DIR="${APP_STATIC_DIR:-/opt/sms-app/static}"

cd "${REPO_ROOT}"
if [[ ! -f package-lock.json ]]; then
  echo "[ERROR] package-lock.json is required for reproducible builds." >&2
  exit 1
fi
npm ci --no-audit --no-fund
npm run build

mkdir -p "${WEB_DIR}"
# firmware/ and flasher/ belong to the ESP32 boards and are not part of this build
find "${WEB_DIR:?}" -mindepth 1 -maxdepth 1 ! -name firmware ! -name flasher ! -name '.*' -exec rm -rf {} +
cp -r "${REPO_ROOT}/dist/frontend/browser/"* "${WEB_DIR}/"

if id -u www-data >/dev/null 2>&1; then
  chown -R www-data:www-data "${WEB_DIR}"
fi
chmod -R a+rX "${WEB_DIR}"

if [[ -d "$(dirname "${APP_STATIC_DIR}")" ]]; then
  mkdir -p "${APP_STATIC_DIR}"
  rm -rf "${APP_STATIC_DIR:?}/"*
  cp -r "${REPO_ROOT}/dist/frontend/browser/"* "${APP_STATIC_DIR}/"
fi

echo "[OK] Frontend deployed to ${WEB_DIR}"
