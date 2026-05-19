from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision = "005_lab_systems_sandboxes"
down_revision = "004_deduplication_indexes"
branch_labels = None
depends_on = None

def upgrade():
    # Check if systems table already exists
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_tables = inspector.get_table_names()
    
    if 'systems' not in existing_tables:
        op.create_table("systems",
            sa.Column("id", sa.String(), nullable=False),
            sa.Column("tenant_id", sa.String(), nullable=True),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("category", sa.String(50), nullable=False),
            sa.Column("logo_url", sa.String(500), nullable=True),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("supports_virtual", sa.Boolean(), nullable=False, server_default="true"),
            sa.Column("supports_live", sa.Boolean(), nullable=False, server_default="true"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default="true"),
            sa.Column("created_at", sa.DateTime(), server_default=sa.text("NOW()")),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.text("NOW()")),
            sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
            sa.PrimaryKeyConstraint("id")
        )
    else:
        # Table exists, just create indexes if they don't exist
        existing_indexes = inspector.get_indexes("systems")
        index_names = [idx['name'] for idx in existing_indexes]
        
        if "ix_systems_tenant_id" not in index_names:
            op.create_index("ix_systems_tenant_id", "systems", ["tenant_id"])
        if "ix_systems_category" not in index_names:
            op.create_index("ix_systems_category", "systems", ["category"])

    # Check if sandboxes table already exists
    if 'sandboxes' not in existing_tables:
        op.create_table("sandboxes",
            sa.Column("id", sa.String(), nullable=False),
            sa.Column("tenant_id", sa.String(), nullable=False),
            sa.Column("system_id", sa.String(), nullable=True),
            sa.Column("sandbox_type", sa.String(10), nullable=False),
            sa.Column("status", sa.String(30), nullable=False, server_default="pending"),
            sa.Column("requested_by", sa.String(), nullable=False),
            sa.Column("system_name", sa.String(200), nullable=False),
            sa.Column("connector_type", sa.String(50), nullable=True),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("number_of_pages", sa.String(50), nullable=True),
            sa.Column("environment_details", sa.Text(), nullable=True),
            sa.Column("environment_url", sa.String(500), nullable=True),
            sa.Column("credentials_enc", sa.Text(), nullable=True),
            sa.Column("integration_goal", sa.Text(), nullable=True),
            sa.Column("dataset_size", sa.String(20), nullable=True),
            sa.Column("environment_type", sa.String(30), nullable=True),
            sa.Column("internal_notes", sa.Text(), nullable=True),
            sa.Column("ticket_id", sa.String(), nullable=True),
            sa.Column("activated_at", sa.DateTime(), nullable=True),
            sa.Column("terminated_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), server_default=sa.text("NOW()")),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.text("NOW()")),
            sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
            sa.ForeignKeyConstraint(["system_id"], ["systems.id"]),
            sa.ForeignKeyConstraint(["requested_by"], ["users.id"]),
            sa.PrimaryKeyConstraint("id")
        )
    else:
        # Table exists, just create indexes if they don't exist
        existing_indexes = inspector.get_indexes("sandboxes")
        index_names = [idx['name'] for idx in existing_indexes]
        
        if "ix_sandboxes_tenant_id" not in index_names:
            op.create_index("ix_sandboxes_tenant_id", "sandboxes", ["tenant_id"])
        if "ix_sandboxes_status" not in index_names:
            op.create_index("ix_sandboxes_status", "sandboxes", ["status"])

    # Check if sandbox_credential_links table already exists
    if 'sandbox_credential_links' not in existing_tables:
        op.create_table("sandbox_credential_links",
            sa.Column("id", sa.String(), nullable=False),
            sa.Column("sandbox_id", sa.String(), nullable=False),
            sa.Column("tenant_id", sa.String(), nullable=False),
            sa.Column("token", sa.String(), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("is_revoked", sa.Boolean(), nullable=False, server_default="false"),
            sa.Column("accessed_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), server_default=sa.text("NOW()")),
            sa.ForeignKeyConstraint(["sandbox_id"], ["sandboxes.id"]),
            sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("token", name="uq_sandbox_credential_token")
        )

    # Check if sandbox_audit_logs table already exists
    if 'sandbox_audit_logs' not in existing_tables:
        op.create_table("sandbox_audit_logs",
            sa.Column("id", sa.String(), nullable=False),
            sa.Column("sandbox_id", sa.String(), nullable=False),
            sa.Column("tenant_id", sa.String(), nullable=False),
            sa.Column("actor_id", sa.String(), nullable=False),
            sa.Column("action", sa.String(30), nullable=False),
            sa.Column("from_status", sa.String(30), nullable=True),
            sa.Column("to_status", sa.String(30), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), server_default=sa.text("NOW()")),
            sa.ForeignKeyConstraint(["sandbox_id"], ["sandboxes.id"]),
            sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
            sa.ForeignKeyConstraint(["actor_id"], ["users.id"]),
            sa.PrimaryKeyConstraint("id")
        )
        # Create index for new table
        op.create_index("ix_sandbox_audit_logs_sandbox_id", "sandbox_audit_logs", ["sandbox_id"])

def downgrade():
    op.drop_index("ix_sandbox_audit_logs_sandbox_id", table_name="sandbox_audit_logs")
    op.drop_index("ix_sandboxes_status", table_name="sandboxes")
    op.drop_index("ix_sandboxes_tenant_id", table_name="sandboxes")
    op.drop_index("ix_systems_category", table_name="systems")
    op.drop_index("ix_systems_tenant_id", table_name="systems")
    op.drop_table("sandbox_audit_logs")
    op.drop_table("sandbox_credential_links")
    op.drop_table("sandboxes")
    op.drop_table("systems")
