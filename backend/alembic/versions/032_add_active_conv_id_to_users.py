"""Add active_conv_id to users table

Revision ID: 032_add_active_conv_id_to_users
Revises: 031_add_chat_tables
Create Date: 2026-05-14 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = '032_add_active_conv_id_to_users'
down_revision = '031_add_chat_tables'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        'users',
        sa.Column(
            'active_conv_id',
            sa.String(),
            sa.ForeignKey('chat_conversations.id', ondelete='SET NULL'),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column('users', 'active_conv_id')
