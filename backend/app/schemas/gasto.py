from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints

from app.models import Gasto

TipoGasto = Literal["todos", "oficina", "personal"]


class GastoIn(BaseModel):
    """Estado completo del gasto. El mismo PUT sirve para crear y para editar."""

    fecha: date
    monto: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    moneda_codigo: str = Field(pattern=r"^[A-Z]{3}$")
    medio_pago_id: UUID | None = None  # None = "Otro (explicar en la nota)"
    es_oficina: bool
    nota: Annotated[str, StringConstraints(strip_whitespace=True, max_length=140)] = ""
    # Momento en que se anotó en el celular (para ordenar bien lo registrado sin señal).
    creado_en: AwareDatetime | None = None


class GastoOut(BaseModel):
    id: UUID
    fecha: date
    monto: Decimal
    moneda_codigo: str
    medio_pago_id: UUID | None
    es_oficina: bool
    nota: str
    tiene_foto: bool
    creado_en: datetime
    actualizado_en: datetime

    @classmethod
    def de_modelo(cls, g: Gasto) -> "GastoOut":
        return cls(
            id=g.id,
            fecha=g.fecha,
            monto=g.monto,
            moneda_codigo=g.moneda_codigo,
            medio_pago_id=g.medio_pago_id,
            es_oficina=g.es_oficina,
            nota=g.nota,
            tiene_foto=g.foto_path is not None,
            creado_en=g.creado_en,
            actualizado_en=g.actualizado_en,
        )
