"""Add logo_blob fields to systems table and access_url/access_username to sandboxes table

Revision ID: add_sandbox_access_creds
Revises: 
Create Date: 2026-04-07

This migration adds:
- logo_blob and logo_content_type columns to systems table (for binary logo storage)
- access_url and access_username columns to sandboxes table (for sandbox access credentials)

"""
from alembic import op
from sqlalchemy import text
import sqlalchemy as sa



# revision identifiers, used by Alembic.
revision = 'add_sandbox_access_creds'
down_revision = '019_connector_asset_blobs'  # Chain after connector asset blobs migration
branch_labels = None
depends_on = None


def upgrade():
    op.execute(text('''
        ALTER TABLE systems
        ADD COLUMN IF NOT EXISTS logo_blob BYTEA NULL,
        ADD COLUMN IF NOT EXISTS logo_content_type VARCHAR(50) NULL,
        ADD COLUMN IF NOT EXISTS version VARCHAR(50) NULL
    '''))
    
    op.execute(text('''
        ALTER TABLE sandboxes
        ADD COLUMN IF NOT EXISTS access_url VARCHAR(500) NULL,
        ADD COLUMN IF NOT EXISTS access_username VARCHAR(200) NULL
    '''))

def downgrade():
    op.execute(text('ALTER TABLE sandboxes DROP COLUMN IF EXISTS access_username'))
    op.execute(text('ALTER TABLE sandboxes DROP COLUMN IF EXISTS access_url'))
    op.execute(text('ALTER TABLE systems DROP COLUMN IF EXISTS version'))
    op.execute(text('ALTER TABLE systems DROP COLUMN IF EXISTS logo_content_type'))
    op.execute(text('ALTER TABLE systems DROP COLUMN IF EXISTS logo_blob'))