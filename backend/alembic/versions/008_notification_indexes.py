"""Add notification indexes for performance

Revision ID: 008_notification_indexes
Revises: 007
Create Date: 2024-01-15
"""
from alembic import op
import sqlalchemy as sa

revision = '008_notification_indexes'
down_revision = '007_request_acess'
branch_labels = None
depends_on = None


def upgrade():
    """
    Add indexes to notifications table for improved query performance.
    
    Indexes:
        - ix_notifications_recipient_user_id: Fast lookup by recipient
        - ix_notifications_is_read: Fast filtering by read status
        - ix_notifications_created_at: Fast sorting by date
        - ix_notifications_tenant_recipient: Composite for tenant+user queries
    """
    # Create individual column indexes
    op.create_index(
        'ix_notifications_recipient_user_id',
        'notifications',
        ['recipient_user_id'],
        unique=False
    )
    
    op.create_index(
        'ix_notifications_is_read',
        'notifications',
        ['is_read'],
        unique=False
    )
    
    op.create_index(
        'ix_notifications_created_at',
        'notifications',
        ['created_at'],
        unique=False
    )
    
    # Composite index for common query pattern: tenant + recipient + read status
    op.create_index(
        'ix_notifications_tenant_recipient_read',
        'notifications',
        ['tenant_id', 'recipient_user_id', 'is_read'],
        unique=False
    )


def downgrade():
    """Remove notification indexes."""
    op.drop_index('ix_notifications_tenant_recipient_read', table_name='notifications')
    op.drop_index('ix_notifications_created_at', table_name='notifications')
    op.drop_index('ix_notifications_is_read', table_name='notifications')
    op.drop_index('ix_notifications_recipient_user_id', table_name='notifications')
