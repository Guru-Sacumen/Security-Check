from alembic import op
import sqlalchemy as sa

revision = "018_ticket_attachment_blob"
down_revision = "017_add_tenant_module_visibility"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "ticket_attachments",
        sa.Column("file_blob", sa.LargeBinary(), nullable=True)
    )
    op.alter_column("ticket_attachments", "file_path", nullable=True)


def downgrade():
    op.alter_column("ticket_attachments", "file_path", nullable=False)
    op.drop_column("ticket_attachments", "file_blob")
