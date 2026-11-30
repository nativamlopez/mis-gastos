import io
import zipfile
from datetime import datetime

import pytest
from openpyxl import load_workbook

from tests.conftest import crear_gasto
from tests.test_fotos import imagen, subir

ENCABEZADOS = ["Fecha", "Nota", "Medio de pago", "Últimos 4", "Moneda", "Monto", "Oficina", "Foto"]


@pytest.fixture
def viaje(api, medios):
    """Un viaje entre octubre y noviembre, en dos monedas, con fotos en algunos gastos."""
    visa = api.post("/api/medios-pago", json={"nombre": "Visa BNB", "ultimos4": "0451"}).json()["id"]
    g = {
        "pasaje": crear_gasto(api, fecha="2026-10-29", monto="480.00", medio_pago_id=visa, nota="Pasaje LPB-VVI"),
        "hotel": crear_gasto(
            api, fecha="2026-10-31", monto="120.00", moneda_codigo="USD", medio_pago_id=visa,
            es_oficina=False, nota="Hotel noche extra",
        ),
        "taxi": crear_gasto(api, fecha="2026-11-01", monto="45.50", medio_pago_id=medios["Efectivo"], nota="Taxi"),
        "cliente": crear_gasto(api, fecha="2026-11-02", monto="35.00", moneda_codigo="USD", nota="Pagó el cliente"),
        "fuera": crear_gasto(api, fecha="2026-11-15", monto="999.00", medio_pago_id=visa, nota="Fuera del viaje"),
    }
    for clave in ("pasaje", "hotel", "fuera"):
        assert subir(api, g[clave]["id"], imagen(800, 600)).status_code == 200
    return {k: v["id"] for k, v in g.items()} | {"visa": visa}


def exportar(api, **params):
    r = api.get("/api/export", params={"desde": "2026-10-28", "hasta": "2026-11-03", **params})
    assert r.status_code == 200, r.text
    zip_ = zipfile.ZipFile(io.BytesIO(r.content))
    return r, zip_


def leer_excel(zip_: zipfile.ZipFile, nombre="gastos_2026-10-28_2026-11-03.xlsx"):
    return load_workbook(io.BytesIO(zip_.read(nombre)))["Gastos"]


def filas_de_datos(hoja):
    filas = []
    for fila in hoja.iter_rows(min_row=2):
        if fila[0].value is None:
            break
        filas.append(fila)
    return filas


def test_zip_con_excel_y_fotos_del_periodo(api, viaje):
    r, zip_ = exportar(api)
    assert r.headers["content-type"] == "application/zip"
    assert 'filename="gastos_2026-10-28_2026-11-03.zip"' in r.headers["content-disposition"]

    nombres = sorted(zip_.namelist())
    assert nombres == [
        "fotos/2026-10-29_" + viaje["pasaje"][:8] + ".jpg",
        "fotos/2026-10-31_" + viaje["hotel"][:8] + ".jpg",
        "gastos_2026-10-28_2026-11-03.xlsx",
    ]  # la foto del gasto "fuera" (15 nov) no entra


def test_columnas_y_formato_del_excel(api, viaje):
    _, zip_ = exportar(api)
    hoja = leer_excel(zip_)

    assert [c.value for c in hoja[1]] == ENCABEZADOS
    assert hoja.freeze_panes == "A2"
    assert hoja.auto_filter.ref == "A1:H5"

    filas = filas_de_datos(hoja)
    valores = [[c.value for c in fila[:7]] for fila in filas]
    assert valores == [  # orden cronológico
        [datetime(2026, 10, 29), "Pasaje LPB-VVI", "Visa BNB", "0451", "Bs", 480, "Sí"],
        [datetime(2026, 10, 31), "Hotel noche extra", "Visa BNB", "0451", "USD", 120, "No"],
        [datetime(2026, 11, 1), "Taxi", "Efectivo", None, "Bs", 45.5, "Sí"],
        [datetime(2026, 11, 2), "Pagó el cliente", "Otro", None, "USD", 35, "Sí"],
    ]
    fecha, monto = filas[0][0], filas[0][5]
    assert fecha.number_format == "DD/MM/YYYY"
    assert monto.number_format == "#,##0.00"
    assert isinstance(monto.value, (int, float))


def test_hipervinculos_a_las_fotos(api, viaje):
    _, zip_ = exportar(api)
    hoja = leer_excel(zip_)
    filas = filas_de_datos(hoja)
    con_foto = filas[0][7]
    assert con_foto.value == "Ver foto"
    assert con_foto.hyperlink.target == "fotos/2026-10-29_" + viaje["pasaje"][:8] + ".jpg"
    assert con_foto.hyperlink.target in zip_.namelist()
    assert filas[2][7].value is None  # el taxi no tiene foto


def test_totales_por_moneda_separados_en_oficina_y_personal(api, viaje):
    _, zip_ = exportar(api)
    hoja = leer_excel(zip_)
    inicio = next(c.row for c in hoja["A"] if c.value == "Totales por moneda")
    assert inicio == 7  # 4 filas de datos + 1 fila en blanco
    assert [hoja.cell(inicio + 1, c).value for c in (5, 6, 7)] == ["Moneda", "De oficina", "Personales"]
    totales = [[hoja.cell(inicio + 2 + i, c).value for c in (5, 6, 7)] for i in range(3)]
    # Bs primero (moneda por defecto); sin conversión entre monedas.
    assert totales == [["Bs", 525.5, 0], ["USD", 35, 120], [None, None, None]]
    assert hoja.cell(inicio + 2, 6).number_format == "#,##0.00"


def test_aplica_los_filtros_de_la_pantalla(api, viaje):
    _, zip_ = exportar(api, medio_pago_id=viaje["visa"], tipo="oficina")
    filas = filas_de_datos(leer_excel(zip_))
    assert [f[1].value for f in filas] == ["Pasaje LPB-VVI"]
    assert [n for n in zip_.namelist() if n.startswith("fotos/")] == [
        "fotos/2026-10-29_" + viaje["pasaje"][:8] + ".jpg"
    ]

    _, zip_ = exportar(api, medio_pago_id="otro")
    assert [f[1].value for f in filas_de_datos(leer_excel(zip_))] == ["Pagó el cliente"]


def test_no_incluye_gastos_eliminados(api, viaje):
    api.delete(f"/api/gastos/{viaje['hotel']}")
    _, zip_ = exportar(api)
    notas = [f[1].value for f in filas_de_datos(leer_excel(zip_))]
    assert "Hotel noche extra" not in notas
    assert not any(viaje["hotel"][:8] in n for n in zip_.namelist())


def test_periodo_sin_gastos(api):
    r = api.get("/api/export", params={"desde": "2025-01-01", "hasta": "2025-01-31"})
    zip_ = zipfile.ZipFile(io.BytesIO(r.content))
    assert zip_.namelist() == ["gastos_2025-01-01_2025-01-31.xlsx"]
    hoja = load_workbook(io.BytesIO(zip_.read("gastos_2025-01-01_2025-01-31.xlsx")))["Gastos"]
    assert [c.value for c in hoja[1]] == ENCABEZADOS
    assert hoja["A4"].value == "No hay gastos en este período."


def test_por_defecto_exporta_este_mes(api, medios):
    from app.tiempo import hoy, rango_mes

    desde, hasta = rango_mes(hoy())
    crear_gasto(api, fecha=hoy().isoformat(), medio_pago_id=medios["Efectivo"])
    r = api.get("/api/export")
    assert f'filename="gastos_{desde.isoformat()}_{hasta.isoformat()}.zip"' in r.headers["content-disposition"]


def test_exportar_requiere_sesion(client):
    assert client.get("/api/export").status_code == 401


def test_filtro_invalido(api):
    r = api.get("/api/export", params={"desde": "2026-11-10", "hasta": "2026-11-01"})
    assert r.status_code == 422
    assert r.json()["detail"] == "La fecha «Desde» no puede ser posterior a «Hasta»."


def test_no_deja_archivos_temporales(api, viaje, monkeypatch, tmp_path):
    import tempfile

    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path / "tmp"))
    (tmp_path / "tmp").mkdir()
    exportar(api)
    assert list((tmp_path / "tmp").iterdir()) == []
