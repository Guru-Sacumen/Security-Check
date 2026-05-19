"""Add email_history table

Revision ID: 029_add_email_history_table
Revises: 028_connector_usecases
Create Date: 2026-04-20 10:48:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = '029_add_email_history_table'
down_revision = '028_connector_usecases'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Create email_history table
    op.create_table('email_history',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('access_request_id', sa.String(length=36), nullable=True),
        sa.Column('subject', sa.String(length=255), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('sent_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('sent_by_user_id', sa.String(length=36), nullable=False),
        sa.Column('email_status', sa.String(length=50), nullable=False, default='sent'),
        sa.Column('email_type', sa.String(length=50), nullable=False, default='manual'),
        sa.Column('recipient_email', sa.String(length=255), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['access_request_id'], ['access_requests.id'], ),
        sa.ForeignKeyConstraint(['sent_by_user_id'], ['users.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    
    # Create indexes
    op.create_index('ix_email_history_access_request_id', 'email_history', ['access_request_id'])
    op.create_index('ix_email_history_sent_by_user_id', 'email_history', ['sent_by_user_id'])
    op.create_index('ix_email_history_email_status', 'email_history', ['email_status'])
    op.create_index('ix_email_history_email_type', 'email_history', ['email_type'])
    op.create_index('ix_email_history_sent_at', 'email_history', ['sent_at'])


def downgrade() -> None:
    # Drop indexes
    op.drop_index('ix_email_history_sent_at', table_name='email_history')
    op.drop_index('ix_email_history_email_type', table_name='email_history')
    op.drop_index('ix_email_history_email_status', table_name='email_history')
    op.drop_index('ix_email_history_sent_by_user_id', table_name='email_history')
    op.drop_index('ix_email_history_access_request_id', table_name='email_history')
    
    # Drop table
    op.drop_table('email_history')
