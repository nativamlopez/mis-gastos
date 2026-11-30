#!/bin/sh
set -e

# Con argumentos ejecuta ese comando, por ejemplo:
#   docker run --rm -it mis-gastos-api python -m app.cli hash-password
if [ "$#" -gt 0 ]; then
    exec "$@"
fi

# Migraciones (y seed) antes de arrancar. Son idempotentes: no hacen nada si ya están aplicadas.
alembic upgrade head

exec uvicorn app.main:app \
    --host 0.0.0.0 \
    --port 8000 \
    --proxy-headers \
    --forwarded-allow-ips '*'
