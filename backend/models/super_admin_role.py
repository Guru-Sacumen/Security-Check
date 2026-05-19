# models/super_admin_role.py - Super Admin Role model
from datetime import datetime
from sqlalchemy import Column, String, DateTime, ForeignKey, Enum, Index
from sqlalchemy.orm import relationship
from models.base import Base


class SuperAdminRoleEnum:
    SUPER_ADMIN = "SUPER_ADMIN"
    ADMIN = "SUPER_ADMIN_ADMIN"
    USER = "SUPER_ADMIN_USER"


class SuperAdminRole(Base):
    """
    Super Admin Role model for managing Super Admin panel access levels.
    
    This table defines the role hierarchy for users with superadmin=True flag:
    - SUPER_ADMIN: Can add Admin/User, has full access to all features
    - ADMIN: Can add Users only, has full access to operations, cannot delete Super Admin/Admin
    - USER: Read-only access, cannot create/edit/delete users or perform admin operations
    
    Attributes:
        id: UUID primary key
        user_id: Foreign key to users table (one-to-one relationship)
        role: Role enum (SUPER_ADMIN, ADMIN, USER)
        created_at: Timestamp of creation
        updated_at: Timestamp of last update
        created_by: User ID who created this role assignment
    """
    __tablename__ = "super_admin_roles"

    id = Column(String, primary_key=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
    role = Column(Enum("SUPER_ADMIN", "SUPER_ADMIN_ADMIN", "SUPER_ADMIN_USER", name="superadminroleenum"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_by = Column(String, ForeignKey("users.id"), nullable=True)

    # Relationships
    user = relationship("User", foreign_keys=[user_id], back_populates="super_admin_role")
    creator = relationship("User", foreign_keys=[created_by])

    __table_args__ = (
        Index("ix_super_admin_roles_user_id", "user_id", unique=True),
        Index("ix_super_admin_roles_role", "role"),
    )
