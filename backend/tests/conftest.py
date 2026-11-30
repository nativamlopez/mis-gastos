"""Los tests usan una base PostgreSQL aparte (gastos_test) creada desde las migraciones.

Cada test corre dentro de una transacción que se deshace al final, así que siempre
arranca con el seed: medios Efectivo y QR / Transferencia; monedas BOB (por defecto) y USD.
"""
import os
import tempfile
import uuid
from datetime import date
from pathlib import Path

import bcrypt

CLAVE_TEST = "clave-de-prueba"
TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://gastos:gastos@127.0.0.1:5442/gastos_test"
)

# Debe quedar configurado antes de importar la app.
os.environ.update(
    {
        "DATABASE_URL": TEST_DATABASE_URL,
        "APP_USUARIO": "jefe",
        "APP_PASSWORD_HASH": bcrypt.hashpw(CLAVE_TEST.encode(), bcrypt.gensalt(rounds=4)).decode(),
        "JWT_SECRET": "secreto-de-prueba-" + "x" * 32,
        "COOKIE_SECURE": "false",
        "API_DOCS": "false",
        "FOTOS_DIR": tempfile.mkdtemp(prefix="fotos_test_"),
    }
)

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.db import get_db  # noqa: E402
from app.main import app  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _crear_bd_de_prueba() -> None:
    url = make_url(TEST_DATABASE_URL)
    admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as conexion:
        existe = conexion.scalar(
            text("SELECT 1 FROM pg_database WHERE datname = :nombre"), {"nombre": url.database}
        )
        if not existe:
            conexion.execute(text(f'CREATE DATABASE "{url.database}"'))
    admin.dispose()


@pytest.fixture(scope="session")
def engine():
    _crear_bd_de_prueba()
    eng = create_engine(TEST_DATABASE_URL)
    with eng.begin() as conexion:
        conexion.execute(text("DROP SCHEMA public CASCADE"))
        conexion.execute(text("CREATE SCHEMA public"))
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.attributes["configurar_logging"] = False
    command.upgrade(config, "head")
    yield eng
    eng.dispose()


@pytest.fixture
def db(engine):
    conexion = engine.connect()
    transaccion = conexion.begin()
    sesion = Session(
        bind=conexion,
        join_transaction_mode="create_savepoint",
        autoflush=False,
        expire_on_commit=False,
    )
    try:
        yield sesion
    finally:
        sesion.close()
        transaccion.rollback()
        conexion.close()


@pytest.fixture(autouse=True)
def fotos_dir(tmp_path, monkeypatch):
    """Cada test guarda sus fotos en una carpeta propia."""
    from app.config import get_settings

    carpeta = tmp_path / "fotos"
    monkeypatch.setattr(get_settings(), "fotos_dir", carpeta)
    return carpeta


@pytest.fixture
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def api(client):
    """Cliente con sesión iniciada."""
    r = client.post("/api/auth/login", json={"usuario": "jefe", "password": CLAVE_TEST})
    assert r.status_code == 200, r.text
    return client


@pytest.fixture
def medios(api) -> dict[str, str]:
    """Nombre -> id de los medios de pago."""
    return {m["nombre"]: m["id"] for m in api.get("/api/medios-pago").json()}


def datos_gasto(**cambios) -> dict:
    datos = {
        "fecha": date(2026, 11, 10).isoformat(),
        "monto": "150.50",
        "moneda_codigo": "BOB",
        "medio_pago_id": None,
        "es_oficina": True,
        "nota": "Taxi aeropuerto",
    }
    datos.update(cambios)
    return datos


def crear_gasto(api, **cambios) -> dict:
    r = api.put(f"/api/gastos/{uuid.uuid4()}", json=datos_gasto(**cambios))
    assert r.status_code == 200, r.text
    return r.json()
