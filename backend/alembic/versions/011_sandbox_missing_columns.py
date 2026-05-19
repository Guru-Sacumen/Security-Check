"""Add missing sandbox columns

Revision ID: 011_sandbox_missing_columns
Revises: 010_add_tenant_contact_fields
Create Date: 2026-03-21

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '011_sandbox_missing_columns'
down_revision: Union[str, None] = '010_add_tenant_contact_fields'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_columns = [col['name'] for col in inspector.get_columns('sandboxes')]

    if 'custom_endpoints' not in existing_columns:
        op.add_column('sandboxes', sa.Column('custom_endpoints', sa.Text(), nullable=True))

    if 'selected_endpoints' not in existing_columns:
        op.add_column('sandboxes', sa.Column('selected_endpoints', sa.Text(), nullable=True))

    if 'custom_data_volume' not in existing_columns:
        op.add_column('sandboxes', sa.Column('custom_data_volume', sa.String(), nullable=True))

def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_columns = [col['name'] for col in inspector.get_columns('sandboxes')]

    if 'custom_data_volume' in existing_columns:
        op.drop_column('sandboxes', 'custom_data_volume')

    if 'selected_endpoints' in existing_columns:
        op.drop_column('sandboxes', 'selected_endpoints')

    if 'custom_endpoints' in existing_columns:
        op.drop_column('sandboxes', 'custom_endpoints')