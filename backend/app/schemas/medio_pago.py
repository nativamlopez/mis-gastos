from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.schemas.comun import Nombre, normalizar_ultimos4


class MedioPagoOut(BaseModel):
    id: UUID
    nombre: str
    ultimos4: str | None
    activo: bool
    orden: int
    num_gastos: int


class MedioPagoCrear(BaseModel):
    nombre: Nombre
    ultimos4: str | None = None

    _ultimos4 = field_validator("ultimos4")(normalizar_ultimos4)


class MedioPagoActualizar(BaseModel):
    """Solo se cambian los campos enviados. ultimos4 = null lo borra."""

    nombre: Nombre | None = None
    ultimos4: str | None = None
    activo: bool | None = None

    _ultimos4 = field_validator("ultimos4")(normalizar_ultimos4)


class OrdenMediosIn(BaseModel):
    ids: list[UUID] = Field(min_length=1)
