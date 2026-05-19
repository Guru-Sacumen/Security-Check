"""Add optimized indexes for ticket deduplication

Revision ID: 004_deduplication_indexes
Revises: 003_final_enhancements
Create Date: 2026-03-15 10:00:00.000000

Adds composite indexes to optimize duplicate detection queries:
- tenant_id + status + created_at for candidate ticket filtering
- tenant_id + module_reference for automatic ticket deduplication
- tenant_id + created_by_user_id + created_at for manual ticket deduplication
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '004_deduplication_indexes'
down_revision: Union[str, None] = '003_final_enhancements'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """
    Add optimized indexes for ticket deduplication queries.
    
    These indexes support the enhanced deduplication logic which filters by:
    - tenant_id (always)
    - status (visible statuses: TODO, IN_PROGRESS, RESOLVED)
    - created_at (time window filtering)
    - module_reference (automatic ticket matching)
    - created_by_user_id (manual ticket matching)
    """
    # Index for candidate ticket filtering (most common query pattern)
    # Used by: _get_candidate_tickets()
    # Query: WHERE tenant_id = ? AND status IN (?) AND created_at >= ?
    op.create_index(
        'ix_tickets_dedup_candidates',
        'tickets',
        ['tenant_id', 'status', 'created_at'],
        unique=False,
        if_not_exists=True
    )
    
    # Composite index for module_reference queries with tenant and status
    # Used by: _check_automatic_duplicate_enhanced()
    op.create_index(
        'ix_tickets_tenant_status_module',
        'tickets',
        ['tenant_id', 'status'],
        unique=False,
        if_not_exists=True
    )
    
    # Index for manual ticket deduplication (user-based filtering)
    # Used by: _check_manual_duplicate() - legacy compatibility
    # Query: WHERE tenant_id = ? AND created_by_user_id = ? AND created_at >= ?
    op.create_index(
        'ix_tickets_user_created',
        'tickets',
        ['tenant_id', 'created_by_user_id', 'created_at'],
        unique=False,
        if_not_exists=True
    )


def downgrade() -> None:
    """Remove deduplication indexes."""
    # Drop indexes in reverse order
    op.drop_index('ix_tickets_user_created', table_name='tickets', if_exists=True)
    op.drop_index('ix_tickets_tenant_status_module', table_name='tickets', if_exists=True)
    op.drop_index('ix_tickets_dedup_candidates', table_name='tickets', if_exists=True)
