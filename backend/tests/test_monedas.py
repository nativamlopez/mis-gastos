import pytest
from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError

from app.models import Moneda
from tests.conftest import crear_gasto


def monedas(api) -> dict[str, dict]:
    return {m["codigo"]: m for m in api.get("/api/monedas").json()}


def test_seed_inicial(api):
    lista = api.get("/api/monedas").json()
    assert [(m["codigo"], m["simbolo"], m["por_defecto"], m["activo"]) for m in lista] == [
        ("BOB", "Bs", True, True),
        ("USD", "USD", False, True),
    ]


def test_monedas_comunes(api):
    codigos = [m["codigo"] for m in api.get("/api/monedas/comunes").json()]
    assert codigos == ["BOB", "USD", "ARS", "CLP", "PEN", "BRL", "EUR"]


def test_agregar_moneda_de_la_lista(api):
    r = api.post("/api/monedas", json={"codigo": " pen "})
    assert r.status_code == 201
    assert r.json() == {
        "codigo": "PEN",
        "nombre": "Sol peruano",
        "simbolo": "PEN",
        "activo": True,
        "por_defecto": False,
        "num_gastos": 0,
    }


def test_agregar_otro_codigo(api):
    r = api.post("/api/monedas", json={"codigo": "MXN", "nombre": "Peso mexicano"})
    assert r.status_code == 201
    assert (r.json()["nombre"], r.json()["simbolo"]) == ("Peso mexicano", "MXN")
    assert api.post("/api/monedas", json={"codigo": "COP"}).json()["nombre"] == "COP"


@pytest.mark.parametrize("codigo", ["US", "USDD", "U1D", ""])
def test_codigo_invalido(api, codigo):
    r = api.post("/api/monedas", json={"codigo": codigo})
    assert r.status_code == 422
    assert r.json()["detail"] == "Revisa el campo «Código»."


def test_moneda_repetida(api):
    r = api.post("/api/monedas", json={"codigo": "USD"})
    assert r.status_code == 409
    assert "ya existe" in r.json()["detail"]


def test_marcar_por_defecto_la_activa_y_desmarca_la_anterior(api):
    api.post("/api/monedas", json={"codigo": "PEN"})
    api.patch("/api/monedas/PEN", json={"activo": False})

    r = api.post("/api/monedas/PEN/por-defecto")
    assert r.status_code == 200
    assert (r.json()["por_defecto"], r.json()["activo"]) == (True, True)

    lista = monedas(api)
    assert [c for c, m in lista.items() if m["por_defecto"]] == ["PEN"]
    assert lista["BOB"]["activo"] is True
    assert next(iter(lista)) == "PEN"  # la de por defecto va primero


def test_marcar_por_defecto_la_que_ya_lo_es(api):
    assert api.post("/api/monedas/BOB/por-defecto").json()["por_defecto"] is True
    assert [c for c, m in monedas(api).items() if m["por_defecto"]] == ["BOB"]


def test_la_moneda_por_defecto_no_se_desactiva_ni_se_elimina(api):
    r = api.patch("/api/monedas/BOB", json={"activo": False})
    assert r.status_code == 409
    assert r.json()["detail"] == "La moneda por defecto no se puede desactivar."
    r = api.delete("/api/monedas/BOB")
    assert r.status_code == 409
    assert r.json()["detail"] == "No se puede eliminar la moneda por defecto."


def test_desactivar_moneda(api):
    assert api.patch("/api/monedas/USD", json={"activo": False}).json()["activo"] is False
    assert monedas(api)["USD"]["activo"] is False


def test_gasto_en_moneda_inactiva_se_puede_seguir_editando(api, medios):
    gasto = crear_gasto(api, moneda_codigo="USD", medio_pago_id=medios["Efectivo"])
    api.patch("/api/monedas/USD", json={"activo": False})
    r = api.put(
        f"/api/gastos/{gasto['id']}",
        json={**gasto, "monto": "10.00", "medio_pago_id": medios["Efectivo"]},
    )
    assert r.status_code == 200


def test_no_se_elimina_una_moneda_con_gastos(api, medios):
    crear_gasto(api, moneda_codigo="USD", medio_pago_id=medios["Efectivo"])
    r = api.delete("/api/monedas/USD")
    assert r.status_code == 409
    assert r.json()["detail"] == "Tiene 1 gasto. No se puede eliminar: desactívala con el interruptor."
    assert monedas(api)["USD"]["num_gastos"] == 1


def test_se_elimina_una_moneda_sin_gastos(api):
    api.post("/api/monedas", json={"codigo": "EUR"})
    assert api.delete("/api/monedas/EUR").status_code == 204
    assert "EUR" not in monedas(api)
    assert api.delete("/api/monedas/EUR").status_code == 404


def test_la_fk_impide_borrar_una_moneda_en_uso(api, db, medios):
    crear_gasto(api, moneda_codigo="USD", medio_pago_id=medios["Efectivo"])
    with pytest.raises(IntegrityError):
        db.execute(delete(Moneda).where(Moneda.codigo == "USD"))
    db.rollback()
