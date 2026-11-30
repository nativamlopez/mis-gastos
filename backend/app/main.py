from fastapi import Depends, FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.deps import usuario_actual
from app.routers import auth, exportar, gastos, medios_pago, monedas, salud
from app.services.errores import ErrorNegocio

NOMBRES_CAMPOS = {
    "monto": "Monto",
    "moneda_codigo": "Moneda",
    "medio_pago_id": "Medio de pago",
    "es_oficina": "Oficina",
    "nota": "Nota",
    "fecha": "Fecha",
    "creado_en": "Creado en",
    "nombre": "Nombre",
    "ultimos4": "Últimos 4",
    "codigo": "Código",
    "activo": "Activo",
    "ids": "Orden",
    "desde": "Desde",
    "hasta": "Hasta",
    "tipo": "Tipo",
    "usuario": "Usuario",
    "password": "Contraseña",
    "foto": "Foto",
}


def crear_app() -> FastAPI:
    settings = get_settings()
    settings.validar_acceso()

    app = FastAPI(
        title="Mis gastos",
        docs_url="/api/docs" if settings.api_docs else None,
        openapi_url="/api/openapi.json" if settings.api_docs else None,
        redoc_url=None,
    )

    @app.exception_handler(ErrorNegocio)
    async def error_negocio(_: Request, exc: ErrorNegocio) -> JSONResponse:
        return JSONResponse({"detail": exc.mensaje}, status_code=exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def error_validacion(_: Request, exc: RequestValidationError) -> JSONResponse:
        errores = exc.errors()
        campo = next(
            (str(p) for p in reversed(errores[0]["loc"]) if isinstance(p, str)), ""
        ) if errores else ""
        mensaje = f"Revisa el campo «{NOMBRES_CAMPOS.get(campo, campo)}»." if campo else "Datos inválidos."
        return JSONResponse(
            {"detail": mensaje, "errores": jsonable_encoder(errores)}, status_code=422
        )

    app.include_router(salud.router, prefix="/api")
    app.include_router(auth.router, prefix="/api")
    protegido = [Depends(usuario_actual)]
    app.include_router(medios_pago.router, prefix="/api", dependencies=protegido)
    app.include_router(monedas.router, prefix="/api", dependencies=protegido)
    app.include_router(gastos.router, prefix="/api", dependencies=protegido)
    app.include_router(exportar.router, prefix="/api", dependencies=protegido)
    return app


app = crear_app()
