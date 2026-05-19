"""Create super admin roles table

Revision ID: 026_super_admin_roles
Revises: 025_add_endpoint_health
Create Date: 2026-04-15 10:47:00.000000

This migration adds:
- super_admin_roles table for managing Super Admin panel access levels
- Enum type for superadminroleenum (SUPER_ADMIN, ADMIN, USER)
- Proper indexes for performance

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = '026_super_admin_roles'
down_revision = '025_add_endpoint_health'
branch_labels = None
depends_on = None


def upgrade():
    """Create super_admin_roles table"""
    
    # Create super_admin_roles table if it doesn't exist
    connection = op.get_bind()
    
    # Check if table exists
    result = connection.execute(sa.text("""
        SELECT EXISTS (
            SELECT FROM information_schema.tables 
            WHERE table_name = 'super_admin_roles'
        )
    """))
    table_exists = result.scalar()
    
    if not table_exists:
        # Create enum type for super admin roles (ignore if exists)
        try:
            connection.execute(sa.text("CREATE TYPE superadminroleenum AS ENUM ('SUPER_ADMIN', 'SUPER_ADMIN_ADMIN', 'SUPER_ADMIN_USER')"))
        except Exception:
            pass  # Enum might already exist
        
        # Create table using raw SQL to avoid enum issues
        connection.execute(sa.text("""
            CREATE TABLE super_admin_roles (
                id VARCHAR PRIMARY KEY,
                user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                role superadminroleenum NOT NULL,
                created_at TIMESTAMP,
                updated_at TIMESTAMP,
                created_by VARCHAR
            )
        """))
        
        # Create indexes
        connection.execute(sa.text("""
            CREATE UNIQUE INDEX ix_super_admin_roles_user_id ON super_admin_roles(user_id)
        """))
        connection.execute(sa.text("""
            CREATE INDEX ix_super_admin_roles_role ON super_admin_roles(role)
        """))


def downgrade():
    """Drop super_admin_roles table and enum"""
    
    # Drop indexes
    op.drop_index(op.f('ix_super_admin_roles_role'), table_name='super_admin_roles')
    op.drop_index(op.f('ix_super_admin_roles_user_id'), table_name='super_admin_roles')
    
    # Drop table
    op.drop_table('super_admin_roles')
    
    # Drop enum type
    op.execute("DROP TYPE IF EXISTS superadminroleenum")
