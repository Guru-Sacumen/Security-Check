"""Update super admin role enum to underscore format

Revision ID: 027_update_super_admin_role_enum
Revises: 026_super_admin_roles
Create Date: 2026-04-15 12:49:52.413655

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '027_update_super_admin_role_enum'
down_revision: Union[str, None] = '026_super_admin_roles'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Update super admin role enum to use underscore format"""
    connection = op.get_bind()
    
    # First, convert the column to text to allow any value
    connection.execute(sa.text("""
        ALTER TABLE super_admin_roles 
        ALTER COLUMN role TYPE TEXT
    """))
    
    # Update existing data to use new role names
    # Map old roles to new roles
    connection.execute(sa.text("""
        UPDATE super_admin_roles 
        SET role = CASE 
            WHEN role = 'ADMIN' THEN 'SUPER_ADMIN_ADMIN'
            WHEN role = 'USER' THEN 'SUPER_ADMIN_USER'
            ELSE role
        END
    """))
    
    # Drop the old enum type
    try:
        connection.execute(sa.text("DROP TYPE IF EXISTS superadminroleenum"))
    except Exception:
        pass
    
    # Create new enum with correct values
    connection.execute(sa.text("CREATE TYPE superadminroleenum AS ENUM ('SUPER_ADMIN', 'SUPER_ADMIN_ADMIN', 'SUPER_ADMIN_USER')"))
    
    # Convert the column back to enum type
    connection.execute(sa.text("""
        ALTER TABLE super_admin_roles 
        ALTER COLUMN role TYPE superadminroleenum 
        USING role::superadminroleenum
    """))


def downgrade() -> None:
    """Revert to original enum values"""
    connection = op.get_bind()
    
    # Convert column to text
    connection.execute(sa.text("""
        ALTER TABLE super_admin_roles 
        ALTER COLUMN role TYPE TEXT
    """))
    
    # Update data to use old role names
    connection.execute(sa.text("""
        UPDATE super_admin_roles 
        SET role = CASE 
            WHEN role = 'SUPER_ADMIN_ADMIN' THEN 'ADMIN'
            WHEN role = 'SUPER_ADMIN_USER' THEN 'USER'
            ELSE role
        END
    """))
    
    # Drop current enum
    try:
        connection.execute(sa.text("DROP TYPE IF EXISTS superadminroleenum"))
    except Exception:
        pass
    
    # Create old enum
    connection.execute(sa.text("CREATE TYPE superadminroleenum AS ENUM ('SUPER_ADMIN', 'ADMIN', 'USER')"))
    
    # Convert column back to enum
    connection.execute(sa.text("""
        ALTER TABLE super_admin_roles 
        ALTER COLUMN role TYPE superadminroleenum 
        USING role::superadminroleenum
    """))
