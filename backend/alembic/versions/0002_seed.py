"""Datos iniciales: medios Efectivo y QR / Transferencia; monedas BOB (por defecto) y USD.

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-30
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        sa.text(
            "INSERT INTO monedas (codigo, nombre, simbolo, activo, por_defecto) VALUES "
            "('BOB', 'Boliviano', 'Bs', true, true), "
            "('USD', 'Dólar estadounidense', 'USD', true, false)"
        )
    )
    op.execute(
        sa.text(
            "INSERT INTO medios_pago (nombre, orden) VALUES "
            "('Efectivo', 1), ('QR / Transferencia', 2)"
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            "DELETE FROM medios_pago WHERE nombre IN ('Efectivo', 'QR / Transferencia') "
            "AND NOT EXISTS (SELECT 1 FROM gastos WHERE gastos.medio_pago_id = medios_pago.id)"
        )
    )
    op.execute(
        sa.text(
            "DELETE FROM monedas WHERE codigo IN ('BOB', 'USD') "
            "AND NOT EXISTS (SELECT 1 FROM gastos WHERE gastos.moneda_codigo = monedas.codigo)"
        )
    )
