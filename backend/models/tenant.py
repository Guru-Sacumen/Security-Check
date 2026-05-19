# models/tenant.py - Tenant related models
from datetime import datetime
from sqlalchemy import Column, String, DateTime, ForeignKey, Boolean, Enum, Text
from sqlalchemy.orm import relationship
from models.base import Base, RoleEnum


class Tenant(Base):
    """
    Tenant model for multi-tenant SaaS platform.
    
    Attributes:
        id: UUID primary key
        name: Unique tenant name
        domain: Optional domain for tenant identification
        company_address: Optional company address
        mobile_number: Optional mobile number
        designation: Optional job title/position
        created_at: Timestamp of creation
    """
    __tablename__ = "tenants"

    id = Column(String, primary_key=True)
    name = Column(String, unique=True, nullable=False)
    domain = Column(String, unique=True, nullable=True)
    company_address = Column(Text, nullable=True)
    mobile_number = Column(String, nullable=True)
    designation = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    members = relationship("Membership", back_populates="tenant")
    connectors = relationship("Connector", back_populates="tenant")


class Membership(Base):
    __tablename__ = "memberships"

    id = Column(String, primary_key=True)
    tenant_id = Column(String, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role = Column(Enum('super_admin', 'admin', 'user', 'viewer', name="roleenum"), default="user", nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    tenant = relationship("Tenant", back_populates="members")
    user = relationship("User", back_populates="memberships")

    __table_args__ = (
        {"schema": None},  # Add table args if needed
    )
