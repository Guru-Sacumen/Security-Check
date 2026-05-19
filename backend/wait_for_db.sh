#!/bin/bash
set -e

MAX_ATTEMPTS=${1:-40}
DELAY=${2:-2}
TIMEOUT=${3:-120}

echo "[WAIT] Waiting for database..."

if [ -z "$DATABASE_URL" ]; then
  echo "[ERROR] DATABASE_URL not set"
  exit 1
fi

PSQL_URL=$(echo "$DATABASE_URL" | sed 's/+asyncpg//')

START_TIME=$(date +%s)
ATTEMPT=0

while [ $ATTEMPT -lt $MAX_ATTEMPTS ]; do
  ATTEMPT=$((ATTEMPT + 1))
  ELAPSED=$(($(date +%s) - START_TIME))

  if [ $ELAPSED -ge $TIMEOUT ]; then
    echo "[ERROR] Timeout reached (${TIMEOUT}s). Database not ready."
    exit 1
  fi

  echo "[WAIT] Attempt $ATTEMPT/$MAX_ATTEMPTS..."

  if psql "$PSQL_URL" -c "SELECT 1" > /dev/null 2>&1; then
    echo "[WAIT] Database is READY"
    exit 0
  fi

  BACKOFF=$((DELAY * ATTEMPT))
  [ $BACKOFF -gt 10 ] && BACKOFF=10

  echo "[WAIT] Not ready yet, retrying in ${BACKOFF}s..."
  sleep $BACKOFF
done

echo "[ERROR] Database not reachable after $MAX_ATTEMPTS attempts"
exit 1
