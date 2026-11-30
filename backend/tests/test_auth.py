from app.config import get_settings
from tests.conftest import CLAVE_TEST


def test_salud_no_requiere_sesion(client):
    r = client.get("/api/salud")
    assert r.status_code == 200
    assert r.json() == {"ok": True}


def test_sin_sesion_devuelve_401(client):
    for ruta in ("/api/gastos", "/api/medios-pago", "/api/monedas", "/api/auth/yo"):
        r = client.get(ruta)
        assert r.status_code == 401, ruta
    assert r.json()["detail"] == "Sesión no válida. Vuelve a iniciar sesión."


def test_login_incorrecto(client):
    r = client.post("/api/auth/login", json={"usuario": "jefe", "password": "otra"})
    assert r.status_code == 401
    assert r.json()["detail"] == "Usuario o contraseña incorrectos."
    r = client.post("/api/auth/login", json={"usuario": "otro", "password": CLAVE_TEST})
    assert r.status_code == 401


def test_login_pone_cookie_httponly_de_90_dias(client):
    r = client.post("/api/auth/login", json={"usuario": "jefe", "password": CLAVE_TEST})
    assert r.status_code == 200
    assert r.json() == {"usuario": "jefe"}
    cookie = r.headers["set-cookie"].lower()
    assert cookie.startswith("sesion=")
    assert "httponly" in cookie
    assert "samesite=lax" in cookie
    assert f"max-age={90 * 24 * 3600}" in cookie

    r = client.get("/api/auth/yo")
    assert r.status_code == 200
    assert r.json() == {"usuario": "jefe"}


def test_cookie_secure_en_produccion(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "cookie_secure", True)
    r = client.post("/api/auth/login", json={"usuario": "jefe", "password": CLAVE_TEST})
    assert "secure" in r.headers["set-cookie"].lower()


def test_logout_cierra_la_sesion(api):
    assert api.get("/api/auth/yo").status_code == 200
    assert api.post("/api/auth/logout").status_code == 204
    assert api.get("/api/auth/yo").status_code == 401


def test_token_manipulado_es_rechazado(client):
    client.cookies.set("sesion", "eyJhbGciOiJIUzI1NiJ9.e30.firma-falsa")
    assert client.get("/api/gastos").status_code == 401
