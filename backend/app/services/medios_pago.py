from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Gasto, MedioPago
from app.schemas.medio_pago import MedioPagoActualizar, MedioPagoCrear
from app.services import fotos, gastos
from app.services.errores import Conflicto, DatosInvalidos, NoEncontrado, mensaje_en_uso


def listar(db: Session) -> list[tuple[MedioPago, int]]:
    """Todos los medios (activos e inactivos) en el orden de Ajustes, con su cantidad de gastos."""
    conteo = (
        select(Gasto.medio_pago_id, func.count().label("n"))
        .where(Gasto.eliminado_en.is_(None))
        .group_by(Gasto.medio_pago_id)
        .subquery()
    )
    stmt = (
        select(MedioPago, func.coalesce(conteo.c.n, 0))
        .outerjoin(conteo, conteo.c.medio_pago_id == MedioPago.id)
        .order_by(MedioPago.orden, MedioPago.creado_en)
    )
    return [(medio, n) for medio, n in db.execute(stmt)]


def obtener(db: Session, medio_id: UUID) -> MedioPago:
    medio = db.get(MedioPago, medio_id)
    if medio is None:
        raise NoEncontrado("El medio de pago no existe.")
    return medio


def contar_gastos(db: Session, medio_id: UUID) -> int:
    return gastos.contar_activos(db, Gasto.medio_pago_id == medio_id)


def crear(db: Session, datos: MedioPagoCrear) -> MedioPago:
    ultimo = db.scalar(select(func.coalesce(func.max(MedioPago.orden), 0)))
    medio = MedioPago(nombre=datos.nombre, ultimos4=datos.ultimos4, activo=True, orden=ultimo + 1)
    db.add(medio)
    db.commit()
    return medio


def actualizar(db: Session, medio_id: UUID, datos: MedioPagoActualizar) -> MedioPago:
    medio = obtener(db, medio_id)
    enviados = datos.model_fields_set
    if "nombre" in enviados and datos.nombre is not None:
        medio.nombre = datos.nombre
    if "ultimos4" in enviados:
        medio.ultimos4 = datos.ultimos4
    if "activo" in enviados and datos.activo is not None:
        medio.activo = datos.activo
    db.commit()
    return medio


def reordenar(db: Session, ids: list[UUID]) -> None:
    medios = db.scalars(select(MedioPago)).all()
    if len(ids) != len(set(ids)) or set(ids) != {m.id for m in medios}:
        raise DatosInvalidos("El orden debe incluir todos los medios de pago, una vez cada uno.")
    posicion = {medio_id: i + 1 for i, medio_id in enumerate(ids)}
    for medio in medios:
        medio.orden = posicion[medio.id]
    db.commit()


def eliminar(db: Session, medio_id: UUID) -> None:
    medio = obtener(db, medio_id)
    cantidad = contar_gastos(db, medio_id)
    if cantidad:
        raise Conflicto(mensaje_en_uso(cantidad))
    fotos_a_borrar = gastos.purgar_eliminados(db, Gasto.medio_pago_id == medio_id)
    db.delete(medio)
    try:
        db.commit()
    except IntegrityError:  # la FK protege aunque algo se cuele entre la cuenta y el borrado
        db.rollback()
        raise Conflicto(mensaje_en_uso(contar_gastos(db, medio_id))) from None
    fotos.borrar_archivos(fotos_a_borrar)
