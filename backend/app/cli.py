"""Utilidades de línea de comandos.

    python -m app.cli hash-password   -> pide una contraseña y muestra su hash bcrypt
    python -m app.cli secreto         -> genera un JWT_SECRET aleatorio
"""
import getpass
import secrets
import sys

import bcrypt


def hash_password() -> None:
    clave = getpass.getpass("Contraseña: ")
    if clave != getpass.getpass("Repite la contraseña: "):
        sys.exit("Las contraseñas no coinciden.")
    if len(clave) < 8:
        sys.exit("Usa al menos 8 caracteres.")
    if len(clave.encode()) > 72:
        sys.exit("Usa como máximo 72 bytes.")
    valor = bcrypt.hashpw(clave.encode(), bcrypt.gensalt(rounds=12)).decode()
    print("\nCopia esta línea en tu .env (con las comillas simples):\n")
    print(f"APP_PASSWORD_HASH='{valor}'")


def secreto() -> None:
    print(f"JWT_SECRET='{secrets.token_urlsafe(48)}'")


COMANDOS = {"hash-password": hash_password, "secreto": secreto}

if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in COMANDOS:
        sys.exit(__doc__)
    COMANDOS[sys.argv[1]]()
