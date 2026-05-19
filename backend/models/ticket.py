# models/ticket.py - Support module ticket models
from datetime import datetime
from enum import Enum as PyEnum
from sqlalchemy import Column, String, DateTime, ForeignKey, Boolean, Text, Integer, Enum, Index, JSON, LargeBinary
from sqlalchemy.orm import relationship
from database import Base


class ClosureReasonEnum(str, PyEnum):
    RESOLVED = "resolved"
    NOT_REPRODUCIBLE = "not_reproducible"
    DUPLICATE = "duplicate"
    OUT_OF_SCOPE = "out_of_scope"
    USER_CANCELLED = "user_cancelled"
    WONT_FIX = "wont_fix"
    DEFERRED = "deferred"


class PriorityEnum(str, PyEnum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class StatusCategoryEnum(str, PyEnum):
    TODO = "TODO"
    IN_PROGRESS = "IN_PROGRESS"
    RESOLVED = "RESOLVED"
    CLOSED = "CLOSED"


class StatusEnum(str, PyEnum):
    BACKLOG = "BACKLOG"
    TODO = "TO_DO"
    IN_PROGRESS = "IN_PROGRESS"
    RESOLVED = "RESOLVED"
    CLOSED = "CLOSED"


class VisibilityEnum(str, PyEnum):
    INTERNAL = "internal"
    USER = "user"


class TicketSequence(Base):
    """
    Sequence table for generating serial ticket numbers per tenant.
    Ensures unique, sequential ticket IDs in CX-XXXX format.
    """
    __tablename__ = "ticket_sequences"

    id = Column(String, primary_key=True, default="global")
    tenant_id = Column(String, ForeignKey("tenants.id"), nullable=False, unique=True)
    next_number = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=True)


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(String, primary_key=True)
    tenant_id = Column(String, ForeignKey("tenants.id"), nullable=False)
    recipient_user_id = Column(String, ForeignKey("users.id"), nullable=False)
    actor_user_id = Column(String, ForeignKey("users.id"), nullable=True)
    title = Column(String, nullable=False)
    message = Column(String, nullable=False)
    entity_type = Column(String, nullable=True)
    entity_id = Column(String, nullable=True)
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class Ticket(Base):
    """
    Support ticket model with workflow status, priority, and module reference.
    
    Supports both manual tickets (created in Support section) and automatic
    tickets (triggered from Integration Library, Lab, Testing, Agentic Monitor).
    """
    __tablename__ = "tickets"

    id = Column(String, primary_key=True)
    ticket_number = Column(String(20), unique=True, nullable=False, index=True)
    tenant_id = Column(String, ForeignKey("tenants.id"), nullable=False)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    priority = Column(Enum(PriorityEnum, name="priorityenum", values_callable=lambda x: [e.value for e in x]), default=PriorityEnum.MEDIUM, nullable=False)
    status = Column(Enum(StatusEnum, name="statusenum", values_callable=lambda x: [e.value for e in x]), default=StatusEnum.TODO, nullable=False)
    status_category = Column(Enum(StatusCategoryEnum, name="status_category_enum", values_callable=lambda x: [e.value for e in x]), nullable=False)
    module_reference = Column(JSON, nullable=True)
    created_by_user_id = Column(String, ForeignKey("users.id"), nullable=False)
    assigned_to_user_id = Column(String, ForeignKey("users.id"), nullable=True)
    
    # Aliases for API compatibility
    @property
    def created_by(self):
        return self.created_by_user_id
    
    @property
    def assigned_to(self):
        return self.assigned_to_user_id
    
    reopened_count = Column(Integer, default=0, nullable=False)
    reopened_at = Column(DateTime, nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    due_date = Column(DateTime, nullable=True)
    
    # Closed section - populated only when status is CLOSED
    closed_by_user_id = Column(String, ForeignKey("users.id"), nullable=True)
    closed_at = Column(DateTime, nullable=True)
    closure_reason = Column(String, nullable=True)
    closure_notes = Column(Text, nullable=True)
    
    created_at = Column(DateTime, default=datetime.utcnow, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=True)

    creator = relationship("User", foreign_keys=[created_by_user_id])
    assignee = relationship("User", foreign_keys=[assigned_to_user_id])
    closed_by = relationship("User", foreign_keys=[closed_by_user_id])
    tenant = relationship("Tenant")
    comments = relationship("TicketComment", back_populates="ticket", cascade="all, delete-orphan")
    attachments = relationship("TicketAttachment", back_populates="ticket", cascade="all, delete-orphan")

    @staticmethod
    def get_status_category(status: StatusEnum) -> StatusCategoryEnum:
        """
        Map ticket status to status category.
        
        Args:
            status: The ticket status
            
        Returns:
            StatusCategoryEnum: The corresponding status category
        """
        status_category_mapping = {
            StatusEnum.BACKLOG: StatusCategoryEnum.TODO,
            StatusEnum.TODO: StatusCategoryEnum.TODO,
            StatusEnum.IN_PROGRESS: StatusCategoryEnum.IN_PROGRESS,
            StatusEnum.RESOLVED: StatusCategoryEnum.RESOLVED,
            StatusEnum.CLOSED: StatusCategoryEnum.CLOSED,
        }
        return status_category_mapping.get(status, StatusCategoryEnum.TODO)

    __table_args__ = (
        Index("ix_tickets_status", "status"),
        Index("ix_tickets_priority", "priority"),
        Index("ix_tickets_assigned_to_user_id", "assigned_to_user_id"),
        Index("ix_tickets_created_by_user_id", "created_by_user_id"),
        Index("ix_tickets_created_at", "created_at"),
        Index("ix_tickets_reopened_count", "reopened_count"),
        Index("ix_tickets_tenant_id", "tenant_id"),
        Index("ix_tickets_closed_by_user_id", "closed_by_user_id"),
        Index("ix_tickets_closed_at", "closed_at"),
        Index("ix_tickets_closure_reason", "closure_reason"),
        Index("ix_tickets_status_category", "status_category"),
        Index("ix_tickets_resolved_at", "resolved_at"),
        Index("ix_tickets_due_date", "due_date"),
    )


class TicketComment(Base):
    __tablename__ = "ticket_comments"

    id = Column(String, primary_key=True)
    ticket_id = Column(String, ForeignKey("tickets.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    comment = Column(Text, nullable=False)
    is_internal = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=True)

    ticket = relationship("Ticket", back_populates="comments")
    user = relationship("User")

    __table_args__ = (
        Index("ix_ticket_comments_ticket_id", "ticket_id"),
    )


class TicketAttachment(Base):
    __tablename__ = "ticket_attachments"

    id = Column(String, primary_key=True)
    ticket_id = Column(String, ForeignKey("tickets.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    filename = Column(String, nullable=False)
    original_filename = Column(String, nullable=False)
    content_type = Column(String, nullable=False)
    file_size = Column(Integer, nullable=False)
    file_blob = Column(LargeBinary, nullable=True)
    file_path = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=True)

    ticket = relationship("Ticket", back_populates="attachments")
    user = relationship("User", foreign_keys=[user_id])

    __table_args__ = (
        Index("ix_ticket_attachments_ticket_id", "ticket_id"),
    )
