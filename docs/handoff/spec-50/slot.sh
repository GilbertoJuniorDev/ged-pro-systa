#!/usr/bin/env bash
# Isolated runtime for a worktree slot. Usage: slot.sh <a|b> <createdb|resetdb|api|web|run|stop|info> [cmd...]
set -euo pipefail
SLOT="${1:?slot a|b}"; CMD="${2:?command}"; shift 2
case "$SLOT" in a) WEB=3100; API=3433; RDB=11;; b) WEB=3200; API=3533; RDB=12;; *) echo "slot must be a or b" >&2; exit 2;; esac
HERE="$(cd "${BASH_SOURCE[0]%/*}" && (pwd -W 2>/dev/null || pwd))"
# The kit lives in <repo>/docs/handoff/spec-50; GED_REPO overrides the repo path.
REPO="${GED_REPO:-${HERE%/docs/handoff/spec-50}}"
ROOT="$REPO/.claude/worktrees/slot-$SLOT"
export MSYS_NO_PATHCONV=1
export DATABASE_URL="postgresql://ged_user:ged_password@localhost:5432/ged_slot_$SLOT"
export TEST_DATABASE_URL="postgresql://ged_user:ged_password@localhost:5432/ged_slot_${SLOT}_test"
export REDIS_URL="redis://localhost:6379/$RDB" MONGO_URL="mongodb://localhost:27017/ged_slot_$SLOT"
export JWT_SECRET="slot-only-jwt-secret-0123456789abcdef0123" JWT_REFRESH_SECRET="slot-only-refresh-secret-0123456789abcdef"
export JWT_EXPIRES_IN=8h JWT_REFRESH_EXPIRES_IN=7d
export PORT=$API APP_URL="http://localhost:$WEB" NODE_ENV=development THROTTLE_LIMIT=100000
export S3_BUCKET="ged-slot-$SLOT" S3_REGION=us-east-1 S3_ENDPOINT=http://localhost:9000 S3_FORCE_PATH_STYLE=true
export S3_ACCESS_KEY_ID=minioadmin S3_SECRET_ACCESS_KEY=minioadmin
export UPLOADS_DIR="$HERE/uploads-$SLOT" MAIL_HOST=localhost MAIL_PORT=1025 MAIL_USER= MAIL_PASS= MAIL_FROM=noreply@ged.local
export SEED_ADMIN_EMAIL=visual@ged.local SEED_ADMIN_PASSWORD='Visual-Slot-2026!'
export NEXTAUTH_SECRET=slot-only-nextauth-secret-0123456789 AUTH_SECRET=slot-only-nextauth-secret-0123456789
export NEXTAUTH_URL="http://localhost:$WEB" AUTH_URL="http://localhost:$WEB" AUTH_TRUST_HOST=true
export NEXT_PUBLIC_API_URL="http://localhost:$API" API_INTERNAL_URL="http://localhost:$API" BASE_URL="http://localhost:$WEB"
export NEXT_TELEMETRY_DISABLED=1
psqlc() { docker exec ged-db psql -U ged_user -d postgres -v ON_ERROR_STOP=1 -Atc "$1"; }
stop_slot() { powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { \$_.CommandLine -match 'worktrees[\\\\/]slot-$SLOT[\\\\/]' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force -ErrorAction SilentlyContinue }; Get-NetTCPConnection -State Listen -LocalPort $WEB,$API -ErrorAction SilentlyContinue | Select-Object LocalPort,OwningProcess; exit 0"; }
case "$CMD" in
  createdb) [ -n "$(psqlc "select 1 from pg_database where datname='ged_slot_$SLOT'")" ] || psqlc "create database ged_slot_$SLOT"
    docker run --rm --network container:ged-minio-dev --entrypoint /bin/sh pgsty/mc:RELEASE.2026-10-26T00-00-00Z -c "mc alias set l http://localhost:9000 minioadmin minioadmin >/dev/null && mc mb --ignore-existing l/ged-slot-$SLOT && mc version enable l/ged-slot-$SLOT";;
  resetdb) stop_slot; psqlc "drop database if exists ged_slot_$SLOT with (force)"; psqlc "create database ged_slot_$SLOT";;
  api) cd "$ROOT/apps/api"; exec pnpm dev;;
  web) cd "$ROOT/apps/web"; unset PORT; exec pnpm exec next dev --port $WEB;;
  run) cd "$ROOT"; unset PORT; exec "$@";;
  stop) stop_slot;;
  info) echo "root=$ROOT web=$WEB api=$API db=ged_slot_$SLOT";;
  *) echo "unknown command" >&2; exit 2;;
esac
