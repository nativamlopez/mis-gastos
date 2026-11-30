from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.gasto import GastoIn, GastoOut, TipoGasto
from app.services import fotos
from app.services import gastos as servicio
from app.services.errores import Demasiado

router = APIRouter(prefix="/gastos", tags=["gastos"])

# La URL de la foto lleva ?v=<actualizado_en>: al cambiar la foto cambia la URL.
CACHE_FOTO = {"Cache-Control": "private, max-age=604800"}


@router.get("", response_model=list[GastoOut])
def listar(
    desde: date | None = Query(None, description="Por defecto, el primer día de este mes"),
    hasta: date | None = Query(None, description="Por defecto, el último día de este mes"),
    medio_pago_id: str | None = Query(None, description="UUID del medio, u 'otro'"),
    tipo: TipoGasto = "todos",
    db: Session = Depends(get_db),
):
    filtro = servicio.construir_filtro(desde, hasta, medio_pago_id, tipo)
    return [GastoOut.de_modelo(g) for g in servicio.listar(db, filtro)]


@router.get("/{gasto_id}", response_model=GastoOut)
def obtener(gasto_id: UUID, db: Session = Depends(get_db)):
    return GastoOut.de_modelo(servicio.obtener(db, gasto_id))


@router.put(
    "/{gasto_id}",
    response_model=GastoOut,
    responses={410: {"description": "El gasto fue eliminado; no se vuelve a crear."}},
)
def guardar(gasto_id: UUID, datos: GastoIn, db: Session = Depends(get_db)):
    """Crea o actualiza. El id lo genera el celular; repetir la llamada no duplica el gasto."""
    return GastoOut.de_modelo(servicio.guardar(db, gasto_id, datos))


@router.delete("/{gasto_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar(gasto_id: UUID, db: Session = Depends(get_db)) -> None:
    servicio.eliminar(db, gasto_id)


@router.post(
    "/{gasto_id}/foto",
    response_model=GastoOut,
    responses={404: {}, 410: {}, 413: {}, 422: {}},
)
def subir_foto(gasto_id: UUID, foto: UploadFile, db: Session = Depends(get_db)):
    """Guarda la foto del comprobante (multipart, campo `foto`). Repetirla la reemplaza."""
    contenido = foto.file.read(fotos.MAX_BYTES + 1)
    if len(contenido) > fotos.MAX_BYTES:
        raise Demasiado("La foto es demasiado grande (máximo 15 MB).")
    return GastoOut.de_modelo(fotos.guardar_foto(db, gasto_id, contenido))


@router.delete("/{gasto_id}/foto", status_code=status.HTTP_204_NO_CONTENT)
def quitar_foto(gasto_id: UUID, db: Session = Depends(get_db)) -> None:
    fotos.quitar_foto(db, gasto_id)


@router.get("/{gasto_id}/foto", response_class=FileResponse)
def ver_foto(gasto_id: UUID, db: Session = Depends(get_db)):
    ruta = fotos.archivo_foto(db, gasto_id, miniatura=False)
    return FileResponse(ruta, media_type="image/jpeg", headers=CACHE_FOTO)


@router.get("/{gasto_id}/foto/miniatura", response_class=FileResponse)
def ver_miniatura(gasto_id: UUID, db: Session = Depends(get_db)):
    ruta = fotos.archivo_foto(db, gasto_id, miniatura=True)
    return FileResponse(ruta, media_type="image/jpeg", headers=CACHE_FOTO)
