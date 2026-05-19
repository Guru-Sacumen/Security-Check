"""Add api_link and url_endpoints to systems table

Revision ID: 016_add_api_link_url_endpoints
Revises: 015_clean_auth_columns
Create Date: 2026-03-26 18:21:07.945075

This migration adds api_link and url_endpoints columns to the systems table
to support storing API documentation links and endpoint configurations
for lab systems.

Columns added to systems table:
- api_link: URL to the system's API documentation
- url_endpoints: JSON/text list of available API endpoints
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '016_add_api_link_url_endpoints'
down_revision: Union[str, None] = '015_clean_auth_columns'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add api_link and url_endpoints columns to systems table
    op.add_column('systems', sa.Column('api_link', sa.String(500), nullable=True))
    op.add_column('systems', sa.Column('url_endpoints', sa.Text(), nullable=True))


def downgrade() -> None:
    # Remove api_link and url_endpoints columns from systems table
    op.drop_column('systems', 'url_endpoints')
    op.drop_column('systems', 'api_link')
