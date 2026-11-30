"""Esquema inicial: medios de pago, monedas y gastos.

Revision ID: 0001
Revises:
Create Date: 2026-11-30
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "medios_pago",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("nombre", sa.String(60), nullable=False),
        sa.Column("ultimos4", sa.String(4), nullable=True),
        sa.Column("activo", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("orden", sa.Integer(), nullable=False),
        sa.Column("creado_en", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("ultimos4 ~ '^[0-9]{4}$'", name=op.f("ck_medios_pago_ultimos4_formato")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_medios_pago")),
    )

    op.create_table(
        "monedas",
        sa.Column("codigo", sa.CHAR(3), nullable=False),
        sa.Column("nombre", sa.String(60), nullable=False),
        sa.Column("simbolo", sa.String(8), nullable=False),
        sa.Column("activo", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("por_defecto", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.CheckConstraint("codigo ~ '^[A-Z]{3}$'", name=op.f("ck_monedas_codigo_formato")),
        sa.CheckConstraint("activo OR NOT por_defecto", name=op.f("ck_monedas_por_defecto_activa")),
        sa.PrimaryKeyConstraint("codigo", name=op.f("pk_monedas")),
    )
    op.create_index(
        "uq_monedas_una_por_defecto",
        "monedas",
        ["por_defecto"],
        unique=True,
        postgresql_where=sa.text("por_defecto"),
    )

    op.create_table(
        "gastos",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("fecha", sa.Date(), nullable=False),
        sa.Column("monto", sa.Numeric(12, 2), nullable=False),
        sa.Column("moneda_codigo", sa.CHAR(3), nullable=False),
        sa.Column("medio_pago_id", sa.Uuid(), nullable=True),
        sa.Column("es_oficina", sa.Boolean(), nullable=False),
        sa.Column("nota", sa.Text(), server_default="", nullable=False),
        sa.Column("foto_path", sa.Text(), nullable=True),
        sa.Column("creado_en", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("actualizado_en", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("eliminado_en", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("monto > 0", name=op.f("ck_gastos_monto_positivo")),
        sa.CheckConstraint("char_length(nota) <= 140", name=op.f("ck_gastos_nota_largo")),
        sa.CheckConstraint(
            "medio_pago_id IS NOT NULL OR btrim(nota) <> ''", name=op.f("ck_gastos_otro_requiere_nota")
        ),
        sa.ForeignKeyConstraint(
            ["moneda_codigo"],
            ["monedas.codigo"],
            name=op.f("fk_gastos_moneda_codigo_monedas"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["medio_pago_id"],
            ["medios_pago.id"],
            name=op.f("fk_gastos_medio_pago_id_medios_pago"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_gastos")),
    )
    op.create_index(
        "ix_gastos_fecha", "gastos", ["fecha"], postgresql_where=sa.text("eliminado_en IS NULL")
    )
    op.create_index(op.f("ix_gastos_moneda_codigo"), "gastos", ["moneda_codigo"])
    op.create_index(op.f("ix_gastos_medio_pago_id"), "gastos", ["medio_pago_id"])


def downgrade() -> None:
    op.drop_table("gastos")
    op.drop_table("monedas")
    op.drop_table("medios_pago")
