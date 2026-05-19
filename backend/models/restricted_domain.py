# models/restricted_domain.py - Restricted email domain model
from datetime import datetime
from sqlalchemy import Column, String, DateTime, Boolean, Index
from models.base import Base


class RestrictedDomain(Base):
    """
    Model for storing restricted email domains that are not allowed for registration.
    
    Attributes:
        id: UUID primary key
        domain: Email domain name (e.g., gmail.com, yahoo.com)
        is_active: Whether the restriction is active
        created_at: Timestamp of creation
        created_by: User ID who created the restriction
        updated_at: Timestamp of last update
        updated_by: User ID who last updated the restriction
    """
    __tablename__ = "restricted_domains"

    id = Column(String, primary_key=True)
    domain = Column(String, unique=True, nullable=False, index=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    created_by = Column(String, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    updated_by = Column(String, nullable=True)

    __table_args__ = (
        Index("ix_restricted_domains_domain", "domain"),
        Index("ix_restricted_domains_is_active", "is_active"),
    )

    def __repr__(self):
        return f"<RestrictedDomain(domain='{self.domain}', is_active={self.is_active})>"
