from fastapi import HTTPException, Request, status

from app.security import COOKIE_SESION, leer_token


def sesion_actual(request: Request) -> dict:
    """Datos del token de la cookie de sesión; 401 si no hay sesión válida."""
    token = request.cookies.get(COOKIE_SESION)
    datos = leer_token(token) if token else None
    if datos is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Sesión no válida. Vuelve a iniciar sesión."
        )
    return datos


def usuario_actual(request: Request) -> str:
    return sesion_actual(request)["sub"]
