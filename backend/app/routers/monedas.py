from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Moneda
from app.schemas.moneda import MonedaActualizar, MonedaComun, MonedaCrear, MonedaOut
from app.services import monedas as servicio

router = APIRouter(prefix="/monedas", tags=["monedas"])


def _salida(moneda: Moneda, num_gastos: int) -> MonedaOut:
    return MonedaOut(
        codigo=moneda.codigo,
        nombre=moneda.nombre,
        simbolo=moneda.simbolo,
        activo=moneda.activo,
        por_defecto=moneda.por_defecto,
        num_gastos=num_gastos,
    )


@router.get("", response_model=list[MonedaOut])
def listar(db: Session = Depends(get_db)):
    return [_salida(m, n) for m, n in servicio.listar(db)]


@router.get("/comunes", response_model=list[MonedaComun])
def comunes():
    return servicio.comunes()


@router.post("", response_model=MonedaOut, status_code=status.HTTP_201_CREATED)
def crear(datos: MonedaCrear, db: Session = Depends(get_db)):
    return _salida(servicio.crear(db, datos), 0)


@router.patch("/{codigo}", response_model=MonedaOut)
def actualizar(codigo: str, datos: MonedaActualizar, db: Session = Depends(get_db)):
    moneda = servicio.actualizar(db, codigo, datos)
    return _salida(moneda, servicio.contar_gastos(db, moneda.codigo))


@router.post("/{codigo}/por-defecto", response_model=MonedaOut)
def marcar_por_defecto(codigo: str, db: Session = Depends(get_db)):
    moneda = servicio.marcar_por_defecto(db, codigo)
    return _salida(moneda, servicio.contar_gastos(db, moneda.codigo))


@router.delete("/{codigo}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar(codigo: str, db: Session = Depends(get_db)) -> None:
    servicio.eliminar(db, codigo)
