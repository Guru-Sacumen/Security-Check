"""Add tenant_module_visibility table

Revision ID: 017_add_tenant_module_visibility
Revises: 016_add_api_link_url_endpoints
Create Date: 2026-04-07 12:15:00.000000

This migration creates the tenant_module_visibility table to store
module visibility settings for each tenant. This allows super admins
to control which modules are visible to users of each tenant.

Table created:
- tenant_module_visibility: Stores module visibility settings per tenant
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '017_add_tenant_module_visibility'
down_revision: Union[str, None] = '016_add_api_link_url_endpoints'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create tenant_module_visibility table
    op.create_table(
        'tenant_module_visibility',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('tenant_id', sa.String(), nullable=False),
        sa.Column('visible_modules', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('tenant_id')
    )
    
    # Create index for faster lookups
    op.create_index('idx_tenant_module_visibility_tenant_id', 'tenant_module_visibility', ['tenant_id'])


def downgrade() -> None:
    # Drop the table
    op.drop_table('tenant_module_visibility')
