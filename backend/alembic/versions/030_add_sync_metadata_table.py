"""Add sync_metadata table for incremental sync

Revision ID: 030_add_sync_metadata_table
Revises: 029_add_email_history_table
Create Date: 2026-04-24 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '030_add_sync_metadata_table'
down_revision = '029_add_email_history_table'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'sync_metadata',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('sync_type', sa.String(length=100), nullable=False),
        sa.Column('file_hash', sa.String(length=64), nullable=True),
        sa.Column('row_checksums', sa.Text(), nullable=True),
        sa.Column('last_synced_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('now()'), nullable=True),
        sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('sync_type', name='uq_sync_metadata_sync_type'),
    )
    op.create_index('ix_sync_metadata_sync_type', 'sync_metadata', ['sync_type'])


def downgrade() -> None:
    op.drop_index('ix_sync_metadata_sync_type', table_name='sync_metadata')
    op.drop_table('sync_metadata')
