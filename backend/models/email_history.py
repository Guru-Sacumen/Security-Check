# models/email_history.py - Email history model for ConnectX platform
from datetime import datetime
from sqlalchemy import Column, String, DateTime, Text, ForeignKey
from sqlalchemy.orm import relationship
from models.base import Base


class EmailHistory(Base):
    """
    Email history model for tracking all emails sent to access request customers.
    
    Attributes:
        id: UUID primary key
        access_request_id: Foreign key to the access request
        subject: Email subject line
        message: Email body content
        sent_at: Timestamp when email was sent
        sent_by_user_id: User ID of the admin who sent the email
        email_status: Status of the email (sent, failed, etc.)
        email_type: Type of email (automatic, manual)
        recipient_email: Email address of the recipient
        created_at: Timestamp of record creation
        updated_at: Timestamp of last update
    """
    __tablename__ = "email_history"

    id = Column(String, primary_key=True)
    access_request_id = Column(String, ForeignKey("access_requests.id"), nullable=False)
    subject = Column(String, nullable=False)
    message = Column(Text, nullable=False)
    sent_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    sent_by_user_id = Column(String, ForeignKey("users.id"), nullable=True)
    email_status = Column(String, default="sent", nullable=False)
    email_type = Column(String, default="manual", nullable=False)  # automatic or manual
    recipient_email = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    # Relationships
    access_request = relationship("AccessRequest", foreign_keys=[access_request_id])
    sent_by_user = relationship("User", foreign_keys=[sent_by_user_id])
