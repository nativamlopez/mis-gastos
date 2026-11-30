import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import CHAR, CheckConstraint, Date, DateTime, ForeignKey, Index, Numeric, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Gasto(Base):
    __tablename__ = "gastos"
    __table_args__ = (
        CheckConstraint("monto > 0", name="monto_positivo"),
        CheckConstraint("char_length(nota) <= 140", name="nota_largo"),
        # "Otro" (sin medio de pago) exige explicar en la nota.
        CheckConstraint("medio_pago_id IS NOT NULL OR btrim(nota) <> ''", name="otro_requiere_nota"),
        Index("ix_gastos_fecha", "fecha", postgresql_where=text("eliminado_en IS NULL")),
    )

    # El id lo genera el celular: así un reintento de sincronización no duplica el gasto.
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    fecha: Mapped[date] = mapped_column(Date)
    monto: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    moneda_codigo: Mapped[str] = mapped_column(
        CHAR(3), ForeignKey("monedas.codigo", ondelete="RESTRICT"), index=True
    )
    medio_pago_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("medios_pago.id", ondelete="RESTRICT"), index=True
    )
    es_oficina: Mapped[bool]
    nota: Mapped[str] = mapped_column(Text, default="", server_default="")
    foto_path: Mapped[str | None] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    eliminado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
