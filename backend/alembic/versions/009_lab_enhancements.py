"""lab enhancements - add priority, due_date, data_volume, flags, and pending_endpoints

Revision ID: 009_lab_enhancements
Revises: 008_notification_indexes
Create Date: 2026-03-21 19:07:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '009_lab_enhancements'
down_revision: Union[str, None] = '008_notification_indexes'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """
    Add lab enhancements to sandboxes table:
    1. priority, due_date, data_volume fields
    2. data_gen_requested, endpoints_change_requested flags
    3. pending_endpoints field
    """
    # Check if columns already exist before adding them
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    
    existing_tables = inspector.get_table_names()
    
    if 'sandboxes' in existing_tables:
        existing_columns = [col['name'] for col in inspector.get_columns('sandboxes')]
        
        # Add priority field if it doesn't exist
        if 'priority' not in existing_columns:
            op.add_column('sandboxes', sa.Column('priority', sa.String(length=20), nullable=True))
        
        # Add due_date field if it doesn't exist
        if 'due_date' not in existing_columns:
            op.add_column('sandboxes', sa.Column('due_date', sa.String(length=20), nullable=True))
        
        # Add data_volume field if it doesn't exist
        if 'data_volume' not in existing_columns:
            op.add_column('sandboxes', sa.Column('data_volume', sa.String(length=50), nullable=True))
        
        # Add data_gen_requested flag if it doesn't exist
        if 'data_gen_requested' not in existing_columns:
            op.add_column('sandboxes', sa.Column('data_gen_requested', sa.Boolean(), nullable=True, server_default='false'))
        
        # Add endpoints_change_requested flag if it doesn't exist
        if 'endpoints_change_requested' not in existing_columns:
            op.add_column('sandboxes', sa.Column('endpoints_change_requested', sa.Boolean(), nullable=True, server_default='false'))
        
        # Add pending_endpoints field if it doesn't exist
        if 'pending_endpoints' not in existing_columns:
            op.add_column('sandboxes', sa.Column('pending_endpoints', sa.Text(), nullable=True))
        
        # Add custom_endpoints field if it doesn't exist
        if 'custom_endpoints' not in existing_columns:
            op.add_column('sandboxes', sa.Column('custom_endpoints', sa.Text(), nullable=True))
        
        # Add selected_endpoints field if it doesn't exist
        if 'selected_endpoints' not in existing_columns:
            op.add_column('sandboxes', sa.Column('selected_endpoints', sa.Text(), nullable=True))
        
        # Add custom_data_volume field if it doesn't exist
        if 'custom_data_volume' not in existing_columns:
            op.add_column('sandboxes', sa.Column('custom_data_volume', sa.Text(), nullable=True))


def downgrade() -> None:
    """
    Remove lab enhancements from sandboxes table
    """
    # Check if columns exist before dropping them
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    
    existing_tables = inspector.get_table_names()
    
    if 'sandboxes' in existing_tables:
        existing_columns = [col['name'] for col in inspector.get_columns('sandboxes')]
        
        # Drop columns in reverse order
        if 'custom_data_volume' in existing_columns:
            op.drop_column('sandboxes', 'custom_data_volume')
        
        if 'selected_endpoints' in existing_columns:
            op.drop_column('sandboxes', 'selected_endpoints')
        
        if 'custom_endpoints' in existing_columns:
            op.drop_column('sandboxes', 'custom_endpoints')
        
        if 'pending_endpoints' in existing_columns:
            op.drop_column('sandboxes', 'pending_endpoints')
        
        if 'endpoints_change_requested' in existing_columns:
            op.drop_column('sandboxes', 'endpoints_change_requested')
        
        if 'data_gen_requested' in existing_columns:
            op.drop_column('sandboxes', 'data_gen_requested')
        
        if 'data_volume' in existing_columns:
            op.drop_column('sandboxes', 'data_volume')
        
        if 'due_date' in existing_columns:
            op.drop_column('sandboxes', 'due_date')
        
        if 'priority' in existing_columns:
            op.drop_column('sandboxes', 'priority')
