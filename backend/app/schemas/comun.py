import re
from typing import Annotated

from pydantic import StringConstraints

Nombre = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


def normalizar_ultimos4(valor: str | None) -> str | None:
    if valor is None:
        return None
    valor = valor.strip()
    if valor == "":
        return None
    if not re.fullmatch(r"[0-9]{4}", valor):
        raise ValueError("Los últimos 4 deben ser exactamente 4 números.")
    return valor
