from sqlalchemy import CHAR, CheckConstraint, Index, String, false, text, true
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Moneda(Base):
    __tablename__ = "monedas"
    __table_args__ = (
        CheckConstraint("codigo ~ '^[A-Z]{3}$'", name="codigo_formato"),
        CheckConstraint("activo OR NOT por_defecto", name="por_defecto_activa"),
        # Solo una moneda puede ser la moneda por defecto.
        Index(
            "uq_monedas_una_por_defecto",
            "por_defecto",
            unique=True,
            postgresql_where=text("por_defecto"),
        ),
    )

    codigo: Mapped[str] = mapped_column(CHAR(3), primary_key=True)
    nombre: Mapped[str] = mapped_column(String(60))
    simbolo: Mapped[str] = mapped_column(String(8))
    activo: Mapped[bool] = mapped_column(default=True, server_default=true())
    por_defecto: Mapped[bool] = mapped_column(default=False, server_default=false())
