import uuid

import pytest
from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError

from app.models import MedioPago
from tests.conftest import crear_gasto


def test_seed_inicial(api):
    medios = api.get("/api/medios-pago").json()
    assert [(m["nombre"], m["orden"], m["activo"], m["num_gastos"]) for m in medios] == [
        ("Efectivo", 1, True, 0),
        ("QR / Transferencia", 2, True, 0),
    ]


def test_agregar_medio_con_ultimos4(api):
    r = api.post("/api/medios-pago", json={"nombre": "  Visa BNB ", "ultimos4": "4521"})
    assert r.status_code == 201
    medio = r.json()
    assert (medio["nombre"], medio["ultimos4"], medio["orden"], medio["activo"]) == (
        "Visa BNB", "4521", 3, True,
    )
    assert api.post("/api/medios-pago", json={"nombre": "Amex", "ultimos4": ""}).json()["ultimos4"] is None


@pytest.mark.parametrize("ultimos4", ["123", "12345", "12a4", "abcd"])
def test_ultimos4_deben_ser_4_numeros(api, ultimos4):
    r = api.post("/api/medios-pago", json={"nombre": "Visa", "ultimos4": ultimos4})
    assert r.status_code == 422
    assert r.json()["detail"] == "Revisa el campo «Últimos 4»."


def test_nombre_obligatorio(api):
    assert api.post("/api/medios-pago", json={"nombre": "   "}).status_code == 422


def test_editar_nombre_desactivar_y_quitar_ultimos4(api):
    medio = api.post("/api/medios-pago", json={"nombre": "Visa", "ultimos4": "1111"}).json()
    ruta = f"/api/medios-pago/{medio['id']}"

    assert api.patch(ruta, json={"nombre": "Visa BNB"}).json()["nombre"] == "Visa BNB"
    desactivado = api.patch(ruta, json={"activo": False}).json()
    assert desactivado["activo"] is False
    assert desactivado["ultimos4"] == "1111"  # lo no enviado no cambia
    assert api.patch(ruta, json={"ultimos4": None}).json()["ultimos4"] is None

    # Un medio inactivo sigue en la lista (para filtros y gastos viejos).
    lista = {m["id"]: m for m in api.get("/api/medios-pago").json()}
    assert lista[medio["id"]]["activo"] is False


def test_reordenar(api, medios):
    nuevo = api.post("/api/medios-pago", json={"nombre": "Visa"}).json()["id"]
    orden = [nuevo, medios["QR / Transferencia"], medios["Efectivo"]]
    assert api.put("/api/medios-pago/orden", json={"ids": orden}).status_code == 204
    assert [m["id"] for m in api.get("/api/medios-pago").json()] == orden


def test_reordenar_exige_la_lista_completa(api, medios):
    r = api.put("/api/medios-pago/orden", json={"ids": [medios["Efectivo"]]})
    assert r.status_code == 422
    r = api.put(
        "/api/medios-pago/orden",
        json={"ids": [medios["Efectivo"], medios["Efectivo"], medios["QR / Transferencia"]]},
    )
    assert r.status_code == 422


def test_no_se_elimina_un_medio_con_gastos(api, medios):
    efectivo = medios["Efectivo"]
    crear_gasto(api, medio_pago_id=efectivo)
    r = api.delete(f"/api/medios-pago/{efectivo}")
    assert r.status_code == 409
    assert r.json()["detail"] == "Tiene 1 gasto. No se puede eliminar: desactívala con el interruptor."

    crear_gasto(api, medio_pago_id=efectivo)
    r = api.delete(f"/api/medios-pago/{efectivo}")
    assert r.status_code == 409
    assert r.json()["detail"] == "Tiene 2 gastos. No se puede eliminar: desactívala con el interruptor."
    lista = {m["id"]: m for m in api.get("/api/medios-pago").json()}
    assert lista[efectivo]["num_gastos"] == 2


def test_se_elimina_un_medio_sin_gastos(api):
    medio = api.post("/api/medios-pago", json={"nombre": "Visa"}).json()
    assert api.delete(f"/api/medios-pago/{medio['id']}").status_code == 204
    assert medio["id"] not in [m["id"] for m in api.get("/api/medios-pago").json()]


def test_se_elimina_si_solo_tiene_gastos_eliminados(api):
    medio = api.post("/api/medios-pago", json={"nombre": "Visa"}).json()
    gasto = crear_gasto(api, medio_pago_id=medio["id"])
    api.delete(f"/api/gastos/{gasto['id']}")
    assert api.get("/api/medios-pago").json()[-1]["num_gastos"] == 0
    assert api.delete(f"/api/medios-pago/{medio['id']}").status_code == 204


def test_eliminar_medio_inexistente(api):
    assert api.delete(f"/api/medios-pago/{uuid.uuid4()}").status_code == 404


def test_la_fk_impide_borrar_un_medio_en_uso(api, db, medios):
    crear_gasto(api, medio_pago_id=medios["Efectivo"])
    with pytest.raises(IntegrityError):
        db.execute(delete(MedioPago).where(MedioPago.id == uuid.UUID(medios["Efectivo"])))
    db.rollback()
