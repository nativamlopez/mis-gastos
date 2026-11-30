import asyncio
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.deps import sesion_actual
from app.schemas.auth import LoginIn, SesionOut
from app.security import crear_token, poner_cookie_sesion, quitar_cookie_sesion, verificar_credenciales
from app.tiempo import ahora

router = APIRouter(prefix="/auth", tags=["acceso"])

# Si el token tiene más de esto, /auth/yo lo renueva: la sesión dura 90 días desde el último uso.
RENOVAR_DESPUES_DE = timedelta(days=1)


@router.post("/login", response_model=SesionOut)
async def login(datos: LoginIn, response: Response) -> SesionOut:
    if not await asyncio.to_thread(verificar_credenciales, datos.usuario, datos.password):
        await asyncio.sleep(1)  # frena intentos de adivinar la contraseña
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuario o contraseña incorrectos.")
    poner_cookie_sesion(response, crear_token(datos.usuario))
    return SesionOut(usuario=datos.usuario)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response) -> None:
    quitar_cookie_sesion(response)


@router.get("/yo", response_model=SesionOut)
def yo(response: Response, sesion: dict = Depends(sesion_actual)) -> SesionOut:
    emitido = datetime.fromtimestamp(sesion["iat"], tz=timezone.utc)
    if ahora() - emitido > RENOVAR_DESPUES_DE:
        poner_cookie_sesion(response, crear_token(sesion["sub"]))
    return SesionOut(usuario=sesion["sub"])
