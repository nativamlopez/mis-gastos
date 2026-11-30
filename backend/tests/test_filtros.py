from datetime import datetime, timedelta, timezone

import pytest

from app.tiempo import hoy, rango_mes
from tests.conftest import crear_gasto


@pytest.fixture
def viaje(api, medios):
    """Un viaje que empieza en octubre y termina en noviembre, más un gasto fuera del período."""
    efectivo, qr = medios["Efectivo"], medios["QR / Transferencia"]
    hora = datetime(2026, 11, 1, 12, tzinfo=timezone.utc)
    g = {
        "oct28": crear_gasto(api, fecha="2026-10-28", medio_pago_id=efectivo, es_oficina=True),
        "oct31": crear_gasto(
            api, fecha="2026-10-31", medio_pago_id=qr, es_oficina=False, moneda_codigo="USD"
        ),
        "nov02": crear_gasto(api, fecha="2026-11-02", medio_pago_id=None, nota="Pagó el cliente"),
        "nov03_temprano": crear_gasto(
            api, fecha="2026-11-03", medio_pago_id=efectivo, es_oficina=False,
            creado_en=hora.isoformat(),
        ),
        "nov03_tarde": crear_gasto(
            api, fecha="2026-11-03", medio_pago_id=qr, es_oficina=True,
            creado_en=(hora + timedelta(hours=3)).isoformat(),
        ),
        "fuera": crear_gasto(api, fecha="2026-11-04", medio_pago_id=efectivo),
    }
    return {nombre: gasto["id"] for nombre, gasto in g.items()}


def ids(api, **params) -> list[str]:
    r = api.get("/api/gastos", params={"desde": "2026-10-28", "hasta": "2026-11-03", **params})
    assert r.status_code == 200, r.text
    return [g["id"] for g in r.json()]


def test_periodo_que_cruza_dos_meses_ordenado_del_mas_reciente(api, viaje):
    assert ids(api) == [
        viaje["nov03_tarde"],
        viaje["nov03_temprano"],
        viaje["nov02"],
        viaje["oct31"],
        viaje["oct28"],
    ]


def test_filtro_oficina_y_personal(api, viaje):
    assert ids(api, tipo="oficina") == [viaje["nov03_tarde"], viaje["nov02"], viaje["oct28"]]
    assert ids(api, tipo="personal") == [viaje["nov03_temprano"], viaje["oct31"]]


def test_filtro_medio_de_pago(api, viaje, medios):
    assert ids(api, medio_pago_id=medios["Efectivo"]) == [viaje["nov03_temprano"], viaje["oct28"]]
    assert ids(api, medio_pago_id="otro") == [viaje["nov02"]]


def test_filtros_combinados(api, viaje, medios):
    assert ids(api, medio_pago_id=medios["QR / Transferencia"], tipo="personal") == [viaje["oct31"]]


def test_filtro_incluye_medios_inactivos(api, viaje, medios):
    api.patch(f"/api/medios-pago/{medios['Efectivo']}", json={"activo": False})
    assert ids(api, medio_pago_id=medios["Efectivo"]) == [viaje["nov03_temprano"], viaje["oct28"]]


def test_no_muestra_eliminados(api, viaje):
    api.delete(f"/api/gastos/{viaje['nov02']}")
    assert viaje["nov02"] not in ids(api)


def test_por_defecto_muestra_este_mes(api, medios):
    inicio, _ = rango_mes(hoy())
    de_este_mes = crear_gasto(api, fecha=hoy().isoformat(), medio_pago_id=medios["Efectivo"])
    crear_gasto(
        api, fecha=(inicio - timedelta(days=1)).isoformat(), medio_pago_id=medios["Efectivo"]
    )
    r = api.get("/api/gastos")
    assert [g["id"] for g in r.json()] == [de_este_mes["id"]]


def test_parametros_invalidos(api):
    r = api.get("/api/gastos", params={"desde": "2026-11-10", "hasta": "2026-11-01"})
    assert r.status_code == 422
    assert r.json()["detail"] == "La fecha «Desde» no puede ser posterior a «Hasta»."
    r = api.get("/api/gastos", params={"medio_pago_id": "no-es-un-uuid"})
    assert r.status_code == 422
    r = api.get("/api/gastos", params={"tipo": "otro"})
    assert r.status_code == 422
    assert r.json()["detail"] == "Revisa el campo «Tipo»."
