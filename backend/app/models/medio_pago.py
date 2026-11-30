import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, String, func, text, true
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class MedioPago(Base):
    __tablename__ = "medios_pago"
    __table_args__ = (CheckConstraint("ultimos4 ~ '^[0-9]{4}$'", name="ultimos4_formato"),)

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    nombre: Mapped[str] = mapped_column(String(60))
    ultimos4: Mapped[str | None] = mapped_column(String(4))
    activo: Mapped[bool] = mapped_column(default=True, server_default=true())
    orden: Mapped[int]
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
