FROM python:3.11-slim AS builder

RUN apt-get update && apt-get install -y --no-install-recommends gcc libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --prefix=/install -r /tmp/requirements.txt

FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 postgresql-client curl \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /install /usr/local
COPY . .
RUN chmod +x wait_for_db.sh

RUN addgroup --system --gid 1000 appgroup \
    && adduser --system --uid 1000 --ingroup appgroup --home /app appuser \
    && mkdir -p /app/uploads /tmp \
    && chown -R appuser:appgroup /app /tmp

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -f http://localhost:8000/health/live || exit 1

CMD ["sh", "-c", "\
  set -e && \
  echo '[INIT] Waiting for database...' && \
  ./wait_for_db.sh 20 2 60 && \
  echo '[INIT] Running Alembic migrations...' && \
  alembic upgrade head && \
  echo '[INIT] Running seed_users.py...' && \
  PYTHONPATH=. python seed_users.py --wait-for-db && \
  echo '[INIT] Running connector_catalog_sync.py...' && \
  PYTHONPATH=. python connector_catalog_sync.py && \
  echo '[INIT] Running lab_systems_sync.py...' && \
  PYTHONPATH=. python lab_systems_sync.py && \
  echo '[INIT] Starting server...' && \
  exec uvicorn main:app --host 0.0.0.0 --port 8000"]