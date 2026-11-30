import uuid
from datetime import timedelta

from sqlalchemy import func, select

from app.models import Gasto
from app.tiempo import hoy
from tests.conftest import crear_gasto, datos_gasto


def test_crear_gasto_es_idempotente(api, db, medios):
    gasto_id = str(uuid.uuid4())
    datos = datos_gasto(medio_pago_id=medios["Efectivo"])

    primero = api.put(f"/api/gastos/{gasto_id}", json=datos)
    reintento = api.put(f"/api/gastos/{gasto_id}", json=datos)  # p. ej. se cortó la señal

    assert primero.status_code == 200
    assert reintento.status_code == 200
    assert reintento.json()["id"] == gasto_id
    assert reintento.json()["creado_en"] == primero.json()["creado_en"]
    assert db.scalar(select(func.count()).select_from(Gasto)) == 1
    lista = api.get("/api/gastos", params={"desde": "2026-11-01", "hasta": "2026-11-30"}).json()
    assert [g["id"] for g in lista] == [gasto_id]


def test_put_con_mismo_id_edita_sin_duplicar(api, db, medios):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    r = api.put(
        f"/api/gastos/{gasto['id']}",
        json=datos_gasto(monto="99.90", es_oficina=False, nota="", medio_pago_id=medios["Efectivo"]),
    )
    assert r.status_code == 200
    editado = r.json()
    assert editado["monto"] == "99.90"
    assert editado["es_oficina"] is False
    assert editado["nota"] == ""
    assert editado["creado_en"] == gasto["creado_en"]
    assert editado["actualizado_en"] >= gasto["actualizado_en"]
    assert db.scalar(select(func.count()).select_from(Gasto)) == 1


def test_respuesta_del_gasto(api, medios):
    gasto = crear_gasto(api, monto=1234.5, medio_pago_id=medios["QR / Transferencia"])
    assert gasto["monto"] == "1234.50"
    assert gasto["moneda_codigo"] == "BOB"
    assert gasto["medio_pago_id"] == medios["QR / Transferencia"]
    assert gasto["tiene_foto"] is False
    assert api.get(f"/api/gastos/{gasto['id']}").json() == gasto


def test_validaciones_del_monto(api):
    for monto in (0, -5, "1.234", "abc", "12345678901.00"):
        r = api.put(f"/api/gastos/{uuid.uuid4()}", json=datos_gasto(monto=monto))
        assert r.status_code == 422, monto
        assert r.json()["detail"] == "Revisa el campo «Monto»."


def test_otro_exige_nota(api):
    r = api.put(f"/api/gastos/{uuid.uuid4()}", json=datos_gasto(medio_pago_id=None, nota="   "))
    assert r.status_code == 422
    assert r.json()["detail"] == "Si eliges «Otro», explica en la nota de dónde salió el dinero."

    gasto = crear_gasto(api, medio_pago_id=None, nota="Pagó el cliente")
    assert gasto["medio_pago_id"] is None


def test_nota_de_hasta_140_caracteres(api, medios):
    assert crear_gasto(api, medio_pago_id=medios["Efectivo"], nota="a" * 140)["nota"] == "a" * 140
    r = api.put(f"/api/gastos/{uuid.uuid4()}", json=datos_gasto(nota="a" * 141))
    assert r.status_code == 422
    assert r.json()["detail"] == "Revisa el campo «Nota»."


def test_no_permite_fechas_futuras(api, medios):
    futura = (hoy() + timedelta(days=2)).isoformat()
    r = api.put(f"/api/gastos/{uuid.uuid4()}", json=datos_gasto(fecha=futura))
    assert r.status_code == 422
    assert r.json()["detail"] == "La fecha no puede ser futura."
    # Días anteriores sí.
    pasada = (hoy() - timedelta(days=40)).isoformat()
    assert crear_gasto(api, fecha=pasada, medio_pago_id=medios["Efectivo"])["fecha"] == pasada


def test_moneda_o_medio_inexistente(api):
    r = api.put(f"/api/gastos/{uuid.uuid4()}", json=datos_gasto(moneda_codigo="XYZ"))
    assert r.status_code == 422
    assert r.json()["detail"] == "La moneda XYZ no existe."
    r = api.put(f"/api/gastos/{uuid.uuid4()}", json=datos_gasto(medio_pago_id=str(uuid.uuid4())))
    assert r.status_code == 422
    assert r.json()["detail"] == "El medio de pago no existe."


def test_eliminar_es_borrado_logico_e_idempotente(api, db, medios):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    ruta = f"/api/gastos/{gasto['id']}"

    assert api.delete(ruta).status_code == 204
    assert api.delete(ruta).status_code == 204  # reintento
    assert api.get(ruta).status_code == 404
    assert api.get("/api/gastos", params={"desde": "2026-11-01", "hasta": "2026-11-30"}).json() == []
    fila = db.get(Gasto, uuid.UUID(gasto["id"]), populate_existing=True)
    assert fila is not None and fila.eliminado_en is not None


def test_gasto_eliminado_no_revive_con_un_put(api, medios):
    gasto = crear_gasto(api, medio_pago_id=medios["Efectivo"])
    api.delete(f"/api/gastos/{gasto['id']}")
    r = api.put(f"/api/gastos/{gasto['id']}", json=datos_gasto(medio_pago_id=medios["Efectivo"]))
    assert r.status_code == 410
    assert r.json()["detail"] == "Este gasto fue eliminado."


def test_eliminar_gasto_que_nunca_llego(api):
    assert api.delete(f"/api/gastos/{uuid.uuid4()}").status_code == 204
