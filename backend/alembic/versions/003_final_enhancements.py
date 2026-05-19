from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "003_final_enhancements"
down_revision = "002_support_system"
branch_labels = None
depends_on = None

def upgrade():
    op.create_index(
        "ix_tickets_status_category",
        "tickets",
        ["status_category"],
        if_not_exists=True
    )

    op.create_index(
        "ix_tickets_resolved_at",
        "tickets",
        ["resolved_at"],
        if_not_exists=True
    )

    op.create_index(
        "ix_memberships_role",
        "memberships",
        ["role"],
        if_not_exists=True
    )

def downgrade():
    op.drop_index("ix_memberships_role", table_name="memberships", if_exists=True)
    op.drop_index("ix_tickets_resolved_at", table_name="tickets", if_exists=True)
    op.drop_index("ix_tickets_status_category", table_name="tickets", if_exists=True)
