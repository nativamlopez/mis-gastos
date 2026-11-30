import hmac
from datetime import timedelta

import bcrypt
import jwt
from fastapi import Response

from app.config import get_settings
from app.tiempo import ahora

COOKIE_SESION = "sesion"
ALGORITMO = "HS256"


def verificar_credenciales(usuario: str, password: str) -> bool:
    s = get_settings()
    try:
        clave_ok = bcrypt.checkpw(password.encode(), s.app_password_hash.encode())
    except ValueError:  # contraseña de más de 72 bytes o hash inválido
        clave_ok = False
    usuario_ok = hmac.compare_digest(usuario.encode(), s.app_usuario.encode())
    return usuario_ok and clave_ok


def crear_token(usuario: str) -> str:
    s = get_settings()
    momento = ahora()
    datos = {"sub": usuario, "iat": momento, "exp": momento + timedelta(days=s.sesion_dias)}
    return jwt.encode(datos, s.jwt_secret, algorithm=ALGORITMO)


def leer_token(token: str) -> dict | None:
    s = get_settings()
    try:
        datos = jwt.decode(
            token, s.jwt_secret, algorithms=[ALGORITMO], options={"require": ["sub", "iat", "exp"]}
        )
    except jwt.PyJWTError:
        return None
    if not hmac.compare_digest(str(datos["sub"]).encode(), s.app_usuario.encode()):
        return None
    return datos


def poner_cookie_sesion(response: Response, token: str) -> None:
    s = get_settings()
    response.set_cookie(
        COOKIE_SESION,
        token,
        max_age=s.sesion_dias * 24 * 3600,
        httponly=True,
        secure=s.cookie_secure,
        samesite="lax",
        path="/",
    )


def quitar_cookie_sesion(response: Response) -> None:
    s = get_settings()
    response.delete_cookie(
        COOKIE_SESION, httponly=True, secure=s.cookie_secure, samesite="lax", path="/"
    )
