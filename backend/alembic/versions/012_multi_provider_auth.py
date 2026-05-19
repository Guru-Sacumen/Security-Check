"""Multi-provider authentication system

Revision ID: 012_multi_provider_auth
Revises: 011_sandbox_missing_columns
Create Date: 2026-03-20 13:30:00.000000

This migration implements the refined multi-provider authentication design:
- Adds auth_provider_enabled field to users table
- Creates users_auth_provider table for provider-specific data
- Migrates existing authentication data to new structure
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '012_multi_provider_auth'
down_revision: Union[str, None] = '011_sandbox_missing_columns'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """
    Implement multi-provider authentication system.
    
    This migration:
    1. Adds auth_provider_enabled field to users table
    2. Creates users_auth_provider table
    3. Migrates existing authentication data
    4. Updates indexes for performance
    """
    
    # Add auth_provider_enabled field to users table
    op.add_column('users', sa.Column('auth_provider_enabled', sa.Boolean(), nullable=False, server_default='false'))
    
    # Create users_auth_provider table
    op.create_table('users_auth_provider',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('provider_type', sa.String(), nullable=False),
        sa.Column('mfa_enabled', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('mfa_secret', sa.String(), nullable=True),
        sa.Column('totp_secret', sa.String(), nullable=True),
        sa.Column('totp_verified', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('google_subject', sa.String(), nullable=True),
        sa.Column('google_picture', sa.String(), nullable=True),
        sa.Column('active', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    
    # Create indexes for users_auth_provider
    op.create_index('ix_users_auth_provider_user_id', 'users_auth_provider', ['user_id'])
    op.create_index('ix_users_auth_provider_user_provider', 'users_auth_provider', ['user_id', 'provider_type'])
    op.create_index('ix_users_auth_provider_google_subject', 'users_auth_provider', ['google_subject'])
    
    # Migrate existing authentication data
    # Note: Since we're starting with clean schema, no migration of old auth data needed
    # All new users will use the multi-provider system from the start


def downgrade() -> None:
    """
    Rollback multi-provider authentication system.
    
    This migration:
    1. Drops users_auth_provider table
    2. Removes auth_provider_enabled field from users table
    """
    
    # Drop indexes
    op.drop_index('ix_users_auth_provider_google_subject', table_name='users_auth_provider')
    op.drop_index('ix_users_auth_provider_user_provider', table_name='users_auth_provider')
    op.drop_index('ix_users_auth_provider_user_id', table_name='users_auth_provider')
    
    # Drop users_auth_provider table
    op.drop_table('users_auth_provider')
    
    # Remove auth_provider_enabled field from users table
    op.drop_column('users', 'auth_provider_enabled')
