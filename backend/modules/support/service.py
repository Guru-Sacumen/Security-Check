"""Support module service layer.

This module provides service classes for ticket management, deduplication,
preview, and integration functionality.
"""
import difflib
import logging
import os
import smtplib
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Dict, List, Optional, Tuple

from fastapi import BackgroundTasks, HTTPException
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session, joinedload

from models import (
    Membership,
    RoleEnum,
    AuditEvent,
    EmailNotification,
    Ticket,
    TicketAttachment,
    TicketComment,
    User,
)
from models.audit import EmailStatusEnum
from models.ticket import (
    PriorityEnum as ModelPriorityEnum,
    StatusCategoryEnum as ModelStatusCategoryEnum,
    StatusEnum as ModelStatusEnum,
    TicketSequence,
)
from modules.notifications.service import NotificationService
from modules.support.schemas import (
    ActivityEvent,
    ActivityTimelineResponse,
    BoardColumn,
    BoardResponse,
    BoardTicket,
    ClosureReasonEnum,
    DuplicateCheckResult,
    DuplicateSuggestion,
    DuplicateTicketInfo,
    ModuleEnum,
    ModuleReference,
    PreviewData,
    PriorityEnum,
    StatusCategoryEnum,
    StatusEnum,
    STATUS_DB_TO_DISPLAY,
    STATUS_DISPLAY_TO_DB,
    MODULE_DB_TO_DISPLAY,
    MODULE_DISPLAY_TO_DB,
    TicketCloseRequest,
    TicketCreate,
    TicketCreateResponse,
    TicketPreviewRequest,
    TicketPreviewResponse,
    TicketResponse,
    TicketUpdate,
    ValidationError as SchemaValidationError,
)
from config import settings

logger = logging.getLogger(__name__)


class TicketService:
    """Service for ticket CRUD operations"""
    
    def __init__(self, db: Session):
        self.db = db
    
    def _generate_ticket_number(self, tenant_id: str) -> str:
        """
        Generate the next sequential ticket number for a tenant.
        Format: CX-XXXX (e.g., CX-0001, CX-0002, etc.)
        
        Args:
            tenant_id: The tenant ID
            
        Returns:
            str: The next ticket number in CX-XXXX format
        """
        # Get or create sequence for tenant
        sequence = self.db.query(TicketSequence).filter(
            TicketSequence.tenant_id == tenant_id
        ).with_for_update().first()
        
        if not sequence:
            # Create new sequence starting at 1
            sequence = TicketSequence(
                id=str(uuid.uuid4()),
                tenant_id=tenant_id,
                next_number=0
            )
            self.db.add(sequence)
            self.db.flush()  # Ensure the sequence is saved before incrementing
        
        # Increment and get next number
        sequence.next_number += 1
        next_number = sequence.next_number
        self.db.flush()  # Ensure the incremented sequence is saved before using it
        
        # Format as CX-XXXX (zero-padded to 4 digits, but allows more)
        ticket_number = f"CX-{next_number:04d}"
        
        # Double-check that this ticket number doesn't exist globally
        # If it does (due to legacy data), increment until we find a unique one
        while self.db.query(Ticket).filter(Ticket.ticket_number == ticket_number).first():
            sequence.next_number += 1
            next_number = sequence.next_number
            ticket_number = f"CX-{next_number:04d}"
            self.db.flush()
        
        return ticket_number
    
    def create_ticket(
        self,
        ticket_data: TicketCreate,
        tenant_id: str,
        user_id: str,
        background_tasks: BackgroundTasks
    ) -> TicketCreateResponse:
        """Create ticket with deduplication check, audit logging, email notification"""
        
        # Check for duplicates (skip if force_create is True)
        existing_ticket = None
        if not ticket_data.force_create:
            dedup_service = DeduplicationService(self.db)
            existing_ticket = dedup_service.check_duplicate(
                ticket_data=ticket_data,
                tenant_id=tenant_id,
                user_id=user_id
            )
        
        if existing_ticket:
            return TicketCreateResponse(
                is_duplicate=True,
                existing_ticket_id=existing_ticket.id,
                existing_ticket=DuplicateTicketInfo(
                    id=existing_ticket.id,
                    ticket_number=existing_ticket.ticket_number,
                    title=existing_ticket.title,
                    status=existing_ticket.status,
                    created_at=existing_ticket.created_at,
                    url=f"/support/tickets/{existing_ticket.id}"
                ),
                message="A ticket already exists for this resource."
            )
        
        # Generate sequential ticket number
        ticket_number = self._generate_ticket_number(tenant_id)
        
        # Normalize due_date to UTC-naive if provided
        due_date_value = None
        if ticket_data.due_date is not None:
            dd = ticket_data.due_date
            if getattr(dd, "tzinfo", None) is not None:
                dd = dd.astimezone(timezone.utc).replace(tzinfo=None)
            due_date_value = dd

        # Create new ticket
        initial_status = ModelStatusEnum.TODO
        
        # Use standard status category (don't change database enum)
        status_category = Ticket.get_status_category(initial_status).value
        
        # Convert module_reference to consistent DB format
        module_ref_data = None
        if ticket_data.module_reference:
            module_ref_data = ticket_data.module_reference.to_db_format()
        
        ticket = Ticket(
            id=str(uuid.uuid4()),
            ticket_number=ticket_number,
            tenant_id=tenant_id,
            title=ticket_data.title,
            description=ticket_data.description,
            priority=ticket_data.priority,
            status=initial_status,
            status_category=status_category,
            module_reference=module_ref_data,
            created_by_user_id=user_id,
            assigned_to_user_id=None,
            reopened_count=0,
            reopened_at=None,
            resolved_at=None,
            due_date=due_date_value
        )
        
        self.db.add(ticket)
        self.db.commit()
        self.db.refresh(ticket)
        
        # Audit log
        audit_service = AuditService(self.db)
        audit_service.log_event(
            entity_type="ticket",
            entity_id=ticket.id,
            action="created",
            actor_id=user_id,
            tenant_id=tenant_id,
            metadata={"title": ticket.title, "priority": ticket.priority.value}
        )
        
        # Send email notification
        notification_service = NotificationService(self.db)
        background_tasks.add_task(
            notification_service.send_ticket_created_email,
            ticket_id=ticket.id,
            tenant_id=tenant_id
        )
        
        return TicketCreateResponse(
            is_duplicate=False,
            ticket_id=ticket.id,
            ticket=TicketResponse.model_validate(ticket),
            message="Ticket created successfully."
        )
    
    def get_tickets(
        self,
        tenant_id: Optional[str] = None,
        status: Optional[StatusEnum] = None,
        priority: Optional[PriorityEnum] = None,
        module: Optional[ModuleEnum] = None,
        assigned_to: Optional[str] = None,
        created_by: Optional[str] = None,
        date_from: Optional[datetime] = None,
        date_to: Optional[datetime] = None,
        page: int = 1,
        page_size: int = 50
    ) -> Tuple[List[Ticket], int]:
        """
        List tickets with filters, pagination, and tenant scoping.
        
        Args:
            tenant_id: The tenant ID for scoping (None for super admin to see all)
            status: Optional status filter
            priority: Optional priority filter
            module: Optional module filter
            assigned_to: Optional assignee filter
            created_by: Optional creator filter
            date_from: Optional start date filter
            date_to: Optional end date filter
            page: Page number (1-indexed)
            page_size: Number of items per page
            
        Returns:
            Tuple[List[Ticket], int]: List of tickets and total count
        """
        
        query = self.db.query(Ticket)
        
        # Apply role-based filtering (mutually exclusive)
        # If created_by is provided, it means user should only see own tickets
        if created_by is not None:
            logger.info(f"[get_tickets] Filtering by created_by: {created_by}")
            query = query.filter(Ticket.created_by_user_id == created_by)
        elif tenant_id is not None:
            # Admin sees all tickets in their tenant
            logger.info(f"[get_tickets] Filtering by tenant_id: {tenant_id}")
            query = query.filter(Ticket.tenant_id == tenant_id)
        else:
            # If both are None, super admin sees all tickets (no additional filter)
            logger.info("[get_tickets] No filtering applied - super admin access")
        
        if status:
            # status may be a display value (e.g., "To Do"). Map to DB value (e.g., "TO_DO").
            status_display = getattr(status, "value", status)
            db_status = STATUS_DISPLAY_TO_DB.get(status_display, status_display)
            query = query.filter(Ticket.status == db_status)
        if priority:
            # priority may arrive as string (e.g., "HIGH"); coerce to model enum
            priority_value = getattr(priority, "value", priority)
            try:
                model_priority = ModelPriorityEnum(priority_value)
            except Exception:
                model_priority = priority_value
            query = query.filter(Ticket.priority == model_priority)
        if assigned_to:
            query = query.filter(Ticket.assigned_to_user_id == assigned_to)
        if date_from:
            query = query.filter(Ticket.created_at >= date_from)
        if date_to:
            query = query.filter(Ticket.created_at <= date_to)
        if module:
            # Handle both old DB values and new display values for backward compatibility
            module_value = getattr(module, "value", module)
            db_module = MODULE_DISPLAY_TO_DB.get(module_value, module_value)
            # Query matches both old and new format in DB
            query = query.filter(
                Ticket.module_reference['module'].as_string().in_([db_module, module_value])
            )
        
        total = query.count()
        tickets = query.order_by(Ticket.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
        
        return tickets, total
    
    def get_ticket(self, ticket_id: str, tenant_id: str, user_id: str) -> Ticket:
        """
        Get single ticket with ownership/tenant validation.
        
        Args:
            ticket_id: The ticket ID to retrieve
            tenant_id: The tenant ID for validation
            user_id: The requesting user ID
            
        Returns:
            Ticket: The ticket if found and accessible
            
        Raises:
            HTTPException: 404 if not found, 403 if access denied
        """
        
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        
        if not ticket:
            raise HTTPException(status_code=404, detail="Ticket not found")
        
        if ticket.tenant_id != tenant_id:
            raise HTTPException(status_code=403, detail="Access denied")
        
        return ticket
    
    def update_ticket(
        self,
        ticket_id: str,
        ticket_data: TicketUpdate,
        tenant_id: str,
        user_id: str,
        is_superadmin: bool,
        is_admin: bool = False,
        background_tasks: BackgroundTasks = None
    ) -> Ticket:
        """
        Update ticket with RBAC-enforced field updates.
        
        RBAC Rules:
        - Super Admin: Can only modify ticket status (not title/description/priority)
        - Admin: Can edit tickets in their tenant (title, description, priority)
        - User: Can only edit their own tickets (title, description, priority)
        
        Args:
            ticket_id: The ticket ID
            ticket_data: Fields to update
            tenant_id: The tenant ID
            user_id: The user making the update
            is_superadmin: Whether user is super admin
            is_admin: Whether user is tenant admin
            background_tasks: For async email notifications
            
        Returns:
            Ticket: The updated ticket
            
        Raises:
            HTTPException: If user doesn't have permission to edit
        """
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        
        if not ticket:
            raise HTTPException(status_code=404, detail="Ticket not found")
        
        # RBAC check for editing
        # Super Admin: Can only modify ticket status (not title/description/priority)
        # Admin: Can edit tickets in their tenant (title, description, priority)
        # User: Can only edit their own tickets (title, description, priority)
        can_edit = False
        can_edit_priority = False
        
        if is_superadmin:
            # Super Admin cannot edit title/description/priority
            can_edit = False
            can_edit_priority = False
        elif is_admin and ticket.tenant_id == tenant_id:
            can_edit = True
            can_edit_priority = True  # Admin can change priority
        elif str(ticket.created_by_user_id) == str(user_id):
            # Compare as strings to handle potential type mismatches
            can_edit = True
            can_edit_priority = True  # User can change priority
        
        if not can_edit:
            raise HTTPException(
                status_code=403, 
                detail="Only Admin and ticket creator can edit ticket details"
            )
        
        updated_fields = []
        old_values = {}
        
        if ticket_data.title is not None:
            old_values["title"] = ticket.title
            ticket.title = ticket_data.title
            updated_fields.append("title")
        
        if ticket_data.description is not None:
            old_values["description"] = ticket.description[:100] if ticket.description else None
            ticket.description = ticket_data.description
            updated_fields.append("description")
        
        if ticket_data.priority is not None:
            if not can_edit_priority:
                raise HTTPException(
                    status_code=403, 
                    detail="You don't have permission to change priority"
                )
            old_values["priority"] = ticket.priority.value if ticket.priority else None
            ticket.priority = ticket_data.priority
            updated_fields.append("priority")
        
        # Allow Admin or ticket creator to update due_date
        if ticket_data.due_date is not None:
            if not can_edit:
                raise HTTPException(
                    status_code=403,
                    detail="You don't have permission to change due date"
                )
            old_values["due_date"] = ticket.due_date.isoformat() if ticket.due_date else None
            new_due = ticket_data.due_date
            if getattr(new_due, "tzinfo", None) is not None:
                new_due = new_due.astimezone(timezone.utc).replace(tzinfo=None)
            ticket.due_date = new_due
            updated_fields.append("due_date")
        
        ticket.updated_at = datetime.utcnow()
        
        self.db.commit()
        self.db.refresh(ticket)
        
        if updated_fields:
            # Audit log
            audit_service = AuditService(self.db)
            audit_service.log_event(
                entity_type="ticket",
                entity_id=ticket.id,
                action="updated",
                actor_id=user_id,
                tenant_id=tenant_id,
                metadata={"updated_fields": updated_fields, "old_values": old_values}
            )
            
            # Send email notification to super admins
            if background_tasks:
                notification_service = NotificationService(self.db)
                background_tasks.add_task(
                    notification_service.send_ticket_updated_email,
                    ticket_id=ticket.id,
                    updated_by_id=user_id,
                    updated_fields=updated_fields,
                    tenant_id=tenant_id
                )
        
        return ticket
    
    def assign_ticket(
        self,
        ticket_id: str,
        assignee_id: str,
        tenant_id: str,
        user_id: str,
        background_tasks: BackgroundTasks
    ) -> Ticket:
        """
        Assign ticket to a user (Super Admin only).
        
        Args:
            ticket_id: The ticket ID to assign
            assignee_id: The user ID to assign the ticket to
            tenant_id: The tenant ID
            user_id: The user making the assignment
            background_tasks: For async email notifications
            
        Returns:
            Ticket: The updated ticket
        """
        
        ticket = self.get_ticket(ticket_id, tenant_id, user_id)
        
        old_assignee = ticket.assigned_to_user_id
        ticket.assigned_to_user_id = assignee_id
        ticket.updated_at = datetime.utcnow()
        
        self.db.commit()
        self.db.refresh(ticket)
        
        # Audit log
        audit_service = AuditService(self.db)
        audit_service.log_event(
            entity_type="ticket",
            entity_id=ticket.id,
            action="assigned",
            actor_id=user_id,
            tenant_id=tenant_id,
            metadata={"from": old_assignee, "to": assignee_id}
        )
        
        return ticket
    
    def change_status(
        self,
        ticket_id: str,
        new_status: str,
        tenant_id: str,
        user_id: str,
        background_tasks: BackgroundTasks
    ) -> Ticket:
        """
        Change ticket status (Super Admin only).
        
        Args:
            ticket_id: The ticket ID
            new_status: The new status to set (can be display value or DB value)
            tenant_id: The tenant ID
            user_id: The user making the change
            background_tasks: For async email notifications
            
        Returns:
            Ticket: The updated ticket
        """
        
        ticket = self.get_ticket(ticket_id, tenant_id, user_id)
        
        # Convert display value to DB value if needed
        db_status_value = STATUS_DISPLAY_TO_DB.get(new_status, new_status)
        
        # Convert to model enum
        new_status_enum = ModelStatusEnum(db_status_value)
        
        old_status = ticket.status
        ticket.status = new_status_enum
        ticket.updated_at = datetime.utcnow()
        
        # Update status_category based on new status
        ticket.status_category = Ticket.get_status_category(new_status_enum)
        
        # If resolving the ticket, set resolved_at timestamp
        if new_status_enum == ModelStatusEnum.RESOLVED and old_status != ModelStatusEnum.RESOLVED:
            ticket.resolved_at = datetime.utcnow()
        
        # If closing the ticket, populate closed section
        if new_status_enum == ModelStatusEnum.CLOSED:
            ticket.closed_by_user_id = user_id
            ticket.closed_at = datetime.utcnow()
            # Set resolved_at if not already set
            if not ticket.resolved_at:
                ticket.resolved_at = datetime.utcnow()
            # Note: closure_reason and closure_notes should be set via close_ticket method
        
        self.db.commit()
        self.db.refresh(ticket)
        
        # Audit log
        audit_service = AuditService(self.db)
        audit_service.log_event(
            entity_type="ticket",
            entity_id=ticket.id,
            action="status_changed",
            actor_id=user_id,
            tenant_id=tenant_id,
            metadata={"from": old_status.value, "to": new_status_enum.value}
        )
        
        # Send email
        notification_service = NotificationService(self.db)
        background_tasks.add_task(
            notification_service.send_status_changed_email,
            ticket_id=ticket.id,
            old_status=old_status.value,
            new_status=new_status_enum.value,
            tenant_id=tenant_id
        )
        
        return ticket
    
    def close_ticket(
        self,
        ticket_id: str,
        close_request: TicketCloseRequest,
        tenant_id: str,
        user_id: str,
        background_tasks: BackgroundTasks
    ) -> Ticket:
        """
        Close a ticket with closure details (Super Admin only).
        
        Args:
            ticket_id: The ticket ID to close
            close_request: Closure details including reason and notes
            tenant_id: The tenant ID
            user_id: The user closing the ticket
            background_tasks: For async email notifications
            
        Returns:
            Ticket: The closed ticket
            
        Raises:
            HTTPException: 400 if ticket is already closed
        """
        
        ticket = self.get_ticket(ticket_id, tenant_id, user_id)
        
        if ticket.status == ModelStatusEnum.CLOSED:
            raise HTTPException(status_code=400, detail="Ticket is already closed")
        
        old_status = ticket.status
        ticket.status = ModelStatusEnum.CLOSED
        ticket.status_category = ModelStatusCategoryEnum.CLOSED
        ticket.closed_by_user_id = user_id
        ticket.closed_at = datetime.utcnow()
        ticket.closure_reason = close_request.closure_reason
        ticket.closure_notes = close_request.closure_notes
        ticket.updated_at = datetime.utcnow()
        
        # Set resolved_at if not already set
        if not ticket.resolved_at:
            ticket.resolved_at = datetime.utcnow()
        
        self.db.commit()
        self.db.refresh(ticket)
        
        # Audit log
        audit_service = AuditService(self.db)
        audit_service.log_event(
            entity_type="ticket",
            entity_id=ticket.id,
            action="closed",
            actor_id=user_id,
            tenant_id=tenant_id,
            metadata={
                "from": old_status.value,
                "to": ModelStatusEnum.CLOSED.value,
                "closure_reason": close_request.closure_reason.value,
                "closure_notes": close_request.closure_notes
            }
        )
        
        # Send email
        notification_service = NotificationService(self.db)
        background_tasks.add_task(
            notification_service.send_ticket_closed_email,
            ticket_id=ticket.id,
            old_status=old_status.value,
            closure_reason=close_request.closure_reason.value,
            closure_notes=close_request.closure_notes,
            tenant_id=tenant_id
        )
        
        return ticket
    
    def reopen_ticket(
        self,
        ticket_id: str,
        tenant_id: str,
        user_id: str,
        background_tasks: BackgroundTasks
    ) -> Ticket:
        """
        Reopen a closed ticket (Super Admin only).
        
        Args:
            ticket_id: The ticket ID to reopen
            tenant_id: The tenant ID
            user_id: The user reopening the ticket
            background_tasks: For async email notifications
            
        Returns:
            Ticket: The reopened ticket
            
        Raises:
            HTTPException: 400 if ticket is not closed
        """
        
        ticket = self.get_ticket(ticket_id, tenant_id, user_id)
        
        if ticket.status != ModelStatusEnum.CLOSED:
            raise HTTPException(status_code=400, detail="Only closed tickets can be reopened")
        
        ticket.status = ModelStatusEnum.TODO
        ticket.reopened_count += 1
        ticket.reopened_at = datetime.utcnow()
        ticket.updated_at = datetime.utcnow()
        
        # Clear closure information when reopening
        ticket.closed_by_user_id = None
        ticket.closed_at = None
        ticket.closure_reason = None
        ticket.closure_notes = None
        
        self.db.commit()
        self.db.refresh(ticket)
        
        # Audit log
        audit_service = AuditService(self.db)
        audit_service.log_event(
            entity_type="ticket",
            entity_id=ticket.id,
            action="reopened",
            actor_id=user_id,
            tenant_id=tenant_id,
            metadata={"reopened_count": ticket.reopened_count}
        )
        
        # Send email
        notification_service = NotificationService(self.db)
        background_tasks.add_task(
            notification_service.send_reopened_email,
            ticket_id=ticket.id,
            tenant_id=tenant_id
        )
        
        return ticket
    
    def delete_ticket(
        self,
        ticket_id: str,
        tenant_id: str,
        user_id: str
    ) -> None:
        """
        Delete ticket (Super Admin only) - hard delete with audit.
        
        Args:
            ticket_id: The ticket ID to delete
            tenant_id: The tenant ID
            user_id: The user performing the deletion
        """
        
        ticket = self.get_ticket(ticket_id, tenant_id, user_id)
        
        # Audit log before deletion
        audit_service = AuditService(self.db)
        audit_service.log_event(
            entity_type="ticket",
            entity_id=ticket.id,
            action="deleted",
            actor_id=user_id,
            tenant_id=tenant_id,
            metadata={"title": ticket.title}
        )
        
        self.db.delete(ticket)
        self.db.commit()


class DeduplicationService:
    """
    Enhanced service for duplicate ticket detection with status-aware filtering.
    
    Features:
    - Status-aware filtering (only visible statuses: TODO, IN_PROGRESS, RESOLVED)
    - Configurable time window (default: 30 days)
    - Multi-factor similarity scoring (title, description, module, time)
    - Status-based duplicate handling (block vs suggest)
    - Returns top suggestions for user review
    """
    
    # Configuration constants
    DEFAULT_TIME_WINDOW_DAYS = 30
    BLOCKING_THRESHOLD = 0.85  # Score >= this blocks creation for TODO/IN_PROGRESS
    SUGGESTION_THRESHOLD = 0.75  # Score >= this shows as suggestion
    MAX_SUGGESTIONS = 5
    
    # Visible statuses that users can see (exclude BACKLOG and CLOSED)
    VISIBLE_STATUSES = [ModelStatusEnum.TODO, ModelStatusEnum.IN_PROGRESS, ModelStatusEnum.RESOLVED]
    
    # Statuses that can block duplicate creation
    BLOCKING_STATUSES = [ModelStatusEnum.TODO, ModelStatusEnum.IN_PROGRESS]
    
    def __init__(self, db: Session, time_window_days: int = None):
        """
        Initialize DeduplicationService.
        
        Args:
            db: Database session
            time_window_days: Custom time window for duplicate detection (default: 30)
        """
        self.db = db
        self.time_window_days = time_window_days or self.DEFAULT_TIME_WINDOW_DAYS
    
    def check_duplicate(
        self,
        ticket_data: TicketCreate,
        tenant_id: str,
        user_id: str
    ) -> Optional[Ticket]:
        """
        Check for duplicate tickets based on ticket type.
        Maintains backward compatibility with existing API.
        
        Args:
            ticket_data: The ticket creation data
            tenant_id: The tenant ID
            user_id: The user ID creating the ticket
            
        Returns:
            Optional[Ticket]: Existing duplicate ticket if found and should block, None otherwise
        """
        result = self.check_duplicate_enhanced(ticket_data, tenant_id, user_id)
        
        if result.has_blocking_duplicate and result.blocking_duplicate:
            # Return the blocking duplicate ticket for backward compatibility
            return self.db.query(Ticket).filter(Ticket.id == result.blocking_duplicate.id).first()
        
        return None
    
    def check_duplicate_enhanced(
        self,
        ticket_data: TicketCreate,
        tenant_id: str,
        user_id: str
    ) -> 'DuplicateCheckResult':
        """
        Enhanced duplicate check with suggestions and status-aware handling.
        
        Args:
            ticket_data: The ticket creation data
            tenant_id: The tenant ID
            user_id: The user ID creating the ticket
            
        Returns:
            DuplicateCheckResult: Comprehensive result with blocking info and suggestions
        """
        from modules.support.schemas import (
            DuplicateCheckResult, DuplicateSuggestion, DuplicateTicketInfo
        )
        
        # Automatic tickets: exact match on module_reference
        if ticket_data.module_reference:
            return self._check_automatic_duplicate_enhanced(ticket_data, tenant_id)
        
        # Manual tickets: multi-factor similarity scoring
        return self._check_manual_duplicate_enhanced(ticket_data, tenant_id, user_id)
    
    def get_duplicate_suggestions(
        self,
        title: str,
        description: str,
        tenant_id: str,
        user_id: str,
        module_reference: Optional[ModuleReference] = None,
        max_suggestions: int = None
    ) -> List['DuplicateSuggestion']:
        """
        Get duplicate suggestions for frontend display during ticket creation.
        
        Args:
            title: Ticket title
            description: Ticket description
            tenant_id: The tenant ID
            user_id: The user ID
            module_reference: Optional module reference
            max_suggestions: Maximum number of suggestions to return
            
        Returns:
            List[DuplicateSuggestion]: Top similar tickets
        """
        from modules.support.schemas import DuplicateSuggestion
        
        max_suggestions = max_suggestions or self.MAX_SUGGESTIONS
        
        # Get candidate tickets within time window
        candidates = self._get_candidate_tickets(tenant_id)
        
        if not candidates:
            return []
        
        # Score all candidates
        scored_tickets = []
        for ticket in candidates:
            score, reason = self._calculate_similarity_score(
                new_title=title,
                new_description=description,
                existing_ticket=ticket,
                module_reference=module_reference
            )
            
            if score >= self.SUGGESTION_THRESHOLD:
                scored_tickets.append((ticket, score, reason))
        
        # Sort by score descending and take top N
        scored_tickets.sort(key=lambda x: x[1], reverse=True)
        top_tickets = scored_tickets[:max_suggestions]
        
        # Convert to DuplicateSuggestion objects
        suggestions = []
        for ticket, score, reason in top_tickets:
            suggestions.append(DuplicateSuggestion(
                id=ticket.id,
                ticket_number=ticket.ticket_number,
                title=ticket.title,
                status=ticket.status,
                priority=ticket.priority,
                created_at=ticket.created_at,
                url=f"/support/tickets/{ticket.id}",
                similarity_score=round(score, 2),
                match_reason=reason
            ))
        
        return suggestions
    
    def _get_candidate_tickets(self, tenant_id: str) -> List[Ticket]:
        """
        Get candidate tickets for duplicate detection.
        Only returns tickets with visible statuses within the time window.
        
        Args:
            tenant_id: The tenant ID
            
        Returns:
            List[Ticket]: Candidate tickets for comparison
        """
        time_cutoff = datetime.utcnow() - timedelta(days=self.time_window_days)
        
        return self.db.query(Ticket).filter(
            and_(
                Ticket.tenant_id == tenant_id,
                Ticket.created_at >= time_cutoff,
                Ticket.status.in_(self.VISIBLE_STATUSES)
            )
        ).all()
    
    def _check_automatic_duplicate_enhanced(
        self,
        ticket_data: TicketCreate,
        tenant_id: str
    ) -> 'DuplicateCheckResult':
        """
        Enhanced duplicate check for automatic tickets with module_reference.
        
        Criteria:
        - Same tenant_id
        - Same module, resource_type, resource_id
        - Status in visible statuses (TODO, IN_PROGRESS, RESOLVED)
        - Created within time window (30 days)
        - Excludes BACKLOG and CLOSED
        
        Args:
            ticket_data: The ticket creation data with module_reference
            tenant_id: The tenant ID
            
        Returns:
            DuplicateCheckResult: Result with blocking info
        """
        from modules.support.schemas import (
            DuplicateCheckResult, DuplicateTicketInfo, DuplicateSuggestion
        )
        
        module_ref = ticket_data.module_reference
        time_cutoff = datetime.utcnow() - timedelta(days=self.time_window_days)
        
        # Find exact match on module_reference within time window
        # module_ref.module is already a string due to use_enum_values=True
        module_value = module_ref.module if isinstance(module_ref.module, str) else module_ref.module.value
        db_module_value = MODULE_DISPLAY_TO_DB.get(module_value, module_value.lower().replace(' ', '_'))
        
        existing = self.db.query(Ticket).filter(
            and_(
                Ticket.tenant_id == tenant_id,
                Ticket.module_reference['module'].as_string().in_(
                    [db_module_value, module_value]
                ),
                Ticket.module_reference['resource_type'].as_string() == module_ref.resource_type,
                Ticket.module_reference['resource_id'].as_string() == module_ref.resource_id,
                Ticket.created_at >= time_cutoff,
                Ticket.status.in_(self.VISIBLE_STATUSES)
            )
        ).first()
        
        if existing:
            # Check if this should block creation based on status
            should_block = existing.status in self.BLOCKING_STATUSES
            
            duplicate_info = DuplicateTicketInfo(
                id=existing.id,
                ticket_number=existing.ticket_number,
                title=existing.title,
                status=existing.status,
                created_at=existing.created_at,
                url=f"/support/tickets/{existing.id}"
            )
            
            suggestion = DuplicateSuggestion(
                id=existing.id,
                ticket_number=existing.ticket_number,
                title=existing.title,
                status=existing.status,
                priority=existing.priority,
                created_at=existing.created_at,
                url=f"/support/tickets/{existing.id}",
                similarity_score=1.0,
                match_reason="Exact match on module and resource"
            )
            
            if should_block:
                return DuplicateCheckResult(
                    has_blocking_duplicate=True,
                    blocking_duplicate=duplicate_info,
                    suggestions=[suggestion],
                    allow_creation=False,
                    message=f"A ticket already exists for this resource: {existing.ticket_number}"
                )
            else:
                # RESOLVED status - show suggestion but allow creation
                return DuplicateCheckResult(
                    has_blocking_duplicate=False,
                    blocking_duplicate=None,
                    suggestions=[suggestion],
                    allow_creation=True,
                    message=f"A similar resolved ticket exists: {existing.ticket_number}. You may create a new ticket if needed."
                )
        
        return DuplicateCheckResult(
            has_blocking_duplicate=False,
            blocking_duplicate=None,
            suggestions=[],
            allow_creation=True,
            message=""
        )
    
    def _check_manual_duplicate_enhanced(
        self,
        ticket_data: TicketCreate,
        tenant_id: str,
        user_id: str
    ) -> 'DuplicateCheckResult':
        """
        Enhanced duplicate check for manual tickets using multi-factor similarity.
        
        Scoring model:
        - 40% title similarity
        - 40% description similarity
        - 15% module match
        - 5% time proximity
        
        Thresholds:
        - Score >= 0.85 and status TODO/IN_PROGRESS: Block creation
        - Score >= 0.75: Show as suggestion
        - Score < 0.75: Allow creation
        
        Args:
            ticket_data: The ticket creation data
            tenant_id: The tenant ID
            user_id: The user ID creating the ticket
            
        Returns:
            DuplicateCheckResult: Result with blocking info and suggestions
        """
        from modules.support.schemas import (
            DuplicateCheckResult, DuplicateTicketInfo, DuplicateSuggestion
        )
        
        # Get candidate tickets within time window
        candidates = self._get_candidate_tickets(tenant_id)
        
        if not candidates:
            return DuplicateCheckResult(
                has_blocking_duplicate=False,
                blocking_duplicate=None,
                suggestions=[],
                allow_creation=True,
                message=""
            )
        
        # Score all candidates
        scored_tickets = []
        for ticket in candidates:
            score, reason = self._calculate_similarity_score(
                new_title=ticket_data.title,
                new_description=ticket_data.description,
                existing_ticket=ticket,
                module_reference=ticket_data.module_reference
            )
            
            if score >= self.SUGGESTION_THRESHOLD:
                scored_tickets.append((ticket, score, reason))
        
        # Sort by score descending
        scored_tickets.sort(key=lambda x: x[1], reverse=True)
        
        # Check for blocking duplicate (high score + blocking status)
        blocking_duplicate = None
        for ticket, score, reason in scored_tickets:
            if score >= self.BLOCKING_THRESHOLD and ticket.status in self.BLOCKING_STATUSES:
                blocking_duplicate = ticket
                break
        
        # Build suggestions list (top N)
        suggestions = []
        for ticket, score, reason in scored_tickets[:self.MAX_SUGGESTIONS]:
            suggestions.append(DuplicateSuggestion(
                id=ticket.id,
                ticket_number=ticket.ticket_number,
                title=ticket.title,
                status=ticket.status,
                priority=ticket.priority,
                created_at=ticket.created_at,
                url=f"/support/tickets/{ticket.id}",
                similarity_score=round(score, 2),
                match_reason=reason
            ))
        
        if blocking_duplicate:
            duplicate_info = DuplicateTicketInfo(
                id=blocking_duplicate.id,
                ticket_number=blocking_duplicate.ticket_number,
                title=blocking_duplicate.title,
                status=blocking_duplicate.status,
                created_at=blocking_duplicate.created_at,
                url=f"/support/tickets/{blocking_duplicate.id}"
            )
            
            return DuplicateCheckResult(
                has_blocking_duplicate=True,
                blocking_duplicate=duplicate_info,
                suggestions=suggestions,
                allow_creation=False,
                message=f"A similar ticket already exists: {blocking_duplicate.ticket_number}"
            )
        
        if suggestions:
            return DuplicateCheckResult(
                has_blocking_duplicate=False,
                blocking_duplicate=None,
                suggestions=suggestions,
                allow_creation=True,
                message="Similar tickets found. You may still create a new ticket if needed."
            )
        
        return DuplicateCheckResult(
            has_blocking_duplicate=False,
            blocking_duplicate=None,
            suggestions=[],
            allow_creation=True,
            message=""
        )
    
    def _calculate_similarity_score(
        self,
        new_title: str,
        new_description: str,
        existing_ticket: Ticket,
        module_reference: Optional[ModuleReference] = None
    ) -> Tuple[float, str]:
        """Calculate balanced similarity score between tickets.
        
        Balanced Similarity Evaluation:
        - Exact Match: title ≥95% AND description ≥60% (Very High Confidence)
        - High Similarity: title ≥85% AND description ≥65% (High Confidence)
        - Balanced Similarity: title ≥75% AND description ≥75% (Moderate Confidence)
        - Reject: If above conditions not met (Not Duplicate)
        
        Scoring weights:
        - 40% title similarity
        - 40% description similarity
        - 15% module match
        - 5% time proximity
        
        Args:
            new_title: New ticket title
            new_description: New ticket description
            existing_ticket: Existing ticket to compare
            module_reference: Optional module reference for new ticket
            
        Returns:
            Tuple[float, str]: (similarity_score, match_reason)
        """
        reasons = []
        
        new_title_normalized = new_title.lower().strip()
        existing_title_normalized = existing_ticket.title.lower().strip()
        new_desc_normalized = new_description.lower().strip()
        existing_desc_normalized = (
            existing_ticket.description or ""
        ).lower().strip()
        
        DESC_TRUNCATE_LENGTH = 500
        new_desc_truncated = new_desc_normalized[:DESC_TRUNCATE_LENGTH]
        existing_desc_truncated = existing_desc_normalized[:DESC_TRUNCATE_LENGTH]
        
        title_sim = difflib.SequenceMatcher(
            None,
            new_title_normalized,
            existing_title_normalized
        ).ratio()
        
        desc_sim = difflib.SequenceMatcher(
            None,
            new_desc_truncated,
            existing_desc_truncated
        ).ratio()
        
        original_title_sim = title_sim
        original_desc_sim = desc_sim
        
        EXACT_MATCH_TITLE_THRESHOLD = 0.95
        EXACT_MATCH_DESC_THRESHOLD = 0.60
        HIGH_SIM_TITLE_THRESHOLD = 0.85
        HIGH_SIM_DESC_THRESHOLD = 0.65
        BALANCED_SIM_THRESHOLD = 0.75

        is_exact_match = (
            original_title_sim >= EXACT_MATCH_TITLE_THRESHOLD
            and original_desc_sim >= EXACT_MATCH_DESC_THRESHOLD
        )
        is_high_similarity = (
            original_title_sim >= HIGH_SIM_TITLE_THRESHOLD
            and original_desc_sim >= HIGH_SIM_DESC_THRESHOLD
        )
        is_balanced_similarity = (
            original_title_sim >= BALANCED_SIM_THRESHOLD
            and original_desc_sim >= BALANCED_SIM_THRESHOLD
        )

        if is_exact_match:
            reasons.append("Exact match")
        elif is_high_similarity:
            reasons.append("High similarity")
        elif is_balanced_similarity:
            reasons.append("Balanced similarity")
        else:
            logger.debug(
                f"Rejecting duplicate - insufficient similarity: "
                f"title={original_title_sim:.2f}, desc={original_desc_sim:.2f}"
            )
            return 0.0, "Low content similarity"
        
        if original_title_sim >= 0.8:
            reasons.append("Similar title")
        if original_desc_sim >= 0.7:
            reasons.append("Similar description")
        
        
        EXACT_MODULE_MATCH = 1.0
        PARTIAL_MODULE_MATCH = 0.3
        NO_MODULE_MATCH = 0.0

        module_sim = NO_MODULE_MATCH
        if module_reference and existing_ticket.module_reference:
            existing_module = existing_ticket.module_reference.get('module', '')
            # module_reference.module is already a string due to use_enum_values=True
            current_module = module_reference.module if isinstance(module_reference.module, str) else module_reference.module.value
            if current_module == existing_module:
                module_sim = EXACT_MODULE_MATCH
                reasons.append("Same module")
            elif existing_module:
                module_sim = PARTIAL_MODULE_MATCH
        elif not module_reference and not existing_ticket.module_reference:
            module_sim = NO_MODULE_MATCH
        
        RECENT_DAYS_THRESHOLD = 7
        days_old = (datetime.utcnow() - existing_ticket.created_at).days
        time_proximity = max(0, 1 - (days_old / self.time_window_days))
        
        if days_old <= RECENT_DAYS_THRESHOLD:
            reasons.append("Created recently")
        
        TITLE_WEIGHT = 0.40
        DESC_WEIGHT = 0.40
        MODULE_WEIGHT = 0.15
        TIME_WEIGHT = 0.05
        
        total_score = (
            title_sim * TITLE_WEIGHT +
            desc_sim * DESC_WEIGHT +
            module_sim * MODULE_WEIGHT +
            time_proximity * TIME_WEIGHT
        )
        
        if not reasons:
            if total_score >= self.SUGGESTION_THRESHOLD:
                reasons.append("Content similarity")
        
        reason_str = ", ".join(reasons) if reasons else "Low similarity"
        
        return total_score, reason_str


class TicketPreviewService:
    """Service for ticket preview and validation"""
    
    def __init__(self, db: Session):
        self.db = db
    
    def preview_ticket(self, preview_data: TicketPreviewRequest) -> TicketPreviewResponse:
        """Validate payload and generate formatted preview"""
        
        validation_errors = []
        
        # Validate title
        if len(preview_data.title) < 1:
            validation_errors.append(SchemaValidationError(
                field="title",
                message="Title cannot be empty"
            ))
        
        # Validate description
        if len(preview_data.description) < 1:
            validation_errors.append(SchemaValidationError(
                field="description",
                message="Description cannot be empty"
            ))
        
        if validation_errors:
            return TicketPreviewResponse(
                preview=None,
                validation_errors=validation_errors,
                is_valid=False
            )
        
        # Generate preview
        # module_reference.module is already a string due to use_enum_values=True
        module_value = None
        if preview_data.module_reference:
            module_value = preview_data.module_reference.module if isinstance(preview_data.module_reference.module, str) else preview_data.module_reference.module.value
        
        preview = PreviewData(
            title=preview_data.title,
            module=module_value,
            priority=preview_data.priority,
            description=preview_data.description,
            metadata=preview_data.metadata,
            attachments=[]
        )
        
        return TicketPreviewResponse(
            preview=preview,
            validation_errors=[],
            is_valid=True
        )


class IntegrationService:
    """Service for module reference validation"""
    
    def __init__(self, db: Session):
        self.db = db
    
    def validate_module_reference(
        self,
        module: ModuleEnum,
        resource_type: str,
        resource_id: str,
        tenant_id: str
    ) -> bool:
        """Check resource exists in source module, prevent cross-tenant leaks"""
        
        # In real implementation, would query the respective module tables
        # For now, return True as placeholder
        return True
    
    def get_module_resource_url(
        self,
        module: ModuleEnum,
        resource_type: str,
        resource_id: str
    ) -> str:
        """Generate frontend URL for module resource"""
        
        url_map = {
            ModuleEnum.PRE_BUILT_CONNECTORS: f"/integration/{resource_type}/{resource_id}",
            ModuleEnum.LAB: f"/lab/{resource_type}/{resource_id}",
            ModuleEnum.AUTOMATED_TESTING: f"/testing/{resource_type}/{resource_id}",
            ModuleEnum.AGENTIC_MONITOR: f"/monitor/{resource_type}/{resource_id}"
        }
        
        return url_map.get(module, f"/{module.value}/{resource_id}")


class NotificationService:
    """
    Service for email and in-app notifications
    
    Sends emails via SMTP and creates in-app notifications.
    """
    
    def __init__(self, db: Session):
        self.db = db
        self.smtp_host = os.getenv("SMTP_HOST")
        self.smtp_port = int(os.getenv("SMTP_PORT", "587"))
        self.smtp_user = os.getenv("SMTP_USER")
        self.smtp_pass = os.getenv("SMTP_PASS")
        self.from_addr = os.getenv("FROM_ADDR", "no-reply@connectx.local")
        
        # Use dynamic frontend URL detection
        self.frontend_url = settings.frontend_url
        
        self.test_mode = os.getenv("TEST_MODE", "false").lower() == "true"
        self.disable_email = os.getenv("DISABLE_EMAIL", "false").lower() == "true"
    
    def _create_in_app_notification(
        self,
        tenant_id: str,
        recipient_user_id: str,
        title: str,
        message: str,
        notification_type: str,
        entity_type: str,
        entity_id: str,
        actor_user_id: str = None
    ) -> None:
        """
        Create in-app notification record with deduplication.
        
        Uses centralized NotificationService with deduplication logic.
        Flushes immediately to make notification visible.
        
        Args:
            tenant_id: Tenant ID
            recipient_user_id: User to receive notification
            title: Notification title
            message: Notification message
            notification_type: Type (ticket|lab|connector|monitor|autonxt)
            entity_type: Entity type for navigation
            entity_id: Entity ID for navigation
            actor_user_id: User who triggered the notification
        """
        from modules.notifications.service import NotificationService
        
        notification_service = NotificationService(self.db)
        notification = notification_service.create_notification(
            tenant_id=tenant_id,
            recipient_user_id=recipient_user_id,
            title=title,
            message=message,
            notification_type=notification_type,
            entity_type=entity_type,
            entity_id=entity_id,
            actor_user_id=actor_user_id,
        )
        
        if notification:
            logger.info(f"Created in-app notification for user {recipient_user_id}: {title}")
        else:
            logger.info(f"Skipped duplicate notification for user {recipient_user_id}: {title}")
    
    def _send_email(self, to: str, subject: str, body: str) -> bool:
        """
        Send email via SMTP.
        
        Args:
            to: Recipient email address
            subject: Email subject
            body: Email body text
            
        Returns:
            bool: True if sent successfully, False otherwise
        """
        # Skip email sending in test mode or when disabled
        if self.test_mode or self.disable_email or not self.smtp_host:
            logger.info(f"[email skipped] test_mode={self.test_mode} disabled={self.disable_email} to={to} subject={subject}")
            return True  # Return True to avoid errors in tests
        
        try:
            msg = EmailMessage()
            msg["From"] = self.from_addr
            msg["To"] = to
            msg["Subject"] = f"Support {subject}"
            msg.set_content(body)
            
            with smtplib.SMTP(self.smtp_host, self.smtp_port) as server:
                server.starttls()
                if self.smtp_user and self.smtp_pass:
                    server.login(self.smtp_user, self.smtp_pass)
                server.send_message(msg)
            
            logger.info(f"[email sent] to={to} subject={subject}")
            return True
        except Exception as e:
            logger.error(f"[email error] to={to} error={str(e)}")
            return False
    
    def _get_super_admins(self) -> List[User]:
        """Get all super admin users for notifications."""
        return self.db.query(User).filter(User.superadmin == True).all()
    
    def _get_ticket_notification_recipients(
        self, 
        ticket: Ticket, 
        exclude_user_ids: Optional[List[str]] = None
    ) -> Dict[str, List[User]]:
        """
        Get notification recipients for a ticket based on role-based access control.
        
        Role-based notification rules:
        - super_admin: Gets ALL ticket notifications (across all tenants)
        - admin: Gets notifications for tickets in their company/tenant only
        - user: Gets notifications for tickets they created or are assigned to
        
        Args:
            ticket: The ticket object
            exclude_user_ids: List of user IDs to exclude from notifications
            
        Returns:
            Dict with keys: 'super_admins', 'tenant_admins', 'ticket_users'
            Each containing a list of User objects
        """
        from models import Membership, RoleEnum
        
        exclude_set = set(exclude_user_ids or [])
        recipients = {
            'super_admins': [],
            'tenant_admins': [],
            'ticket_users': []
        }
        
        # 1. Super Admins - get ALL ticket notifications
        super_admins = self.db.query(User).filter(
            User.superadmin == True,
            ~User.id.in_(exclude_set)
        ).all()
        recipients['super_admins'] = super_admins
        
        # 2. Tenant Admins - get notifications for tickets in their company
        tenant_admin_memberships = self.db.query(Membership).filter(
            Membership.tenant_id == ticket.tenant_id,
            Membership.role == RoleEnum.ADMIN,
            ~Membership.user_id.in_(exclude_set)
        ).all()
        
        tenant_admin_ids = [m.user_id for m in tenant_admin_memberships]
        if tenant_admin_ids:
            tenant_admins = self.db.query(User).filter(
                User.id.in_(tenant_admin_ids)
            ).all()
            recipients['tenant_admins'] = tenant_admins
        
        # 3. Ticket-specific users - creator and assignee
        ticket_user_ids = []
        
        # Add ticket creator
        if ticket.created_by_user_id and ticket.created_by_user_id not in exclude_set:
            ticket_user_ids.append(ticket.created_by_user_id)
        
        # Add assignee if different from creator
        if (ticket.assigned_to_user_id and 
            ticket.assigned_to_user_id not in exclude_set and
            ticket.assigned_to_user_id != ticket.created_by_user_id):
            ticket_user_ids.append(ticket.assigned_to_user_id)
        
        if ticket_user_ids:
            ticket_users = self.db.query(User).filter(
                User.id.in_(ticket_user_ids)
            ).all()
            recipients['ticket_users'] = ticket_users
        
        return recipients
    
    def _create_and_send_notification(
        self, 
        ticket_id: Optional[str], 
        recipient: str, 
        subject: str, 
        body: str,
        email_type: str = "ticket_notification"
    ):
        """
        Create email notification record and send email.
        
        Args:
            ticket_id: The ticket ID
            recipient: Recipient email
            subject: Email subject
            body: Email body
            email_type: Type of email notification
        """
        # Send the email
        sent = self._send_email(recipient, subject, body)
        
        # Get user_id from email
        user = self.db.query(User).filter(User.email == recipient).first()
        user_id = user.id if user else None
        
        # Log to database only if we have a user_id (required field per migration)
        if user_id:
            email_notification = EmailNotification(
                id=str(uuid.uuid4()),
                ticket_id=ticket_id,
                user_id=user_id,
                email_type=email_type,
                recipient_email=recipient,
                subject=subject,
                body=body,
                status=EmailStatusEnum.SENT if sent else EmailStatusEnum.FAILED,
                sent_at=datetime.utcnow() if sent else None
            )
            
            self.db.add(email_notification)
            self.db.commit()
    
    def send_ticket_created_email(self, ticket_id: str, tenant_id: str):
        """
        Send ticket created email and in-app notification.
        Recipients: Assignee (if any) + org_admin
        """
        from modules.support.schemas import STATUS_DB_TO_DISPLAY
        
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if not ticket:
            return
        
        # Format status value for display
        status_display = STATUS_DB_TO_DISPLAY.get(ticket.status.value, ticket.status.value)
        
        ticket_url = f"{self.frontend_url}/support/tickets/{ticket.id}"
        subject = f"Ticket #{ticket.ticket_number}: {ticket.title}"
        body = f"""A new support ticket has been created.

Ticket: {ticket.ticket_number}
Title: {ticket.title}
Priority: {ticket.priority.value}
Status: {status_display}

Description:
{ticket.description[:500]}{'...' if len(ticket.description) > 500 else ''}

View ticket: {ticket_url}
"""
        
        in_app_title = f"New Ticket: {ticket.ticket_number}"
        in_app_message = f"{ticket.title} - Priority: {ticket.priority.value}"
        
        # Get role-based notification recipients
        recipients = self._get_ticket_notification_recipients(ticket, exclude_user_ids=[])
        
        # Notify super admins (in-app + email) - get ALL ticket notifications
        for admin in recipients['super_admins']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=admin.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_CREATED",
                entity_id=ticket.id,
                actor_user_id=ticket.created_by_user_id
            )
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
        
        # Notify tenant admins (in-app + email) - get company ticket notifications
        for admin in recipients['tenant_admins']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=admin.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_CREATED",
                entity_id=ticket.id,
                actor_user_id=ticket.created_by_user_id
            )
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
        
        # Notify ticket users (in-app + email) - creator and assignee
        for user in recipients['ticket_users']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=user.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_CREATED",
                entity_id=ticket.id,
                actor_user_id=ticket.created_by_user_id
            )
            self._create_and_send_notification(ticket.id, user.email, subject, body)
        
        self.db.commit()
    
    def send_ticket_closed_email(self, ticket_id: str, old_status: str, closure_reason: str, closure_notes: str, tenant_id: str):
        """
        Send ticket closed email and in-app notification.
        Recipients: Creator (in-app + email)
        """
        from modules.support.schemas import STATUS_DB_TO_DISPLAY
        
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if not ticket:
            return
        
        # Format status value for display
        old_status_display = STATUS_DB_TO_DISPLAY.get(old_status, old_status)
        
        ticket_url = f"{self.frontend_url}/support/tickets/{ticket.id}"
        subject = f"Ticket #{ticket.ticket_number}: Closed"
        
        # Build closure details for email
        closure_details = f"Reason: {closure_reason.replace('_', ' ').title()}"
        if closure_notes:
            closure_details += f"\n\nNotes: {closure_notes}"
        
        body = f"""Ticket has been closed.

Ticket: {ticket.ticket_number}
Title: {ticket.title}
Status: {old_status_display} → Closed

{closure_details}

View ticket: {ticket_url}
"""
        
        in_app_title = f"Ticket Closed: {ticket.ticket_number}"
        in_app_message = f"{ticket.title} - {closure_reason.replace('_', ' ').title()}"
        
        # Get role-based notification recipients
        recipients = self._get_ticket_notification_recipients(ticket, exclude_user_ids=[])
        
        # Notify super admins (in-app + email) - get ALL ticket notifications
        for admin in recipients['super_admins']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=admin.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_CLOSED",
                entity_id=ticket.id,
                actor_user_id=ticket.closed_by_user_id
            )
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
        
        # Notify tenant admins (in-app + email) - get company ticket notifications
        for admin in recipients['tenant_admins']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=admin.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_CLOSED",
                entity_id=ticket.id,
                actor_user_id=ticket.closed_by_user_id
            )
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
        
        # Notify ticket users (in-app + email) - creator and assignee
        for user in recipients['ticket_users']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=user.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_CLOSED",
                entity_id=ticket.id,
                actor_user_id=ticket.closed_by_user_id
            )
            self._create_and_send_notification(ticket.id, user.email, subject, body)
        
        self.db.commit()
    
    def send_status_changed_email(self, ticket_id: str, old_status: str, new_status: str, tenant_id: str):
        """
        Send status changed email and in-app notification.
        Recipients: Creator (in-app + email)
        """
        from modules.support.schemas import STATUS_DB_TO_DISPLAY
        
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if not ticket:
            return
        
        # Format status values for display
        old_status_display = STATUS_DB_TO_DISPLAY.get(old_status, old_status)
        new_status_display = STATUS_DB_TO_DISPLAY.get(new_status, new_status)
        
        ticket_url = f"{self.frontend_url}/support/tickets/{ticket.id}"
        subject = f"Ticket #{ticket.ticket_number}: Status Changed"
        body = f"""Ticket status has been changed.

Ticket: {ticket.ticket_number}
Title: {ticket.title}
Status: {old_status_display} → {new_status_display}

View ticket: {ticket_url}
"""
        
        in_app_title = f"Status Update: {ticket.ticket_number}"
        in_app_message = f"{ticket.title} - {old_status_display} → {new_status_display}"
        
        # Get role-based notification recipients
        recipients = self._get_ticket_notification_recipients(ticket, exclude_user_ids=[])
        
        # Notify super admins (in-app + email) - get ALL ticket notifications
        for admin in recipients['super_admins']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=admin.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_STATUS_UPDATE",
                entity_id=ticket.id
            )
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
        
        # Notify tenant admins (in-app + email) - get company ticket notifications
        for admin in recipients['tenant_admins']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=admin.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_STATUS_UPDATE",
                entity_id=ticket.id
            )
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
        
        # Notify ticket users (in-app + email) - creator and assignee
        for user in recipients['ticket_users']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=user.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_STATUS_UPDATE",
                entity_id=ticket.id
            )
            self._create_and_send_notification(ticket.id, user.email, subject, body)
        
        self.db.commit()
    
    def send_assignment_email(self, ticket_id: str, assignee_id: str, tenant_id: str):
        """
        Send assignment email and in-app notification.
        Recipients: Assignee (in-app + email)
        """
        from modules.support.schemas import STATUS_DB_TO_DISPLAY
        
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        assignee = self.db.query(User).filter(User.id == assignee_id).first()
        
        if not ticket or not assignee:
            return
        
        # Format status value for display
        status_display = STATUS_DB_TO_DISPLAY.get(ticket.status.value, ticket.status.value)
        
        ticket_url = f"{self.frontend_url}/support/tickets/{ticket.id}"
        subject = f"Ticket #{ticket.ticket_number}: Assigned to You"
        body = f"""You have been assigned to a support ticket.

Ticket: {ticket.ticket_number}
Title: {ticket.title}
Priority: {ticket.priority.value}
Status: {status_display}

Description:
{ticket.description[:500]}{'...' if len(ticket.description) > 500 else ''}

View ticket: {ticket_url}
"""
        
        # Notify assignee (email + in-app)
        self._create_and_send_notification(ticket.id, assignee.email, subject, body)
        self._create_in_app_notification(
            tenant_id=tenant_id,
            recipient_user_id=assignee.id,
            title=f"Assigned: {ticket.ticket_number}",
            message=f"{ticket.title} - Priority: {ticket.priority.value}",
            notification_type="ticket",
            entity_type="TICKET_ASSIGNED",
            entity_id=ticket.id
        )
        
        # Notify super admins (email only - existing behavior)
        for admin in self._get_super_admins():
            if admin.id != assignee_id:
                admin_body = f"""Ticket has been assigned.

Ticket: {ticket.ticket_number}
Title: {ticket.title}
Assigned To: {assignee.full_name}

View ticket: {ticket_url}
"""
                self._create_and_send_notification(ticket.id, admin.email, f"Ticket #{ticket.ticket_number}: Assignment Update", admin_body)
        
        self.db.commit()
    
    def send_comment_added_email(self, ticket_id: str, comment_id: str, tenant_id: str, commenter_id: str = None):
        """
        Send comment added email and in-app notification.
        Recipients: Creator + Assignee (in-app + email)
        """
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if not ticket:
            return
        
        # Get the comment
        comment = self.db.query(TicketComment).filter(TicketComment.id == comment_id).first()
        comment_preview = comment.comment[:200] if comment else "New comment added"
        
        commenter = self.db.query(User).filter(User.id == commenter_id).first() if commenter_id else None
        commenter_name = commenter.full_name if commenter else "Someone"
        
        ticket_url = f"{self.frontend_url}/support/tickets/{ticket.id}"
        subject = f"Ticket #{ticket.ticket_number}: New Comment"
        body = f"""A new comment has been added to the ticket.

Ticket: {ticket.ticket_number}
Title: {ticket.title}
Comment by: {commenter_name}

Comment:
{comment_preview}{'...' if len(comment_preview) >= 200 else ''}

View ticket: {ticket_url}
"""
        
        in_app_title = f"Comment: {ticket.ticket_number}"
        in_app_message = f"{commenter_name}: {comment_preview[:100]}{'...' if len(comment_preview) > 100 else ''}"
        
        # Get role-based notification recipients (exclude commenter)
        exclude_ids = [commenter_id] if commenter_id else []
        recipients = self._get_ticket_notification_recipients(ticket, exclude_user_ids=exclude_ids)
        
        # Notify super admins (in-app + email) - get ALL ticket notifications
        for admin in recipients['super_admins']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=admin.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_COMMENT",
                entity_id=ticket.id,
                actor_user_id=commenter_id
            )
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
        
        # Notify tenant admins (in-app + email) - get company ticket notifications
        for admin in recipients['tenant_admins']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=admin.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_COMMENT",
                entity_id=ticket.id,
                actor_user_id=commenter_id
            )
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
        
        # Notify ticket users (in-app + email) - creator and assignee
        for user in recipients['ticket_users']:
            self._create_in_app_notification(
                tenant_id=tenant_id,
                recipient_user_id=user.id,
                title=in_app_title,
                message=in_app_message,
                notification_type="ticket",
                entity_type="TICKET_COMMENT",
                entity_id=ticket.id,
                actor_user_id=commenter_id
            )
            self._create_and_send_notification(ticket.id, user.email, subject, body)
        
        self.db.commit()
    
    def send_ticket_updated_email(
        self, 
        ticket_id: str, 
        updated_by_id: str, 
        updated_fields: list, 
        tenant_id: str
    ):
        """
        Send ticket updated email notification to super admins.
        Also creates in-app notifications for priority changes.
        """
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if not ticket:
            return
        
        updated_by = self.db.query(User).filter(User.id == updated_by_id).first()
        updated_by_name = updated_by.full_name if updated_by else "Unknown"
        
        ticket_url = f"{self.frontend_url}/support/tickets/{ticket.id}"
        fields_str = ", ".join(updated_fields)
        subject = f"Ticket #{ticket.ticket_number}: Updated"
        body = f"""Ticket has been updated.

Ticket: {ticket.ticket_number}
Title: {ticket.title}
Updated by: {updated_by_name}
Updated fields: {fields_str}

View ticket: {ticket_url}
"""
        
        # Check if priority was changed
        priority_changed = "priority" in updated_fields
        
        # Get role-based notification recipients (exclude updater)
        recipients = self._get_ticket_notification_recipients(ticket, exclude_user_ids=[updated_by_id])
        
        # Notify super admins (in-app + email) - get ALL ticket notifications
        for admin in recipients['super_admins']:
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
            if priority_changed:
                self._create_in_app_notification(
                    tenant_id=tenant_id,
                    recipient_user_id=admin.id,
                    title=f"Priority Changed: {ticket.ticket_number}",
                    message=f"{updated_by_name} changed priority to {ticket.priority.value} for ticket: {ticket.title}",
                    notification_type="ticket",
                    entity_type="TICKET_PRIORITY_CHANGED",
                    entity_id=ticket.id,
                    actor_user_id=updated_by_id
                )
        
        # Notify tenant admins (in-app + email) - get company ticket notifications
        for admin in recipients['tenant_admins']:
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
            if priority_changed:
                self._create_in_app_notification(
                    tenant_id=tenant_id,
                    recipient_user_id=admin.id,
                    title=f"Priority Changed: {ticket.ticket_number}",
                    message=f"{updated_by_name} changed priority to {ticket.priority.value} for ticket: {ticket.title}",
                    notification_type="ticket",
                    entity_type="TICKET_PRIORITY_CHANGED",
                    entity_id=ticket.id,
                    actor_user_id=updated_by_id
                )
        
        # Notify ticket users (in-app + email) - creator and assignee
        for user in recipients['ticket_users']:
            self._create_and_send_notification(ticket.id, user.email, subject, body)
            if priority_changed:
                self._create_in_app_notification(
                    tenant_id=tenant_id,
                    recipient_user_id=user.id,
                    title=f"Priority Changed: {ticket.ticket_number}",
                    message=f"{updated_by_name} changed priority to {ticket.priority.value} for ticket: {ticket.title}",
                    notification_type="ticket",
                    entity_type="TICKET_PRIORITY_CHANGED",
                    entity_id=ticket.id,
                    actor_user_id=updated_by_id
                )
    
    def send_escalation_email(self, ticket_id: str, escalation_id: str, tenant_id: str):
        """
        Send escalation email.
        Recipients: New Assignee, Super Admin, and escalation team
        """
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if not ticket:
            return
        
        ticket_url = f"{self.frontend_url}/support/tickets/{ticket.id}"
        subject = f"Ticket #{ticket.ticket_number}: ESCALATED"
        body = f"""Ticket has been escalated.

Ticket: {ticket.ticket_number}
Title: {ticket.title}
New Priority: {ticket.priority.value}

View ticket: {ticket_url}
"""
        
        # Notify creator
        creator = self.db.query(User).filter(User.id == ticket.created_by).first()
        if creator:
            self._create_and_send_notification(ticket.id, creator.email, subject, body)
        
        # Notify assignee
        if ticket.assigned_to_user_id:
            assignee = self.db.query(User).filter(User.id == ticket.assigned_to_user_id).first()
            if assignee:
                self._create_and_send_notification(ticket.id, assignee.email, subject, body)
        
        # Notify super admins
        for admin in self._get_super_admins():
            self._create_and_send_notification(ticket.id, admin.email, subject, body)
    
    def send_reopened_email(self, ticket_id: str, tenant_id: str):
        """
        Send reopened email.
        Recipients: Creator and Assignee
        """
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if not ticket:
            return
        
        ticket_url = f"{self.frontend_url}/support/tickets/{ticket.id}"
        subject = f"Ticket #{ticket.ticket_number}: Reopened"
        body = f"""Ticket has been reopened.

Ticket: {ticket.ticket_number}
Title: {ticket.title}
Reopened Count: {ticket.reopened_count}

View ticket: {ticket_url}
"""
        
        # Notify creator
        creator = self.db.query(User).filter(User.id == ticket.created_by).first()
        if creator:
            self._create_and_send_notification(ticket.id, creator.email, subject, body)
        
        # Notify assignee if different from creator
        if ticket.assigned_to_user_id and ticket.assigned_to_user_id != ticket.created_by:
            assignee = self.db.query(User).filter(User.id == ticket.assigned_to_user_id).first()
            if assignee:
                self._create_and_send_notification(ticket.id, assignee.email, subject, body)


class AuditService:
    """
    Service for audit logging.
    
    Logs all ticket-related events for compliance and tracking.
    """
    
    def __init__(self, db: Session):
        """Initialize AuditService with database session."""
        self.db = db
    
    def log_event(
        self,
        entity_type: str,
        entity_id: str,
        action: str,
        actor_id: str,
        tenant_id: str,
        metadata: Optional[Dict] = None
    ):
        """
        Log an audit event to the database.
        
        Args:
            entity_type: Type of entity (e.g., 'ticket')
            entity_id: ID of the entity
            action: Action performed (e.g., 'created', 'updated')
            actor_id: ID of the user performing the action
            tenant_id: The tenant ID
            metadata: Optional additional event data
        """
        
        audit_event = AuditEvent(
            id=str(uuid.uuid4()),
            entity_type=entity_type,
            entity_id=entity_id,
            action=action,
            actor_id=actor_id,
            tenant_id=tenant_id,
            event_data=metadata
        )
        
        self.db.add(audit_event)
        try:
            self.db.commit()
        except Exception as e:
            # Handle missing audit_events table gracefully
            self.db.rollback()
            logger.warning(f"Failed to log audit event (table may not exist): {e}")
            # Don't raise - allow the main operation to succeed


class BoardService:
    """
    Service for Kanban board operations.
    
    Provides board data grouped by ticket status for drag-and-drop UI.
    Filters out RESOLVED tickets which are shown in a separate resolved tickets page.
    """
    
    def __init__(self, db: Session):
        """Initialize BoardService with database session."""
        self.db = db
    
    def get_closed_tickets(
        self,
        tenant_id: Optional[str] = None,
        priority: Optional[str] = None,
        assigned_to: Optional[str] = None,
        module: Optional[str] = None,
        page: int = 1,
        page_size: int = 20
    ) -> Dict[str, any]:
        """
        Get closed tickets (Super Admin only).
        
        Returns tickets with status_category = CLOSED that are hidden from the main board.
        Supports filtering and pagination.
        """
        
        query = self.db.query(Ticket)
        
        # Filter for CLOSED status_category only
        query = query.filter(Ticket.status_category == ModelStatusCategoryEnum.CLOSED)
        
        # Apply filters
        if tenant_id:
            query = query.filter(Ticket.tenant_id == tenant_id)
        if priority:
            query = query.filter(Ticket.priority == priority)
        if assigned_to:
            query = query.filter(Ticket.assigned_to_user_id == assigned_to)
        if module:
            db_module = MODULE_DISPLAY_TO_DB.get(module, module)
            query = query.filter(
                Ticket.module_reference['module'].as_string().in_([db_module, module])
            )
        
        total = query.count()
        tickets = query.order_by(Ticket.resolved_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
        
        return {
            'tickets': tickets,
            'total': total
        }
    
    def get_board_data(
        self,
        tenant_id: Optional[str] = None,
        user_id: Optional[str] = None,
        is_superadmin: bool = False,
        priority: Optional[str] = None,
        assigned_to: Optional[str] = None,
        module: Optional[str] = None
    ) -> BoardResponse:
        """
        Get Kanban board data grouped by status.
        Filters out RESOLVED status_category tickets (they appear in resolved tickets page).
        
        Args:
            tenant_id: Optional tenant ID for filtering
            user_id: Optional user ID for filtering
            is_superadmin: Whether user is super admin (sees all tickets)
            priority: Optional priority filter
            assigned_to: Optional assignee filter
            module: Optional module filter
            
        Returns:
            BoardResponse: Board data with columns and tickets
        """
        
        query = self.db.query(Ticket)
        
        # Filter out CLOSED status_category tickets from board
        query = query.filter(
            Ticket.status_category != ModelStatusCategoryEnum.CLOSED
        )
        
        # Apply role-based filtering (mutually exclusive)
        if not is_superadmin:
            if user_id:
                # Regular user - only see own tickets
                logger.info(f"[get_board_data] Filtering by user_id: {user_id}")
                query = query.filter(Ticket.created_by_user_id == user_id)
            elif tenant_id:
                # Admin - see all tickets in their tenant
                logger.info(f"[get_board_data] Filtering by tenant_id: {tenant_id}")
                query = query.filter(Ticket.tenant_id == tenant_id)
            else:
                # Fallback - no access (should not happen)
                logger.warning(f"[get_board_data] No filtering criteria - blocking access")
                query = query.filter(Ticket.id == None)
        else:
            logger.info(f"[get_board_data] Super admin access - no filtering")
        
        # Apply filters
        if priority:
            query = query.filter(Ticket.priority == priority)
        if assigned_to:
            query = query.filter(Ticket.assigned_to_user_id == assigned_to)
        if module:
            db_module = MODULE_DISPLAY_TO_DB.get(module, module)
            query = query.filter(
                Ticket.module_reference['module'].as_string().in_([db_module, module])
            )
        
        tickets = query.all()
        
        # Calculate open tickets (BACKLOG, TODO, IN_PROGRESS)
        open_statuses = [ModelStatusEnum.BACKLOG, ModelStatusEnum.TODO, ModelStatusEnum.IN_PROGRESS]
        open_tickets_count = len([t for t in tickets if t.status in open_statuses])
        
        # Group by status - now includes BACKLOG and RESOLVED
        columns = []
        for status in [ModelStatusEnum.BACKLOG, ModelStatusEnum.TODO, ModelStatusEnum.IN_PROGRESS, ModelStatusEnum.RESOLVED]:
            status_tickets = [t for t in tickets if t.status == status]
            columns.append(BoardColumn(
                status=STATUS_DB_TO_DISPLAY.get(status.value, status.value),  # Use display mapping
                tickets=[BoardTicket(
                    id=t.id,
                    ticket_number=t.ticket_number,
                    title=t.title,
                    priority=PriorityEnum(t.priority.value),
                    status=STATUS_DB_TO_DISPLAY.get(t.status.value, t.status.value),  # Use display mapping
                    status_category=StatusCategoryEnum(t.status_category.value),
                    assigned_to=t.assigned_to_user_id,
                    due_date=t.due_date,
                    created_at=t.created_at,
                    module_reference=t.module_reference
                ) for t in status_tickets],
                count=len(status_tickets)
            ))
        
        return BoardResponse(
            columns=columns,
            total_tickets=len(tickets),
            open_tickets=open_tickets_count
        )
    
    def get_dashboard_stats(
        self,
        tenant_id: Optional[str] = None,
        user_id: Optional[str] = None,
        is_superadmin: bool = False
    ) -> Dict[str, Dict[str, int]]:
        """Get dashboard statistics for priority, status, and category.
        
        Args:
            tenant_id: Optional tenant ID filter
            user_id: Optional user ID filter (for non-superadmin)
            is_superadmin: Whether user is superadmin
            
        Returns:
            Dict with priority, status, and category distributions
        """
        query = self.db.query(Ticket)
        
        if tenant_id:
            query = query.filter(Ticket.tenant_id == tenant_id)
        
        if not is_superadmin and user_id:
            query = query.filter(Ticket.created_by_user_id == user_id)
        
        query = query.filter(
            Ticket.status_category != ModelStatusCategoryEnum.CLOSED
        )
        
        tickets = query.all()
        
        priority_stats = {}
        for priority in ["LOW", "MEDIUM", "HIGH", "CRITICAL"]:
            count = sum(1 for t in tickets if t.priority.value == priority)
            priority_stats[priority] = count
        
        status_stats = {}
        status_map = {
            ModelStatusEnum.BACKLOG: "Backlog",
            ModelStatusEnum.TODO: "To Do",
            ModelStatusEnum.IN_PROGRESS: "In Progress",
            ModelStatusEnum.RESOLVED: "Resolved"
        }
        
        for db_status, display_status in status_map.items():
            count = sum(1 for t in tickets if t.status == db_status)
            status_stats[display_status] = status_stats.get(display_status, 0) + count
        
        category_stats = {}
        
        for ticket in tickets:
            if ticket.module_reference and isinstance(ticket.module_reference, dict):
                module = ticket.module_reference.get('module', 'support')
            else:
                module = 'support'
            
            category_stats[module] = category_stats.get(module, 0) + 1
        
        return {
            "priority": priority_stats,
            "status": status_stats,
            "category": category_stats
        }


class ActivityService:
    """
    Service for ticket activity timeline.
    
    Retrieves audit events for tickets to display activity history.
    """
    
    def __init__(self, db: Session):
        """Initialize ActivityService with database session."""
        self.db = db
    
    def get_ticket_activity(
        self,
        ticket_id: str,
        page: int = 1,
        page_size: int = 20
    ) -> ActivityTimelineResponse:
        """
        Get activity timeline for a ticket.
        
        Args:
            ticket_id: The ticket ID
            page: Page number (1-indexed)
            page_size: Number of events per page
            
        Returns:
            ActivityTimelineResponse: Paginated activity events
        """
        
        query = self.db.query(AuditEvent).filter(
            AuditEvent.entity_type == "ticket",
            AuditEvent.entity_id == ticket_id
        ).order_by(AuditEvent.created_at.desc())
        
        total = query.count()
        events = query.offset((page - 1) * page_size).limit(page_size).all()
        
        activity_events = []
        for event in events:
            actor = self.db.query(User).filter(User.id == event.actor_id).first()
            activity_events.append(ActivityEvent(
                event_type=event.action,
                actor_name=actor.full_name if actor else "Unknown",
                timestamp=event.created_at,
                description=self._format_description(event)
            ))
        
        return ActivityTimelineResponse(
            events=activity_events,
            total=total
        )
    
    def _format_description(self, event: AuditEvent) -> str:
        """Format event description"""
        descriptions = {
            "created": "created this ticket",
            "updated": "updated this ticket",
            "assigned": "assigned this ticket",
            "status_changed": "changed the status",
            "reopened": "reopened this ticket",
            "escalated": "escalated this ticket",
            "comment_added": "added a comment",
            "comment_deleted": "deleted a comment",
            "attachment_uploaded": "uploaded an attachment",
            "attachment_deleted": "deleted an attachment"
        }
        return descriptions.get(event.action, f"performed action: {event.action}")


class CommentService:
    """
    Service for ticket comments.
    
    Handles CRUD operations for ticket comments with visibility filtering.
    """
    
    def __init__(self, db: Session):
        """Initialize CommentService with database session."""
        self.db = db
    
    def get_comments(
        self,
        ticket_id: str,
        is_superadmin: bool = False,
        page: int = 1,
        page_size: int = 20
    ) -> Tuple[List[TicketComment], int]:
        """
        Get comments for a ticket with visibility filtering.
        
        Args:
            ticket_id: The ticket ID
            is_superadmin: Whether user can see internal comments
            page: Page number (1-indexed)
            page_size: Number of comments per page
            
        Returns:
            Tuple[List[TicketComment], int]: Comments and total count
        """
        
        query = self.db.query(TicketComment).options(
            joinedload(TicketComment.user)
        ).filter(
            TicketComment.ticket_id == ticket_id
        )
        
        if not is_superadmin:
            query = query.filter(TicketComment.is_internal == False)
        
        # Count without joinedload for efficiency
        count_query = self.db.query(TicketComment).filter(
            TicketComment.ticket_id == ticket_id
        )
        if not is_superadmin:
            count_query = count_query.filter(TicketComment.is_internal == False)
        total = count_query.count()
        
        comments = query.order_by(TicketComment.created_at.asc()).offset((page - 1) * page_size).limit(page_size).all()
        
        return comments, total
    
    def create_comment(
        self,
        ticket_id: str,
        user_id: str,
        comment_text: str,
        visibility: str
    ) -> TicketComment:
        """
        Create a new comment on a ticket.
        
        Args:
            ticket_id: The ticket ID
            user_id: The comment author's user ID
            comment_text: The comment text
            visibility: Comment visibility ('internal' or 'user')
            
        Returns:
            TicketComment: The created comment
            
        Raises:
            HTTPException: 404 if ticket not found
        """
        
        # Get ticket to retrieve tenant_id
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if not ticket:
            raise HTTPException(status_code=404, detail="Ticket not found")
        
        # Convert visibility to is_internal boolean
        is_internal = (visibility == 'internal')
        
        comment = TicketComment(
            id=str(uuid.uuid4()),
            ticket_id=ticket_id,
            user_id=user_id,
            comment=comment_text,
            is_internal=is_internal
        )
        
        self.db.add(comment)
        self.db.commit()
        self.db.refresh(comment)
        
        # Audit log
        audit_service = AuditService(self.db)
        audit_service.log_event(
            entity_type="ticket",
            entity_id=ticket_id,
            action="comment_added",
            actor_id=user_id,
            tenant_id=ticket.tenant_id,
            metadata={"comment_id": comment.id, "is_internal": is_internal}
        )
        
        return comment
    
    def update_comment(
        self,
        comment_id: str,
        comment_text: str,
        user_id: str
    ) -> TicketComment:
        """
        Update a comment (author only).
        
        Args:
            comment_id: The comment ID
            comment_text: The new comment text
            user_id: The requesting user ID
            
        Returns:
            TicketComment: The updated comment
            
        Raises:
            HTTPException: 404 if not found, 403 if not author
        """
        
        comment = self.db.query(TicketComment).filter(TicketComment.id == comment_id).first()
        if not comment:
            raise HTTPException(status_code=404, detail="Comment not found")
        
        if comment.user_id != user_id:
            raise HTTPException(status_code=403, detail="Only the author can update this comment")
        
        comment.comment = comment_text
        comment.updated_at = datetime.utcnow()
        
        self.db.commit()
        self.db.refresh(comment)
        
        return comment
    
    def delete_comment(
        self,
        comment_id: str,
        actor_id: str,
        is_superadmin: bool = False
    ) -> None:
        """
        Delete a comment (hard delete per migration schema - no is_deleted field).
        
        Args:
            comment_id: The comment ID
            actor_id: The requesting user ID
            is_superadmin: Whether user is super admin
            
        Raises:
            HTTPException: 404 if not found, 403 if not authorized
        """
        
        comment = self.db.query(TicketComment).filter(TicketComment.id == comment_id).first()
        if not comment:
            raise HTTPException(status_code=404, detail="Comment not found")
        
        if not is_superadmin and comment.user_id != actor_id:
            raise HTTPException(status_code=403, detail="Only the author or Super Admin can delete this comment")
        
        # Get ticket for tenant_id before deletion
        ticket = self.db.query(Ticket).filter(Ticket.id == comment.ticket_id).first()
        
        # Store comment preview for audit log
        comment_preview = comment.comment[:100] if comment.comment else ""
        ticket_id = comment.ticket_id
        
        # Audit log before deletion
        audit_service = AuditService(self.db)
        audit_service.log_event(
            entity_type="ticket",
            entity_id=ticket_id,
            action="comment_deleted",
            actor_id=actor_id,
            tenant_id=ticket.tenant_id if ticket else None,
            metadata={"comment_id": comment_id, "comment_preview": comment_preview}
        )
        
        # Hard delete
        self.db.delete(comment)
        self.db.commit()


class AttachmentService:
    """
    Service for ticket attachments.
    
    Handles file uploads, downloads, and deletion for ticket attachments.
    Enforces file size and MIME type restrictions.
    """
    
    MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
    ALLOWED_MIME_TYPES = [
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/msword',
        'image/png', 'image/jpeg', 'image/jpg', 'image/gif',
        'text/plain', 'text/csv',
        'application/json', 'application/xml',
        'application/zip', 'application/x-tar',
        'text/x-log'
    ]
    
    def __init__(self, db: Session):
        """Initialize AttachmentService with database session."""
        self.db = db
    
    def get_attachments(self, ticket_id: str) -> List[TicketAttachment]:
        """
        Get all non-deleted attachments for a ticket.
        
        Args:
            ticket_id: The ticket ID
            
        Returns:
            List[TicketAttachment]: List of attachments
        """
        
        return self.db.query(TicketAttachment).options(
            joinedload(TicketAttachment.user)
        ).filter(
            TicketAttachment.ticket_id == ticket_id
        ).order_by(TicketAttachment.created_at.desc()).all()
    
    def upload_file(
        self,
        ticket_id: str,
        user_id: str,
        filename: str,
        file_content: bytes,
        content_type: str
    ) -> TicketAttachment:
        """
        Upload a new attachment file.
        
        Args:
            ticket_id: The ticket ID
            user_id: The uploader's user ID
            filename: Original filename
            file_content: File content as bytes
            content_type: MIME type of the file
            
        Returns:
            TicketAttachment: The created attachment record
            
        Raises:
            HTTPException: 400 if file too large or type not allowed, 404 if ticket not found
        """
        file_size = len(file_content)
        
        # Validate file size
        if file_size > self.MAX_FILE_SIZE:
            raise HTTPException(status_code=400, detail="File size exceeds 10MB limit")
        
        # Validate mime type
        if content_type not in self.ALLOWED_MIME_TYPES:
            raise HTTPException(status_code=400, detail=f"File type {content_type} not allowed")
        
        # Get ticket for tenant_id
        ticket = self.db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if not ticket:
            raise HTTPException(status_code=404, detail="Ticket not found")
        
        # Generate attachment identity and preserve a unique stored filename for bookkeeping
        attachment_id = str(uuid.uuid4())
        file_ext = os.path.splitext(filename)[1] if '.' in filename else ''
        stored_filename = f"{attachment_id}{file_ext}"

        attachment = TicketAttachment(
            id=attachment_id,
            ticket_id=ticket_id,
            user_id=user_id,
            filename=filename,
            original_filename=stored_filename,
            content_type=content_type,
            file_size=file_size,
            file_blob=file_content,
            file_path=None,
        )
        
        self.db.add(attachment)
        self.db.commit()
        self.db.refresh(attachment)
        
        # Audit log
        audit_service = AuditService(self.db)
        audit_service.log_event(
            entity_type="ticket",
            entity_id=ticket_id,
            action="attachment_uploaded",
            actor_id=user_id,
            tenant_id=ticket.tenant_id,
            metadata={"attachment_id": attachment.id, "filename": filename}
        )
        
        return attachment
    
    def generate_signed_url(self, attachment_id: str) -> str:
        """
        Generate a download URL for the attachment.
        
        Args:
            attachment_id: The attachment ID
            
        Returns:
            str: The download URL
            
        Raises:
            HTTPException: If attachment not found
        """
        attachment = self.db.query(TicketAttachment).filter(
            TicketAttachment.id == attachment_id
        ).first()
        
        if not attachment:
            raise HTTPException(status_code=404, detail="Attachment not found")
        
        # Return the file download endpoint URL
        return f"/api/v1/support/attachments/{attachment_id}/file"
    
    def delete_attachment(
        self,
        attachment_id: str,
        actor_id: str,
        is_superadmin: bool = False
    ) -> None:
        """
        Delete an attachment (hard delete per migration schema - no is_deleted field).
        
        Args:
            attachment_id: The attachment ID
            actor_id: The requesting user ID
            is_superadmin: Whether user is super admin
            
        Raises:
            HTTPException: 404 if not found, 403 if not authorized
        """
        
        attachment = self.db.query(TicketAttachment).filter(
            TicketAttachment.id == attachment_id
        ).first()
        
        if not attachment:
            raise HTTPException(status_code=404, detail="Attachment not found")
        
        if not is_superadmin and attachment.user_id != actor_id:
            raise HTTPException(status_code=403, detail="Only the uploader or Super Admin can delete this attachment")
        
        # Get ticket for tenant_id
        ticket = self.db.query(Ticket).filter(Ticket.id == attachment.ticket_id).first()
        
        # Audit log before deletion
        audit_service = AuditService(self.db)
        audit_service.log_event(
            entity_type="ticket",
            entity_id=attachment.ticket_id,
            action="attachment_deleted",
            actor_id=actor_id,
            tenant_id=ticket.tenant_id if ticket else None,
            metadata={"attachment_id": attachment_id, "filename": attachment.filename}
        )
        
        # Hard delete
        self.db.delete(attachment)
        self.db.commit()


