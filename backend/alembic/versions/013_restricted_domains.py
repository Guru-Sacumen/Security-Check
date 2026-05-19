"""Add restricted domains table

Revision ID: 013_restricted_domains
Revises: 012_multi_provider_auth
Create Date: 2026-03-18 22:45:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = '013_restricted_domains'
down_revision = '012_multi_provider_auth'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Create restricted_domains table
    op.create_table('restricted_domains',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('domain', sa.String(), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('created_by', sa.String(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.Column('updated_by', sa.String(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('domain')
    )
    
    # Create indexes
    op.create_index(op.f('ix_restricted_domains_domain'), 'restricted_domains', ['domain'], unique=False)
    op.create_index(op.f('ix_restricted_domains_is_active'), 'restricted_domains', ['is_active'], unique=False)


def downgrade() -> None:
    # Drop indexes
    op.drop_index(op.f('ix_restricted_domains_is_active'), table_name='restricted_domains')
    op.drop_index(op.f('ix_restricted_domains_domain'), table_name='restricted_domains')
    
    # Drop table
    op.drop_table('restricted_domains')
