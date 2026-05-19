# models/user_auth_provider.py - User Authentication Provider model
from datetime import datetime
from sqlalchemy import Column, String, DateTime, ForeignKey, Boolean, Enum, Index
from sqlalchemy.orm import relationship
from models.base import Base


class AuthProviderEnum:
    """Enumeration of supported authentication providers."""
    LOCAL = "LOCAL"
    GOOGLE_AUTH = "GOOGLE_AUTH"
    GOOGLE_AUTH_MANUAL = "GOOGLE_AUTH_MANUAL"
    MICROSOFT_AUTH = "MICROSOFT_AUTH"
    MICROSOFT_AUTH_MANUAL = "MICROSOFT_AUTH_MANUAL"
    OKTA_AUTH = "OKTA_AUTH"
    OKTA_AUTH_MANUAL = "OKTA_AUTH_MANUAL"


class UserAuthProvider(Base):
    """
    User authentication provider model for multi-provider authentication.
    
    This table stores authentication provider-specific data for each user,
    allowing multiple authentication methods per user while maintaining
    clean separation of concerns.
    
    Attributes:
        id: UUID primary key
        user_id: Foreign key to user
        provider_type: Type of authentication provider
        mfa_enabled: Whether MFA is enabled for this provider
        mfa_secret: MFA secret key
        totp_secret: TOTP secret (same as mfa_secret for TOTP)
        totp_verified: Whether TOTP has been verified
        google_subject: Google OAuth subject identifier
        google_picture: Google profile picture URL
        active: Whether this provider is active for the user
        created_at: Timestamp of creation
        updated_at: Timestamp of last update
    """
    __tablename__ = "users_auth_provider"

    id = Column(String, primary_key=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    provider_type = Column(String, nullable=False)
    mfa_enabled = Column(Boolean, default=False, nullable=False)
    mfa_secret = Column(String, nullable=True)
    totp_secret = Column(String, nullable=True)
    totp_verified = Column(Boolean, default=False, nullable=False)
    google_subject = Column(String, nullable=True)
    google_picture = Column(String, nullable=True)
    active = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="auth_providers")

    __table_args__ = (
        Index("ix_users_auth_provider_user_id", "user_id"),
        Index("ix_users_auth_provider_user_provider", "user_id", "provider_type"),
        Index("ix_users_auth_provider_google_subject", "google_subject"),
    )
