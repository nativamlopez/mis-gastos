from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Gasto, Moneda
from app.schemas.moneda import MonedaActualizar, MonedaComun, MonedaCrear
from app.services import fotos, gastos
from app.services.errores import Conflicto, NoEncontrado, mensaje_en_uso

# Lista de "+ Agregar moneda". Para BOB se muestra "Bs"; para las demás, el código.
MONEDAS_COMUNES: dict[str, tuple[str, str]] = {
    "BOB": ("Boliviano", "Bs"),
    "USD": ("Dólar estadounidense", "USD"),
    "ARS": ("Peso argentino", "ARS"),
    "CLP": ("Peso chileno", "CLP"),
    "PEN": ("Sol peruano", "PEN"),
    "BRL": ("Real brasileño", "BRL"),
    "EUR": ("Euro", "EUR"),
}


def comunes() -> list[MonedaComun]:
    return [
        MonedaComun(codigo=codigo, nombre=nombre, simbolo=simbolo)
        for codigo, (nombre, simbolo) in MONEDAS_COMUNES.items()
    ]


def listar(db: Session) -> list[tuple[Moneda, int]]:
    conteo = (
        select(Gasto.moneda_codigo, func.count().label("n"))
        .where(Gasto.eliminado_en.is_(None))
        .group_by(Gasto.moneda_codigo)
        .subquery()
    )
    stmt = (
        select(Moneda, func.coalesce(conteo.c.n, 0))
        .outerjoin(conteo, conteo.c.moneda_codigo == Moneda.codigo)
        .order_by(Moneda.por_defecto.desc(), Moneda.codigo)
    )
    return [(moneda, n) for moneda, n in db.execute(stmt)]


def obtener(db: Session, codigo: str) -> Moneda:
    moneda = db.get(Moneda, codigo.upper())
    if moneda is None:
        raise NoEncontrado(f"La moneda {codigo.upper()} no existe.")
    return moneda


def contar_gastos(db: Session, codigo: str) -> int:
    return gastos.contar_activos(db, Gasto.moneda_codigo == codigo)


def crear(db: Session, datos: MonedaCrear) -> Moneda:
    if db.get(Moneda, datos.codigo) is not None:
        raise Conflicto(
            f"La moneda {datos.codigo} ya existe. Si está desactivada, actívala con el interruptor."
        )
    nombre, simbolo = MONEDAS_COMUNES.get(datos.codigo, (datos.codigo, datos.codigo))
    moneda = Moneda(
        codigo=datos.codigo,
        nombre=datos.nombre or nombre,
        simbolo=simbolo,
        activo=True,
        por_defecto=False,
    )
    db.add(moneda)
    db.commit()
    return moneda


def actualizar(db: Session, codigo: str, datos: MonedaActualizar) -> Moneda:
    moneda = obtener(db, codigo)
    if datos.activo is False and moneda.por_defecto:
        raise Conflicto("La moneda por defecto no se puede desactivar.")
    if datos.nombre is not None:
        moneda.nombre = datos.nombre
    if datos.activo is not None:
        moneda.activo = datos.activo
    db.commit()
    return moneda


def marcar_por_defecto(db: Session, codigo: str) -> Moneda:
    """La marca como moneda por defecto (y la activa). Solo puede haber una."""
    moneda = obtener(db, codigo)
    db.execute(update(Moneda).where(Moneda.por_defecto.is_(True)).values(por_defecto=False))
    moneda.activo = True
    moneda.por_defecto = True
    db.commit()
    return moneda


def eliminar(db: Session, codigo: str) -> None:
    moneda = obtener(db, codigo)
    if moneda.por_defecto:
        raise Conflicto("No se puede eliminar la moneda por defecto.")
    cantidad = contar_gastos(db, moneda.codigo)
    if cantidad:
        raise Conflicto(mensaje_en_uso(cantidad))
    fotos_a_borrar = gastos.purgar_eliminados(db, Gasto.moneda_codigo == moneda.codigo)
    db.delete(moneda)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise Conflicto(mensaje_en_uso(contar_gastos(db, codigo.upper()))) from None
    fotos.borrar_archivos(fotos_a_borrar)
