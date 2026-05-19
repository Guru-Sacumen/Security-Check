"""add tenant contact fields

Revision ID: 010_add_tenant_contact_fields
Revises: 009_lab_enhancements
Create Date: 2026-03-21 20:32:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '010_add_tenant_contact_fields'
down_revision: Union[str, None] = '009_lab_enhancements'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """
    Add contact fields to tenants table:
    - company_address: Company physical address
    - mobile_number: Contact phone number
    - designation: Job title/position
    """
    # Check if columns already exist before adding them
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    
    existing_tables = inspector.get_table_names()
    
    if 'tenants' in existing_tables:
        existing_columns = [col['name'] for col in inspector.get_columns('tenants')]
        
        # Add company_address field if it doesn't exist
        if 'company_address' not in existing_columns:
            op.add_column('tenants', sa.Column('company_address', sa.Text(), nullable=True))
        
        # Add mobile_number field if it doesn't exist
        if 'mobile_number' not in existing_columns:
            op.add_column('tenants', sa.Column('mobile_number', sa.String(), nullable=True))
        
        # Add designation field if it doesn't exist
        if 'designation' not in existing_columns:
            op.add_column('tenants', sa.Column('designation', sa.String(), nullable=True))


def downgrade() -> None:
    """
    Remove contact fields from tenants table
    """
    # Check if columns exist before dropping them
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    
    existing_tables = inspector.get_table_names()
    
    if 'tenants' in existing_tables:
        existing_columns = [col['name'] for col in inspector.get_columns('tenants')]
        
        # Drop columns in reverse order
        if 'designation' in existing_columns:
            op.drop_column('tenants', 'designation')
        
        if 'mobile_number' in existing_columns:
            op.drop_column('tenants', 'mobile_number')
        
        if 'company_address' in existing_columns:
            op.drop_column('tenants', 'company_address')
