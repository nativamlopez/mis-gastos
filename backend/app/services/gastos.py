from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal
from uuid import UUID

from sqlalchemy import ColumnElement, Select, delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.models import Gasto, MedioPago, Moneda
from app.schemas.gasto import GastoIn, TipoGasto
from app.services import fotos
from app.services.errores import DatosInvalidos, NoEncontrado, YaEliminado
from app.tiempo import ahora, hoy, rango_mes

MedioFiltro = UUID | Literal["otro"] | None


@dataclass(frozen=True)
class FiltroGastos:
    """Los mismos filtros de la pantalla "Mis gastos" (también los usa el export)."""

    desde: date
    hasta: date
    medio_pago: MedioFiltro = None
    tipo: TipoGasto = "todos"


def construir_filtro(
    desde: date | None,
    hasta: date | None,
    medio_pago_id: str | None,
    tipo: TipoGasto,
) -> FiltroGastos:
    inicio_mes, fin_mes = rango_mes(hoy())  # por defecto: "Este mes"
    desde = desde or inicio_mes
    hasta = hasta or fin_mes
    if desde > hasta:
        raise DatosInvalidos("La fecha «Desde» no puede ser posterior a «Hasta».")

    medio: MedioFiltro = None
    if medio_pago_id:
        if medio_pago_id == "otro":
            medio = "otro"
        else:
            try:
                medio = UUID(medio_pago_id)
            except ValueError:
                raise DatosInvalidos("El medio de pago del filtro no es válido.") from None
    return FiltroGastos(desde=desde, hasta=hasta, medio_pago=medio, tipo=tipo)


def consulta(filtro: FiltroGastos) -> Select[tuple[Gasto]]:
    stmt = select(Gasto).where(
        Gasto.eliminado_en.is_(None),
        Gasto.fecha.between(filtro.desde, filtro.hasta),
    )
    if filtro.medio_pago == "otro":
        stmt = stmt.where(Gasto.medio_pago_id.is_(None))
    elif filtro.medio_pago is not None:
        stmt = stmt.where(Gasto.medio_pago_id == filtro.medio_pago)
    if filtro.tipo == "oficina":
        stmt = stmt.where(Gasto.es_oficina.is_(True))
    elif filtro.tipo == "personal":
        stmt = stmt.where(Gasto.es_oficina.is_(False))
    # Del más reciente al más antiguo.
    return stmt.order_by(Gasto.fecha.desc(), Gasto.creado_en.desc())


def listar(db: Session, filtro: FiltroGastos) -> Sequence[Gasto]:
    return db.scalars(consulta(filtro)).all()


def obtener(db: Session, gasto_id: UUID) -> Gasto:
    gasto = db.get(Gasto, gasto_id)
    if gasto is None or gasto.eliminado_en is not None:
        raise NoEncontrado("El gasto no existe.")
    return gasto


def guardar(db: Session, gasto_id: UUID, datos: GastoIn) -> Gasto:
    """Crea o actualiza el gasto con ese id (idempotente: repetir el PUT no duplica nada)."""
    if datos.fecha > hoy() + timedelta(days=1):  # 1 día de margen por zonas horarias en viajes
        raise DatosInvalidos("La fecha no puede ser futura.")
    if datos.medio_pago_id is None and not datos.nota:
        raise DatosInvalidos("Si eliges «Otro», explica en la nota de dónde salió el dinero.")
    if db.get(Moneda, datos.moneda_codigo) is None:
        raise DatosInvalidos(f"La moneda {datos.moneda_codigo} no existe.")
    if datos.medio_pago_id is not None and db.get(MedioPago, datos.medio_pago_id) is None:
        raise DatosInvalidos("El medio de pago no existe.")

    momento = ahora()
    valores = {
        "fecha": datos.fecha,
        "monto": datos.monto,
        "moneda_codigo": datos.moneda_codigo,
        "medio_pago_id": datos.medio_pago_id,
        "es_oficina": datos.es_oficina,
        "nota": datos.nota,
        "actualizado_en": momento,
    }
    creado_en = min(datos.creado_en or momento, momento)
    stmt = (
        pg_insert(Gasto)
        .values(id=gasto_id, creado_en=creado_en, **valores)
        .on_conflict_do_update(
            index_elements=[Gasto.id],
            set_=valores,
            where=Gasto.eliminado_en.is_(None),  # un gasto eliminado no "revive"
        )
        .returning(Gasto.id)
    )
    if db.execute(stmt).first() is None:
        db.rollback()
        raise YaEliminado("Este gasto fue eliminado.")
    db.commit()
    return db.get(Gasto, gasto_id, populate_existing=True)


def eliminar(db: Session, gasto_id: UUID) -> None:
    """Borrado lógico. Idempotente: eliminar algo ya eliminado (o inexistente) no falla.

    La fila queda (para que un reintento viejo no lo "reviva"), pero la foto se borra del disco.
    """
    gasto = db.get(Gasto, gasto_id)
    if gasto is None or gasto.eliminado_en is not None:
        return
    momento = ahora()
    foto = gasto.foto_path
    gasto.eliminado_en = momento
    gasto.actualizado_en = momento
    gasto.foto_path = None
    db.commit()
    if foto:
        fotos.borrar_archivos([foto])


def contar_activos(db: Session, condicion: ColumnElement[bool]) -> int:
    return db.scalar(
        select(func.count()).select_from(Gasto).where(Gasto.eliminado_en.is_(None), condicion)
    )


def purgar_eliminados(db: Session, condicion: ColumnElement[bool]) -> list[str]:
    """Borra de verdad los gastos ya eliminados que cumplen la condición.

    Se usa antes de eliminar un medio de pago o una moneda "sin gastos": los gastos
    eliminados todavía los referencian por FK. Devuelve las fotos a borrar del disco.
    """
    fotos = db.scalars(
        delete(Gasto)
        .where(Gasto.eliminado_en.is_not(None), condicion)
        .returning(Gasto.foto_path)
        .execution_options(synchronize_session=False)
    ).all()
    return [f for f in fotos if f]
