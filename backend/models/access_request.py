# models/access_request.py - Access request model for ConnectX platform
from datetime import datetime
from sqlalchemy import Column, String, DateTime, Text, Boolean, Enum, ForeignKey
from sqlalchemy.orm import relationship
from models.base import Base


class AccessRequestStatus(str):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    DECLINED = "DECLINED"


class AccessRequest(Base):
    """
    Access request model for companies requesting access to ConnectX platform.
    
    Attributes:
        id: UUID primary key
        company_name: Name of the requesting company
        customer_name: Name of the customer/contact person
        email: Email address of the requester
        mobile_number: Mobile number of the requester
        company_address: Full address of the company
        designation: Job title/position of the requester
        description: Request description for access
        status: Current status of the request (PENDING, APPROVED, DECLINED)
        approved_by_user_id: User ID of the admin who approved/declined
        approved_at: Timestamp when request was approved/declined
        approval_note: Notes from admin regarding the decision
        deleted_at: Timestamp when the request was soft-deleted (null if not deleted)
        created_at: Timestamp of request creation
        updated_at: Timestamp of last update
    """
    __tablename__ = "access_requests"

    id = Column(String, primary_key=True)
    company_name = Column(String, nullable=False)
    customer_name = Column(String, nullable=False)
    email = Column(String, nullable=False, index=True)
    mobile_number = Column(String, nullable=True)
    company_address = Column(Text, nullable=True)
    designation = Column(String, nullable=True)
    description = Column(Text, nullable=False)
    status = Column(String, default=AccessRequestStatus.PENDING, nullable=False, index=True)
    approved_by_user_id = Column(String, ForeignKey("users.id"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    approval_note = Column(Text, nullable=True)
    tenant_id = Column(String, ForeignKey("tenants.id"), nullable=True)  # Link to created company
    deleted_at = Column(DateTime, nullable=True)  # Soft delete timestamp
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    # Relationship to user who approved/declined the request
    approved_by_user = relationship("User", foreign_keys=[approved_by_user_id])
    
    # Relationship to tenant if company was created
    tenant = relationship("Tenant", foreign_keys=[tenant_id])
