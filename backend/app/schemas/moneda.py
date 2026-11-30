from typing import Annotated

from pydantic import BaseModel, BeforeValidator, StringConstraints

from app.schemas.comun import Nombre

CodigoMoneda = Annotated[
    str,
    BeforeValidator(lambda v: v.strip().upper() if isinstance(v, str) else v),
    StringConstraints(pattern=r"^[A-Z]{3}$"),
]


class MonedaOut(BaseModel):
    codigo: str
    nombre: str
    simbolo: str
    activo: bool
    por_defecto: bool
    num_gastos: int


class MonedaComun(BaseModel):
    codigo: str
    nombre: str
    simbolo: str


class MonedaCrear(BaseModel):
    codigo: CodigoMoneda
    # Si no se envía, se usa el nombre conocido (BOB, USD, ...) o el mismo código.
    nombre: Nombre | None = None


class MonedaActualizar(BaseModel):
    nombre: Nombre | None = None
    activo: bool | None = None
