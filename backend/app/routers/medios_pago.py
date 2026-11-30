from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import MedioPago
from app.schemas.medio_pago import MedioPagoActualizar, MedioPagoCrear, MedioPagoOut, OrdenMediosIn
from app.services import medios_pago as servicio

router = APIRouter(prefix="/medios-pago", tags=["medios de pago"])


def _salida(medio: MedioPago, num_gastos: int) -> MedioPagoOut:
    return MedioPagoOut(
        id=medio.id,
        nombre=medio.nombre,
        ultimos4=medio.ultimos4,
        activo=medio.activo,
        orden=medio.orden,
        num_gastos=num_gastos,
    )


@router.get("", response_model=list[MedioPagoOut])
def listar(db: Session = Depends(get_db)):
    return [_salida(m, n) for m, n in servicio.listar(db)]


@router.post("", response_model=MedioPagoOut, status_code=status.HTTP_201_CREATED)
def crear(datos: MedioPagoCrear, db: Session = Depends(get_db)):
    return _salida(servicio.crear(db, datos), 0)


@router.put("/orden", status_code=status.HTTP_204_NO_CONTENT)
def reordenar(datos: OrdenMediosIn, db: Session = Depends(get_db)) -> None:
    servicio.reordenar(db, datos.ids)


@router.patch("/{medio_id}", response_model=MedioPagoOut)
def actualizar(medio_id: UUID, datos: MedioPagoActualizar, db: Session = Depends(get_db)):
    medio = servicio.actualizar(db, medio_id, datos)
    return _salida(medio, servicio.contar_gastos(db, medio_id))


@router.delete("/{medio_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar(medio_id: UUID, db: Session = Depends(get_db)) -> None:
    servicio.eliminar(db, medio_id)
