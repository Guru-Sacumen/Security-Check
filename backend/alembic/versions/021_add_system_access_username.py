"""Add access_username column to systems table and fix logo_url/api_link column types

Revision ID: add_system_access_username
Revises: add_sandbox_access_creds
Create Date: 2026-04-15 11:30:00.000000

This migration:
1. Adds the missing access_username column to the systems table
2. Changes logo_url and api_link columns from String(500) to TEXT to support long URLs

The access_username field stores the username for accessing lab systems.
The logo_url field is used to store either:
- External URLs to logo images
- Base64 data URIs (data:image/png;base64,...) for embedded logos

Base64 data URIs for typical logos can be 10KB-50KB in size, which far
exceeds the 500 character limit of the previous String(500) type.

The api_link field may also store long URLs that exceed 500 characters.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'add_system_access_username'
down_revision: Union[str, None] = 'add_sandbox_access_creds'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create alembic_version table if it doesn't exist
    # This is needed since the database was created manually without Alembic
    op.execute("""
        CREATE TABLE IF NOT EXISTS alembic_version (
            version_num VARCHAR(32) NOT NULL PRIMARY KEY
        )
    """)
    
    # Insert this revision as the current version if table is empty
    op.execute("""
        INSERT INTO alembic_version (version_num)
        SELECT 'add_system_access_username'
        WHERE NOT EXISTS (SELECT 1 FROM alembic_version)
    """)
    
    # Add access_username column to systems table
    op.add_column('systems', sa.Column('access_username', sa.String(200), nullable=True))
    
    # Change logo_url from String(500) to TEXT to support long data URIs
    op.alter_column('systems', 'logo_url',
                    existing_type=sa.String(),
                    type_=sa.Text(),
                    nullable=True)
    
    # Change api_link from String(500) to TEXT to support long URLs
    op.alter_column('systems', 'api_link',
                    existing_type=sa.String(500),
                    type_=sa.Text(),
                    nullable=True)


def downgrade() -> None:
    # Remove access_username column
    op.drop_column('systems', 'access_username')
    
    # Revert back to String(500)
    op.alter_column('systems', 'logo_url',
                    existing_type=sa.Text(),
                    type_=sa.String(),
                    nullable=True)
    
    op.alter_column('systems', 'api_link',
                    existing_type=sa.Text(),
                    type_=sa.String(500),
                    nullable=True)
