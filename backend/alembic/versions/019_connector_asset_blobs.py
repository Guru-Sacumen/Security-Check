"""Add connector asset blob storage and tenant-specific overrides

Revision ID: 019_connector_asset_blobs
Revises: 018_ticket_attachment_blob
Create Date: 2026-04-09 12:30:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = "019_connector_asset_blobs"
down_revision = "018_ticket_attachment_blob"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add blob columns to connector_catalog table (URL columns remain)
    op.add_column('connector_catalog', sa.Column('logo_blob', sa.LargeBinary(), nullable=True))
    op.add_column('connector_catalog', sa.Column('logo_content_type', sa.String(), nullable=True))
    op.add_column('connector_catalog', sa.Column('guide_blob', sa.LargeBinary(), nullable=True))
    op.add_column('connector_catalog', sa.Column('guide_content_type', sa.String(), nullable=True))
    op.add_column('connector_catalog', sa.Column('json_blob', sa.LargeBinary(), nullable=True))
    op.add_column('connector_catalog', sa.Column('json_content_type', sa.String(), nullable=True))

    # Create tenant_connector_assets table for tenant-specific overrides
    op.create_table(
        "tenant_connector_assets",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("tenant_id", sa.String(), nullable=False),
        sa.Column("connector_id", sa.String(), nullable=False),
        sa.Column("logo_blob", sa.LargeBinary(), nullable=True),
        sa.Column("logo_content_type", sa.String(), nullable=True),
        sa.Column("guide_blob", sa.LargeBinary(), nullable=True),
        sa.Column("guide_content_type", sa.String(), nullable=True),
        sa.Column("json_blob", sa.LargeBinary(), nullable=True),
        sa.Column("json_content_type", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "connector_id", name="uq_tenant_connector_asset"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ),
    )


def downgrade() -> None:
    # Drop tenant_connector_assets table
    op.drop_table("tenant_connector_assets")

    # Remove blob columns from connector_catalog table
    op.drop_column('connector_catalog', 'json_content_type')
    op.drop_column('connector_catalog', 'json_blob')
    op.drop_column('connector_catalog', 'guide_content_type')
    op.drop_column('connector_catalog', 'guide_blob')
    op.drop_column('connector_catalog', 'logo_content_type')
    op.drop_column('connector_catalog', 'logo_blob')
