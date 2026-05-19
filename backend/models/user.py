# models/user.py - User related models
from datetime import datetime
from sqlalchemy import Column, String, DateTime, ForeignKey, Boolean, Enum, Index, Integer
from sqlalchemy.orm import relationship
from models.base import Base


class User(Base):
    """
    User model for multi-tenant SaaS platform.
    
    Attributes:
        id: UUID primary key
        tenant_id: Foreign key to tenant (nullable for super_admin)
        email: Unique email address
        password_hash: Bcrypt hashed password
        full_name: User's display name
        created_at: Timestamp of creation
        superadmin: Whether user is a super admin
        auth_provider_enabled: Whether to use multi-provider authentication
    
    Note: All authentication-specific data (MFA, OAuth) is stored in 
    users_auth_provider table for clean separation of concerns.
    """
    __tablename__ = "users"

    id = Column(String, primary_key=True)
    tenant_id = Column(String, ForeignKey("tenants.id"), nullable=True)
    email = Column(String, unique=True, nullable=False)
    password_hash = Column(String, nullable=False)
    full_name = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    superadmin = Column(Boolean, default=False)
    auth_provider_enabled = Column(Boolean, default=False, nullable=False)
    failed_login_attempts = Column(Integer, default=0, nullable=False, server_default="0")
    locked_until = Column(DateTime, nullable=True)

    memberships = relationship("Membership", back_populates="user")
    refresh_tokens = relationship("RefreshToken", back_populates="user", cascade="all, delete-orphan")
    auth_providers = relationship("UserAuthProvider", back_populates="user", cascade="all, delete-orphan")
    tenant = relationship("Tenant", foreign_keys=[tenant_id])
    super_admin_role = relationship("SuperAdminRole", foreign_keys="SuperAdminRole.user_id", back_populates="user", uselist=False, cascade="all, delete-orphan")


class PasswordReset(Base):
    """
    Password reset token model with 6-digit verification code support.
    
    Attributes:
        token: Unique reset token (primary key)
        user_id: Foreign key to user
        verification_code: 6-digit verification code for email verification
        expires_at: Code expiration timestamp (10 minutes)
        attempts: Number of verification attempts (max 5)
        is_verified: Whether the code has been verified
        created_at: Timestamp of creation
    """
    __tablename__ = "password_resets"

    token = Column(String, primary_key=True)
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    verification_code = Column(String(6), nullable=True)
    expires_at = Column(DateTime, nullable=True)
    attempts = Column(Integer, default=0)
    is_verified = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User")


class RefreshToken(Base):
    """
    Refresh token model for JWT token rotation.
    
    Attributes:
        id: UUID primary key
        user_id: Foreign key to user
        token: Hashed refresh token
        expires_at: Token expiration timestamp
        created_at: Timestamp of creation
        revoked: Whether token has been revoked
        replaced_by: Token that replaced this one (for rotation tracking)
    """
    __tablename__ = "refresh_tokens"

    id = Column(String, primary_key=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token = Column(String, unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    revoked = Column(Boolean, default=False, nullable=False)
    replaced_by = Column(String, nullable=True)

    user = relationship("User", back_populates="refresh_tokens")

    __table_args__ = (
        Index("ix_refresh_tokens_user_id", "user_id"),
        Index("ix_refresh_tokens_expires_at", "expires_at"),
    )
