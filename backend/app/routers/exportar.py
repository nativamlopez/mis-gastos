from datetime import date

from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from starlette.background import BackgroundTask

from app.db import get_db
from app.schemas.gasto import TipoGasto
from app.services import exportar, gastos

router = APIRouter(tags=["exportar"])


@router.get("/export", response_class=FileResponse)
def exportar_zip(
    desde: date | None = Query(None, description="Por defecto, el primer día de este mes"),
    hasta: date | None = Query(None, description="Por defecto, el último día de este mes"),
    medio_pago_id: str | None = Query(None, description="UUID del medio, u 'otro'"),
    tipo: TipoGasto = "todos",
    db: Session = Depends(get_db),
):
    """ZIP con gastos_{desde}_{hasta}.xlsx y la carpeta fotos/, con los mismos filtros de la pantalla."""
    filtro = gastos.construir_filtro(desde, hasta, medio_pago_id, tipo)
    nombre, ruta = exportar.generar_zip(db, filtro)
    return FileResponse(
        ruta,
        media_type="application/zip",
        filename=nombre,
        headers={"Cache-Control": "no-store"},
        background=BackgroundTask(ruta.unlink, missing_ok=True),  # se borra después de enviarlo
    )
