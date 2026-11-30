"""Exportar: un ZIP con gastos_{desde}_{hasta}.xlsx y la carpeta fotos/ del período.

Los hipervínculos de la columna Foto son relativos (fotos/...): funcionan al descomprimir el ZIP.
"""
import tempfile
import zipfile
from dataclasses import dataclass
from decimal import Decimal
from io import BytesIO
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Gasto, MedioPago, Moneda
from app.services import fotos, gastos
from app.services.gastos import FiltroGastos

COLUMNAS = [
    ("Fecha", 12),
    ("Nota", 42),
    ("Medio de pago", 24),
    ("Últimos 4", 11),
    ("Moneda", 10),
    ("Monto", 15),
    ("Oficina", 10),
    ("Foto", 11),
]
FORMATO_MONTO = "#,##0.00"
FORMATO_FECHA = "DD/MM/YYYY"
TEAL = "0F766E"


@dataclass
class Fila:
    gasto: Gasto
    medio: MedioPago | None
    moneda: str  # como se muestra en la app: "Bs", "USD"
    foto_en_zip: str | None


def nombre_base(filtro: FiltroGastos) -> str:
    return f"gastos_{filtro.desde.isoformat()}_{filtro.hasta.isoformat()}"


def generar_zip(db: Session, filtro: FiltroGastos) -> tuple[str, Path]:
    """Arma el ZIP en un archivo temporal (puede pesar decenas de MB por las fotos)."""
    filas = _filas(db, filtro)
    orden_monedas = _orden_monedas(db)
    base = nombre_base(filtro)

    temporal = tempfile.NamedTemporaryFile(prefix="export_", suffix=".zip", delete=False)
    try:
        with zipfile.ZipFile(temporal, "w") as zip_:
            zip_.writestr(f"{base}.xlsx", _excel(filas, orden_monedas), compress_type=zipfile.ZIP_DEFLATED)
            for fila in filas:
                if fila.foto_en_zip:
                    origen = fotos.ruta_absoluta(fila.gasto.foto_path)
                    zip_.write(origen, fila.foto_en_zip, compress_type=zipfile.ZIP_STORED)  # JPEG ya comprimido
    finally:
        temporal.close()
    return f"{base}.zip", Path(temporal.name)


def _filas(db: Session, filtro: FiltroGastos) -> list[Fila]:
    # Mismos filtros que la pantalla, pero en orden cronológico (como el estado de cuenta).
    consulta = gastos.consulta(filtro).order_by(None).order_by(Gasto.fecha, Gasto.creado_en)
    medios = {m.id: m for m in db.scalars(select(MedioPago))}
    simbolos = {m.codigo: m.simbolo for m in db.scalars(select(Moneda))}

    filas: list[Fila] = []
    usados: set[str] = set()
    for gasto in db.scalars(consulta):
        en_zip = None
        if gasto.foto_path and fotos.ruta_absoluta(gasto.foto_path).is_file():
            en_zip = f"fotos/{gasto.fecha.isoformat()}_{str(gasto.id)[:8]}.jpg"
            if en_zip in usados:  # casi imposible, pero nunca dos fotos con el mismo nombre
                en_zip = f"fotos/{gasto.fecha.isoformat()}_{gasto.id}.jpg"
            usados.add(en_zip)
        filas.append(
            Fila(
                gasto=gasto,
                medio=medios.get(gasto.medio_pago_id) if gasto.medio_pago_id else None,
                moneda=simbolos.get(gasto.moneda_codigo, gasto.moneda_codigo),
                foto_en_zip=en_zip,
            )
        )
    return filas


def _orden_monedas(db: Session) -> list[str]:
    """Símbolos en el orden de la app: la moneda por defecto primero."""
    monedas = db.scalars(select(Moneda).order_by(Moneda.por_defecto.desc(), Moneda.codigo))
    return [m.simbolo for m in monedas]


def _excel(filas: list[Fila], orden_monedas: list[str]) -> bytes:
    libro = Workbook()
    hoja = libro.active
    hoja.title = "Gastos"

    _encabezado(hoja, 1, [titulo for titulo, _ in COLUMNAS], fondo=TEAL)
    for columna, (_, ancho) in enumerate(COLUMNAS, start=1):
        hoja.column_dimensions[get_column_letter(columna)].width = ancho

    for numero, fila in enumerate(filas, start=2):
        g = fila.gasto
        hoja.cell(numero, 1, g.fecha).number_format = FORMATO_FECHA
        hoja.cell(numero, 2, g.nota)
        hoja.cell(numero, 3, fila.medio.nombre if fila.medio else "Otro")
        hoja.cell(numero, 4, fila.medio.ultimos4 if fila.medio else None)  # texto: conserva ceros
        hoja.cell(numero, 5, fila.moneda)
        hoja.cell(numero, 6, g.monto).number_format = FORMATO_MONTO
        hoja.cell(numero, 7, "Sí" if g.es_oficina else "No")
        if fila.foto_en_zip:
            celda = hoja.cell(numero, 8, "Ver foto")
            celda.hyperlink = fila.foto_en_zip
            celda.style = "Hyperlink"

    ultima = len(filas) + 1
    hoja.freeze_panes = "A2"
    hoja.auto_filter.ref = f"A1:{get_column_letter(len(COLUMNAS))}{ultima}"

    _totales(hoja, ultima + 2, filas, orden_monedas)

    salida = BytesIO()
    libro.save(salida)
    return salida.getvalue()


def _totales(hoja: Worksheet, inicio: int, filas: list[Fila], orden_monedas: list[str]) -> None:
    """Totales por moneda, separados en oficina y personal (sin tipo de cambio)."""
    hoja.cell(inicio, 1, "Totales por moneda").font = Font(bold=True, size=12)
    if not filas:
        hoja.cell(inicio + 1, 1, "No hay gastos en este período.")
        return

    sumas: dict[str, list[Decimal]] = {}  # moneda -> [oficina, personal]
    for fila in filas:
        par = sumas.setdefault(fila.moneda, [Decimal(0), Decimal(0)])
        par[0 if fila.gasto.es_oficina else 1] += fila.gasto.monto

    _encabezado(hoja, inicio + 1, {5: "Moneda", 6: "De oficina", 7: "Personales"}, fondo="E6F4F1", color="0F766E")
    posicion = {simbolo: i for i, simbolo in enumerate(orden_monedas)}
    for i, simbolo in enumerate(sorted(sumas, key=lambda s: (posicion.get(s, len(posicion)), s))):
        numero = inicio + 2 + i
        oficina, personal = sumas[simbolo]
        hoja.cell(numero, 5, simbolo).font = Font(bold=True)
        hoja.cell(numero, 6, oficina).number_format = FORMATO_MONTO
        hoja.cell(numero, 7, personal).number_format = FORMATO_MONTO


def _encabezado(hoja: Worksheet, numero: int, titulos, *, fondo: str, color: str = "FFFFFF") -> None:
    columnas = titulos.items() if isinstance(titulos, dict) else enumerate(titulos, start=1)
    for columna, titulo in columnas:
        celda = hoja.cell(numero, columna, titulo)
        celda.font = Font(bold=True, color=color)
        celda.fill = PatternFill("solid", fgColor=fondo)
        celda.alignment = Alignment(vertical="center")
