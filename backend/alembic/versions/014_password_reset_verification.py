"""Add verification fields to password_resets table

Revision ID: 014_password_reset_verification
Revises: 013_restricted_domains
Create Date: 2026-03-21 08:30:00.000000

Adds missing columns to password_resets table:
- verification_code: 6-digit verification code for email verification
- expires_at: Code expiration timestamp (10 minutes)
- attempts: Number of verification attempts (max 5)
- is_verified: Whether the code has been verified
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '014_password_reset_verification'
down_revision: Union[str, None] = '013_restricted_domains'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_columns = [col['name'] for col in inspector.get_columns('password_resets')]

    if 'verification_code' not in existing_columns:
        op.add_column('password_resets', sa.Column('verification_code', sa.String(6), nullable=True))

    if 'expires_at' not in existing_columns:
        op.add_column('password_resets', sa.Column('expires_at', sa.DateTime(), nullable=True))

    if 'attempts' not in existing_columns:
        op.add_column('password_resets', sa.Column('attempts', sa.Integer(), server_default='0', nullable=False))

    if 'is_verified' not in existing_columns:
        op.add_column('password_resets', sa.Column('is_verified', sa.Boolean(), server_default='false', nullable=False))


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_columns = [col['name'] for col in inspector.get_columns('password_resets')]

    if 'is_verified' in existing_columns:
        op.drop_column('password_resets', 'is_verified')
    if 'attempts' in existing_columns:
        op.drop_column('password_resets', 'attempts')
    if 'expires_at' in existing_columns:
        op.drop_column('password_resets', 'expires_at')
    if 'verification_code' in existing_columns:
        op.drop_column('password_resets', 'verification_code')
