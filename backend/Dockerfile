FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    FOTOS_DIR=/data/fotos

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY alembic.ini docker-entrypoint.sh ./
COPY alembic ./alembic
COPY app ./app

# Usuario sin privilegios; /data/fotos es el volumen de las fotos.
RUN useradd --uid 1000 --create-home gastos \
    && mkdir -p /data/fotos \
    && chown -R gastos:gastos /data \
    && sed -i 's/\r$//' docker-entrypoint.sh
USER gastos

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/salud', timeout=4)"

ENTRYPOINT ["sh", "docker-entrypoint.sh"]
