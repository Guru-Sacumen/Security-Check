"""Remove auth columns from users table

Revision ID: 015_clean_auth_columns
Revises: 014_password_reset_verification
Create Date: 2026-03-22 14:20:00.000000

This migration removes authentication columns from the users table
since they are now properly handled by the users_auth_provider table
created in 012_multi_provider_auth.

Columns to remove from users table:
- auth_provider
- google_subject
- mfa_enabled
- mfa_secret
- totp_secret
- totp_verified
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '015_clean_auth_columns'
down_revision: Union[str, None] = '014_password_reset_verification'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """
    Remove authentication columns from users table.
    
    These columns are now handled by the users_auth_provider table
    as part of the multi-provider authentication system.
    """
    
    # Remove unique constraint on google_subject first
    try:
        op.drop_constraint('users_google_subject_key', 'users', type_='unique')
    except:
        try:
            op.drop_constraint('uq_users_google_subject', 'users', type_='unique')
        except:
            # Constraint might not exist or have different name
            pass
    
    # Remove authentication columns from users table
    op.drop_column('users', 'totp_verified')
    op.drop_column('users', 'totp_secret')
    op.drop_column('users', 'mfa_secret')
    op.drop_column('users', 'mfa_enabled')
    op.drop_column('users', 'google_subject')
    op.drop_column('users', 'auth_provider')


def downgrade() -> None:
    """
    Add back authentication columns to users table.
    
    This is the reverse operation of upgrade().
    """
    
    # Add back authentication columns to users table
    op.add_column('users', sa.Column('auth_provider', sa.String(), nullable=False))
    op.add_column('users', sa.Column('google_subject', sa.String(), nullable=True))
    op.add_column('users', sa.Column('mfa_enabled', sa.Boolean(), nullable=False))
    op.add_column('users', sa.Column('mfa_secret', sa.String(), nullable=True))
    op.add_column('users', sa.Column('totp_secret', sa.String(), nullable=True))
    op.add_column('users', sa.Column('totp_verified', sa.Boolean(), nullable=False, server_default='false'))
    
    # Add back unique constraint on google_subject
    op.create_unique_constraint('users_google_subject_key', 'users', ['google_subject'])
