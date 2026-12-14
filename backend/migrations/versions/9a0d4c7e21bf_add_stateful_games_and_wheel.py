"""Add persistent state for game rounds and daily wheel spins.

Revision ID: 9a0d4c7e21bf
Revises: c2e22d7266ae
Create Date: 2026-11-24
"""
from alembic import op
import sqlalchemy as sa


revision = "9a0d4c7e21bf"
down_revision = "c2e22d7266ae"
branch_labels = None
depends_on = None


def upgrade():
    connection = op.get_bind()
    columns = {column["name"] for column in sa.inspect(connection).get_columns("game_sessions")}
    with op.batch_alter_table("game_sessions") as batch_op:
        if "state" not in columns:
            batch_op.add_column(sa.Column("state", sa.JSON(), nullable=True))
        if "status" not in columns:
            batch_op.add_column(sa.Column("status", sa.String(length=16), server_default="completed", nullable=False))
            batch_op.create_index("ix_game_sessions_status", ["status"])

    if not sa.inspect(connection).has_table("wheel_spins"):
        op.create_table(
            "wheel_spins",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("spin_date", sa.Date(), nullable=False),
            sa.Column("segment", sa.String(length=32), nullable=False),
            sa.Column("reward", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("user_id", "spin_date", name="uq_wheel_user_date"),
        )
        op.create_index("ix_wheel_spins_user_id", "wheel_spins", ["user_id"])


def downgrade():
    connection = op.get_bind()
    if sa.inspect(connection).has_table("wheel_spins"):
        op.drop_index("ix_wheel_spins_user_id", table_name="wheel_spins")
        op.drop_table("wheel_spins")
    columns = {column["name"] for column in sa.inspect(connection).get_columns("game_sessions")}
    with op.batch_alter_table("game_sessions") as batch_op:
        if "status" in columns:
            batch_op.drop_index("ix_game_sessions_status")
            batch_op.drop_column("status")
        if "state" in columns:
            batch_op.drop_column("state")
