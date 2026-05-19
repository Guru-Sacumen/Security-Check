# modules/support/router.py - Support module router
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, BackgroundTasks
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
from typing import Optional, List
import os

from auth import get_current_user, get_current_user_with_context, get_db, get_current_superadmin
from models import User, Tenant, Ticket, Membership, RoleEnum, TicketComment, TicketAttachment, Notification
from modules.support.service import (
    BoardService, ActivityService, CommentService, 
    AttachmentService, TicketService, TicketPreviewService,
    DeduplicationService, NotificationService
)
from modules.support.schemas import (
    BoardResponse, StatusUpdateRequest, StatusUpdateResponse,
    ActivityTimelineResponse, StatusEnum, PriorityEnum, ModuleEnum,
    CommentCreate, CommentUpdate, CommentResponse, CommentListResponse,
    AttachmentResponse, AttachmentUpload, AttachmentListResponse, AttachmentUploadResponse, SignedUrlResponse,
    TicketCreate, TicketUpdate, TicketResponse, TicketCreateResponse, TicketListResponse,
    TicketPreviewRequest, TicketPreviewResponse, TicketCloseRequest, ClosureReasonEnum,
    ResolvedTicketsResponse, DuplicateSuggestionsRequest, DuplicateSuggestionsResponse,
    DashboardStatsResponse, ModuleReference,
    MODULE_RESOURCE_TYPES, MODULES_REQUIRING_RESOURCE, MODULES_MANUAL_CREATION,
    MODULE_DB_TO_DISPLAY, MODULE_DISPLAY_TO_DB
)


router = APIRouter(prefix="/support", tags=["support"])


def _ticket_to_response(ticket: Ticket) -> TicketResponse:
    """
    Convert Ticket model to TicketResponse with creator and assignee names.
    
    Args:
        ticket: Ticket model instance with relationships loaded
        
    Returns:
        TicketResponse: Response schema with all display fields
    """
    return TicketResponse(
        id=ticket.id,
        ticket_number=ticket.ticket_number,
        tenant_id=ticket.tenant_id,
        title=ticket.title,
        description=ticket.description,
        priority=ticket.priority,
        status=ticket.status,
        status_category=ticket.status_category,
        module_reference=ticket.module_reference,
        created_by=ticket.created_by_user_id,
        created_by_user_id=ticket.created_by_user_id,
        created_by_name=ticket.creator.full_name if ticket.creator else None,
        assigned_to=ticket.assigned_to_user_id,
        assigned_to_user_id=ticket.assigned_to_user_id,
        assigned_to_name=ticket.assignee.full_name if ticket.assignee else None,
        reopened_count=ticket.reopened_count,
        reopened_at=ticket.reopened_at,
        resolved_at=ticket.resolved_at,
        due_date=ticket.due_date,
        # Closed section fields
        closed_by_user_id=ticket.closed_by_user_id,
        closed_by_name=ticket.closed_by.full_name if ticket.closed_by else None,
        closed_at=ticket.closed_at,
        closure_reason=ticket.closure_reason,
        closure_notes=ticket.closure_notes,
        created_at=ticket.created_at,
        updated_at=ticket.updated_at
    )


@router.get("/modules/config", response_model=dict)
def get_module_configuration(
    user: User = Depends(get_current_user)
):
    """
    Get module configuration for ticket creation.
    
    Returns backend-driven configuration for:
    - Available modules with display names
    - Allowed resource types per module
    - Which modules require resource_type/resource_id
    - Which modules allow manual ticket creation
    
    Frontend should use this to:
    - Populate module dropdowns
    - Validate module_reference before submission
    - Show appropriate fields based on selected module
    """
    modules = []
    for module in ModuleEnum:
        module_value = module.value
        modules.append({
            "value": module_value,
            "label": module_value,
            "db_value": MODULE_DISPLAY_TO_DB.get(module_value, module_value.lower().replace(" ", "_")),
            "requires_resource": module_value in MODULES_REQUIRING_RESOURCE,
            "allows_manual_creation": module_value in MODULES_MANUAL_CREATION,
            "allowed_resource_types": MODULE_RESOURCE_TYPES.get(module_value),
        })
    
    return {
        "modules": modules,
        "modules_requiring_resource": MODULES_REQUIRING_RESOURCE,
        "modules_manual_creation": MODULES_MANUAL_CREATION,
        "resource_types": MODULE_RESOURCE_TYPES,
    }


@router.get("/assignees", response_model=list)
def get_assignable_users(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Get list of users who can be assigned to tickets (Super Admin only).
    
    Returns all super admin users who can handle support tickets.
    
    Args:
        db: Database session
        user: Current authenticated user
        
    Returns:
        List of assignable users with id, full_name, and email
    """
    if not user.superadmin:
        raise HTTPException(status_code=403, detail="Superadmin access required")
    
    # Get all super admin users who can be assigned to tickets
    assignable_users = db.query(User).filter(User.superadmin == True).all()
    
    return [
        {
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email
        }
        for u in assignable_users
    ]


@router.get("/stats", response_model=dict)
def get_support_stats(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """Get support statistics"""
    if not user.superadmin:
        raise HTTPException(status_code=403, detail="Superadmin access required")
    
    total_users = db.query(User).count()
    total_tenants = db.query(Tenant).count()
    total_notifications = db.query(Notification).count()
    unread_notifications = db.query(Notification).filter(Notification.is_read == False).count()
    
    return {
        "total_users": total_users,
        "total_tenants": total_tenants,
        "total_notifications": total_notifications,
        "unread_notifications": unread_notifications,
        "timestamp": datetime.utcnow().isoformat()
    }


# ============================================================================
# TICKET CRUD ENDPOINTS (Session 4)
# ============================================================================

@router.post("/tickets", response_model=TicketCreateResponse)
def create_ticket(
    ticket_data: TicketCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Create a new support ticket (manual creation).
    
    - User/Admin can create tickets
    - Deduplication check performed
    - Audit event logged
    - Email notification sent asynchronously
    """
    # Get tenant_id from user's membership
    membership = db.query(Membership).filter(
        Membership.user_id == user.id
    ).first()
    
    if not membership and not user.superadmin:
        raise HTTPException(
            status_code=403,
            detail="User must belong to a tenant to create tickets"
        )
    
    tenant_id = membership.tenant_id if membership else None
    
    # Super admin creating ticket needs a tenant context
    if user.superadmin and not tenant_id:
        raise HTTPException(
            status_code=400,
            detail="Super Admin must specify tenant context for ticket creation"
        )
    
    ticket_service = TicketService(db)
    return ticket_service.create_ticket(
        ticket_data=ticket_data,
        tenant_id=tenant_id,
        user_id=user.id,
        background_tasks=background_tasks
    )


@router.post("/tickets/from-module", response_model=TicketCreateResponse)
def create_ticket_from_module(
    ticket_data: TicketCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Create a ticket from another module (automatic creation).
    
    - Requires module_reference in ticket_data
    - Validates module_reference structure (module, resource_type, resource_id)
    - Deduplication based on module_reference
    - Used by Integration Library, Lab, Automated Testing, Agentic Monitor
    
    module_reference structure:
        {
            "module": "Lab",           # Required: Must be valid ModuleEnum value
            "resource_type": "sandbox", # Required: Must be valid for the module
            "resource_id": "uuid"       # Required: Resource identifier
        }
    """
    if not ticket_data.module_reference:
        raise HTTPException(
            status_code=400,
            detail="module_reference is required for automatic ticket creation"
        )
    
    # Validate module_reference for automatic ticket creation
    try:
        ticket_data.module_reference.validate_for_automatic_creation()
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    
    # Get tenant_id from user's membership
    membership = db.query(Membership).filter(
        Membership.user_id == user.id
    ).first()
    
    if not membership and not user.superadmin:
        raise HTTPException(
            status_code=403,
            detail="User must belong to a tenant to create tickets"
        )
    
    tenant_id = membership.tenant_id if membership else None
    
    if user.superadmin and not tenant_id:
        raise HTTPException(
            status_code=400,
            detail="Super Admin must specify tenant context for ticket creation"
        )
    
    ticket_service = TicketService(db)
    return ticket_service.create_ticket(
        ticket_data=ticket_data,
        tenant_id=tenant_id,
        user_id=user.id,
        background_tasks=background_tasks
    )


@router.post("/tickets/check-duplicates", response_model=DuplicateSuggestionsResponse)
def check_duplicate_suggestions(
    request_data: DuplicateSuggestionsRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Check for potential duplicate tickets before creation.
    
    Returns:
    - Top 3-5 similar tickets based on title and description similarity
    - Whether a blocking duplicate exists (high-confidence match with TODO/IN_PROGRESS status)
    - Allows frontend to display suggestions to user before ticket creation
    
    Scoring model:
    - 40% title similarity
    - 40% description similarity  
    - 15% module match
    - 5% time proximity
    
    Thresholds:
    - Score >= 0.85 with TODO/IN_PROGRESS status: Blocks creation
    - Score >= 0.75: Shows as suggestion
    - Score < 0.75: Allows creation without suggestions
    """
    # Get tenant_id from user's membership
    membership = db.query(Membership).filter(
        Membership.user_id == user.id
    ).first()
    
    if not membership and not user.superadmin:
        raise HTTPException(
            status_code=403,
            detail="User must belong to a tenant to check for duplicates"
        )
    
    tenant_id = membership.tenant_id if membership else None
    
    if user.superadmin and not tenant_id:
        raise HTTPException(
            status_code=400,
            detail="Super Admin must specify tenant context"
        )
    
    # Create a TicketCreate object for the deduplication service
    ticket_data = TicketCreate(
        title=request_data.title,
        description=request_data.description,
        priority=request_data.priority,
        module_reference=request_data.module_reference
    )
    
    dedup_service = DeduplicationService(db)
    result = dedup_service.check_duplicate_enhanced(
        ticket_data=ticket_data,
        tenant_id=tenant_id,
        user_id=user.id
    )
    
    return DuplicateSuggestionsResponse(
        suggestions=result.suggestions,
        has_blocking_duplicate=result.has_blocking_duplicate,
        blocking_duplicate=result.blocking_duplicate,
        allow_creation=result.allow_creation,
        message=result.message
    )


@router.post("/tickets/preview", response_model=TicketPreviewResponse)
def preview_ticket(
    preview_data: TicketPreviewRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Validate and preview ticket before creation.
    
    - Returns formatted preview data
    - Lists validation errors if any
    - Does not create the ticket
    """
    preview_service = TicketPreviewService(db)
    return preview_service.preview_ticket(preview_data)


@router.get("/tickets/board", response_model=BoardResponse)
def get_board_data(
    priority: Optional[str] = Query(None, description="Filter by priority"),
    assigned_to: Optional[str] = Query(None, description="Filter by assignee ID"),
    module: Optional[str] = Query(None, description="Filter by source module"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user_with_context)
):
    """
    Get Kanban board data with tickets grouped by status.
    
    Returns tickets organized into columns (To Do, In Progress, Resolved, Closed).
    Access is role-based:
    - Super Admin: All tickets across all tenants (unless impersonating)
    - Admin: All tickets within their tenant
    - User: Only tickets they created
    - Impersonating Super Admin: Only tickets within the impersonated tenant
    """
    board_service = BoardService(db)
    
    # Determine role-based access with impersonation context
    is_superadmin = user.superadmin
    tenant_id = None
    user_id = None
    
    # Handle impersonation context
    is_impersonating = getattr(user, 'is_impersonating', False) or bool(getattr(user, 'impersonated_by', None))
    
    if is_impersonating:
        # User is impersonating - treat as tenant admin for the impersonated tenant
        is_superadmin = False
        tenant_id = getattr(user, 'token_tenant_id', None)
    elif not is_superadmin:
        # Regular user - check membership
        membership = db.query(Membership).filter(
            Membership.user_id == user.id
        ).first()
        
        if membership:
            if membership.role == RoleEnum.ADMIN:
                tenant_id = membership.tenant_id
            else:
                user_id = user.id
        else:
            user_id = user.id
    
    return board_service.get_board_data(
        tenant_id=tenant_id,
        user_id=user_id,
        is_superadmin=is_superadmin,
        priority=priority,
        assigned_to=assigned_to,
        module=module
    )


@router.get("/tickets/stats", response_model=DashboardStatsResponse)
def get_dashboard_stats(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user_with_context)
):
    """Get dashboard statistics for priority, status, and category distribution.
    
    Returns aggregated ticket counts grouped by:
    - Priority (LOW, MEDIUM, HIGH, CRITICAL)
    - Status (OPEN, IN_PROGRESS, COMPLETED)
    - Category (based on module_reference)
    
    Access is role-based:
    - Super Admin: All tickets in tenant (or all tenants if not impersonating)
    - Regular User: Only tickets they created
    """
    board_service = BoardService(db)
    
    is_superadmin = user.superadmin
    tenant_id = user.tenant_id if hasattr(user, 'tenant_id') and user.tenant_id else None
    
    if is_superadmin:
        if hasattr(user, 'impersonating_tenant_id') and user.impersonating_tenant_id:
            tenant_id = user.impersonating_tenant_id
            user_id = None
        else:
            tenant_id = None
            user_id = None
    else:
        user_id = user.id
    
    stats = board_service.get_dashboard_stats(
        tenant_id=tenant_id,
        user_id=user_id,
        is_superadmin=is_superadmin
    )
    
    return DashboardStatsResponse(**stats)


@router.get("/tickets/closed", response_model=ResolvedTicketsResponse)
def get_closed_tickets(
    tenant_id: Optional[str] = Query(None, description="Filter by tenant ID"),
    priority: Optional[str] = Query(None, description="Filter by priority"),
    assigned_to: Optional[str] = Query(None, description="Filter by assignee ID"),
    module: Optional[str] = Query(None, description="Filter by source module"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(20, ge=1, le=100, description="Items per page"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Get closed tickets (Super Admin only).
    
    Returns tickets with status_category = CLOSED that are hidden from the main Kanban board.
    Provides filtering, search, and pagination for closed ticket management.
    """
    if not user.superadmin:
        raise HTTPException(status_code=403, detail="Only Super Admins can view closed tickets")
    
    board_service = BoardService(db)
    result = board_service.get_closed_tickets(
        tenant_id=tenant_id,
        priority=priority,
        assigned_to=assigned_to,
        module=module,
        page=page,
        page_size=page_size
    )
    
    return ResolvedTicketsResponse(
        tickets=[_ticket_to_response(t) for t in result['tickets']],
        total=result['total'],
        page=page,
        page_size=page_size
    )


@router.get("/tickets", response_model=TicketListResponse)
def list_tickets(
    tenant_id: Optional[str] = Query(None, description="Filter by tenant ID (superadmin only)"),
    status: Optional[StatusEnum] = Query(None, description="Filter by status"),
    priority: Optional[PriorityEnum] = Query(None, description="Filter by priority"),
    module: Optional[ModuleEnum] = Query(None, description="Filter by source module"),
    assigned_to: Optional[str] = Query(None, description="Filter by assignee ID"),
    created_by: Optional[str] = Query(None, description="Filter by creator ID"),
    date_from: Optional[datetime] = Query(None, description="Filter from date"),
    date_to: Optional[datetime] = Query(None, description="Filter to date"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(50, ge=1, le=100, description="Items per page"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user_with_context)
):
    """
    List tickets with filters and pagination.
    
    Access is role-based:
    - Super Admin: All tickets across all tenants (or filtered by tenant_id if provided)
    - Admin: All tickets within their tenant
    - User: Only tickets they created
    - Impersonating Super Admin: Only tickets within the impersonated tenant
    """
    # Handle impersonation context
    is_impersonating = getattr(user, 'is_impersonating', False) or bool(getattr(user, 'impersonated_by', None))
    effective_tenant_id = None
    creator_filter = None
    query = db.query(Ticket)
    
    if is_impersonating:
        # User is impersonating - only show tickets for the impersonated tenant
        effective_tenant_id = getattr(user, 'token_tenant_id', None)
    elif user.superadmin:
        # Super admin can filter by tenant_id if provided
        effective_tenant_id = tenant_id
    else:
        # Regular user - check membership
        membership = db.query(Membership).filter(
            Membership.user_id == user.id
        ).first()
        
        if membership:
            effective_tenant_id = membership.tenant_id
            if membership.role != RoleEnum.ADMIN:
                # Regular user only sees own tickets
                creator_filter = user.id
        else:
            # No membership - only see own tickets
            creator_filter = user.id
    
    ticket_service = TicketService(db)
    tickets, total = ticket_service.get_tickets(
        tenant_id=effective_tenant_id,
        status=status,
        priority=priority,
        module=module,
        assigned_to=assigned_to,
        created_by=created_by or creator_filter,
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size
    )
    
    return TicketListResponse(
        tickets=[_ticket_to_response(t) for t in tickets],
        total=total,
        page=page,
        page_size=page_size
    )


@router.get("/tickets/{ticket_id}", response_model=TicketResponse)
def get_ticket(
    ticket_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Get single ticket detail.
    
    Access is role-based:
    - Super Admin: Any ticket
    - Admin: Tickets in their tenant
    - User: Only tickets they created
    """
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    # Check access permissions
    _check_ticket_access(db, user, ticket)
    
    return _ticket_to_response(ticket)


@router.patch("/tickets/{ticket_id}", response_model=TicketResponse)
def update_ticket(
    ticket_id: str,
    ticket_data: TicketUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Update ticket fields with RBAC enforcement.
    
    - Super Admin: Can edit any ticket including priority
    - Admin: Can edit tickets in their tenant (except priority)
    - User: Can only edit their own tickets (title/description only)
    """
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    # Get membership and determine role
    membership = db.query(Membership).filter(
        Membership.user_id == user.id
    ).first()
    
    tenant_id = membership.tenant_id if membership else ticket.tenant_id
    is_admin = membership.role == RoleEnum.ADMIN if membership else False
    
    ticket_service = TicketService(db)
    updated_ticket = ticket_service.update_ticket(
        ticket_id=ticket_id,
        ticket_data=ticket_data,
        tenant_id=tenant_id,
        user_id=user.id,
        is_superadmin=user.superadmin,
        is_admin=is_admin,
        background_tasks=background_tasks
    )
    
    return _ticket_to_response(updated_ticket)


@router.post("/tickets/{ticket_id}/assign", response_model=TicketResponse)
def assign_ticket(
    ticket_id: str,
    assignee_id: str = Query(..., description="User ID to assign ticket to"),
    background_tasks: BackgroundTasks = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Assign ticket to a user (Super Admin only).
    
    - Creates audit event
    - Sends email notification to assignee
    """
    if not user.superadmin:
        raise HTTPException(
            status_code=403,
            detail="Only Super Admin can assign tickets"
        )
    
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    assignee = db.query(User).filter(User.id == assignee_id).first()
    if not assignee:
        raise HTTPException(status_code=404, detail="Assignee user not found")
    
    ticket_service = TicketService(db)
    updated_ticket = ticket_service.assign_ticket(
        ticket_id=ticket_id,
        assignee_id=assignee_id,
        tenant_id=ticket.tenant_id,
        user_id=user.id,
        background_tasks=background_tasks
    )
    
    return _ticket_to_response(updated_ticket)


@router.post("/tickets/{ticket_id}/status", response_model=TicketResponse)
def change_ticket_status(
    ticket_id: str,
    new_status: StatusEnum = Query(..., description="New status"),
    background_tasks: BackgroundTasks = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Change ticket status (Super Admin only).
    
    - Creates audit event
    - Sends email notification
    """
    if not user.superadmin:
        raise HTTPException(
            status_code=403,
            detail="Only Super Admin can change ticket status"
        )
    
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    ticket_service = TicketService(db)
    updated_ticket = ticket_service.change_status(
        ticket_id=ticket_id,
        new_status=new_status,
        tenant_id=ticket.tenant_id,
        user_id=user.id,
        background_tasks=background_tasks
    )
    
    return _ticket_to_response(updated_ticket)


@router.post("/tickets/{ticket_id}/reopen", response_model=TicketResponse)
def reopen_ticket(
    ticket_id: str,
    background_tasks: BackgroundTasks = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Reopen a closed ticket - DISABLED.
    
    - Reopening closed tickets is no longer allowed
    - This endpoint is disabled to maintain final closure state
    - Use status-based closure instead of reopening
    """
    # Always deny reopening - closed tickets are final
    raise HTTPException(
        status_code=403,
        detail="Closed tickets cannot be reopened. Use status-based closure with appropriate closure reason instead."
    )


@router.post("/tickets/{ticket_id}/close", response_model=TicketResponse)
def close_ticket(
    ticket_id: str,
    close_request: TicketCloseRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Close a ticket with closure details (Super Admin only).
    
    - Sets status to CLOSED
    - Records closure reason and notes
    - Sets closed_by and closed_at timestamps
    - Creates audit event
    - Sends email notification to creator, assignee, and Super Admins
    """
    if not user.superadmin:
        raise HTTPException(status_code=403, detail="Superadmin access required")
    
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    ticket_service = TicketService(db)
    updated_ticket = ticket_service.close_ticket(
        ticket_id=ticket_id,
        close_request=close_request,
        tenant_id=ticket.tenant_id,
        user_id=user.id,
        background_tasks=background_tasks
    )
    
    return _ticket_to_response(updated_ticket)


@router.delete("/tickets/{ticket_id}", response_model=dict)
def delete_ticket(
    ticket_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Delete a ticket (Super Admin only).
    
    - Hard delete with audit logging
    """
    if not user.superadmin:
        raise HTTPException(
            status_code=403,
            detail="Only Super Admin can delete tickets"
        )
    
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    ticket_service = TicketService(db)
    ticket_service.delete_ticket(
        ticket_id=ticket_id,
        tenant_id=ticket.tenant_id,
        user_id=user.id
    )
    
    return {"ok": True, "message": "Ticket deleted successfully"}


@router.patch("/tickets/{ticket_id}/status", response_model=StatusUpdateResponse)
def update_ticket_status(
    ticket_id: str,
    request: StatusUpdateRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Update ticket status via drag-and-drop (Super Admin only).
    
    Args:
        ticket_id: The ticket ID
        request: Status update request
        db: Database session
        user: Current authenticated user
        background_tasks: Background tasks for async operations
        
    Returns:
        StatusUpdateResponse: Updated status information
        
    Raises:
        HTTPException: 403 if not super admin, 404 if ticket not found, 400 if invalid status
    """
    # Only Super Admin can change ticket status
    if not user.superadmin:
        raise HTTPException(
            status_code=403,
            detail="Only Super Admin can change ticket status"
        )
    
    # Check if ticket exists
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    ticket_service = TicketService(db)
    
    try:
        updated_ticket = ticket_service.change_status(
            ticket_id=ticket_id,
            new_status=request.new_status,
            tenant_id=ticket.tenant_id,
            user_id=user.id,
            background_tasks=background_tasks
        )
        
        return StatusUpdateResponse(
            ok=True,
            ticket_id=ticket_id,
            old_status=ticket.status.value.replace('_', ' ').title() if ticket.status else None,
            new_status=request.new_status,
            updated_at=updated_ticket.updated_at,
            message="Status updated successfully"
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/tickets/{ticket_id}/activity", response_model=ActivityTimelineResponse)
def get_ticket_activity(
    ticket_id: str,
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(20, ge=1, le=100, description="Items per page"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Get activity timeline for a ticket.
    
    Returns chronological list of audit events (status changes, assignments,
    comments, attachments, etc.) for the specified ticket.
    
    Access is role-based:
    - Super Admin: Can view activity for any ticket
    - Admin: Can view activity for tickets in their tenant
    - User: Can view activity for tickets they created
    """
    # Verify ticket exists and user has access
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    # Check access permissions
    if not user.superadmin:
        membership = db.query(Membership).filter(
            Membership.user_id == user.id
        ).first()
        
        if membership:
            if membership.role == RoleEnum.ADMIN:
                # Admin can only access tickets in their tenant
                if ticket.tenant_id != membership.tenant_id:
                    raise HTTPException(
                        status_code=403,
                        detail="Access denied: Ticket belongs to different tenant"
                    )
            else:
                # User can only access their own tickets
                if ticket.created_by_user_id != user.id:
                    raise HTTPException(
                        status_code=403,
                        detail="Access denied: You can only view your own tickets"
                    )
        else:
            # No membership - can only access own tickets
            if ticket.created_by_user_id != user.id:
                raise HTTPException(
                    status_code=403,
                    detail="Access denied: You can only view your own tickets"
                )
    
    activity_service = ActivityService(db)
    return activity_service.get_ticket_activity(
        ticket_id=ticket_id,
        page=page,
        page_size=page_size
    )


# ============================================================================
# COMMENT ENDPOINTS
# ============================================================================

@router.get("/tickets/{ticket_id}/comments", response_model=CommentListResponse)
def get_ticket_comments(
    ticket_id: str,
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(20, ge=1, le=100, description="Items per page"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Get comments for a ticket.
    
    Internal comments are only visible to Super Admin.
    """
    # Verify ticket exists and user has access
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    # Check access permissions
    _check_ticket_access(db, user, ticket)
    
    comment_service = CommentService(db)
    comments, total = comment_service.get_comments(
        ticket_id=ticket_id,
        is_superadmin=user.superadmin,
        page=page,
        page_size=page_size
    )
    
    # Format response
    comment_responses = [
        CommentResponse(
            id=c.id,
            ticket_id=c.ticket_id,
            author_id=c.user_id,
            author_name=c.user.full_name if c.user else "Unknown",
            author_avatar=None,
            body=c.comment,
            visibility="internal" if c.is_internal else "user",
            is_deleted=False,
            created_at=c.created_at,
            updated_at=c.updated_at
        )
        for c in comments
    ]
    
    # Calculate pagination info
    total_pages = (total + page_size - 1) // page_size
    has_more = page < total_pages
    
    return CommentListResponse(
        ticket_id=ticket_id,
        comments=comment_responses,
        total_count=total,
        page=page,
        page_size=page_size,
        has_more=has_more
    )


@router.post("/tickets/{ticket_id}/comments", response_model=CommentResponse)
def create_comment(
    ticket_id: str,
    request: CommentCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Add a comment to a ticket.
    
    Internal comments can only be created by Super Admin.
    Sends email notifications.
    """
    # Verify ticket exists and user has access
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    _check_ticket_access(db, user, ticket)
    
    # Only Super Admin can create internal comments
    if request.visibility.value == "internal" and not user.superadmin:
        raise HTTPException(
            status_code=403,
            detail="Only Super Admin can create internal comments"
        )
    
    comment_service = CommentService(db)
    
    try:
        comment = comment_service.create_comment(
            ticket_id=ticket_id,
            user_id=user.id,
            comment_text=request.body,
            visibility=request.visibility.value
        )
        
        # Send email notification (only for user-visible comments)
        if request.visibility.value != "internal":
            notification_service = NotificationService(db)
            background_tasks.add_task(
                notification_service.send_comment_added_email,
                ticket_id=ticket_id,
                comment_id=comment.id,
                tenant_id=ticket.tenant_id,
                commenter_id=user.id
            )
        
        return CommentResponse(
            id=comment.id,
            ticket_id=comment.ticket_id,
            author_id=comment.user_id,
            author_name=user.full_name,
            author_avatar=None,
            body=comment.comment,
            visibility="internal" if comment.is_internal else "user",
            is_deleted=False,
            created_at=comment.created_at,
            updated_at=comment.updated_at
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.patch("/tickets/{ticket_id}/comments/{comment_id}", response_model=CommentResponse)
def update_comment(
    ticket_id: str,
    comment_id: str,
    request: CommentUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Update a comment (author only).
    """
    comment_service = CommentService(db)
    
    try:
        comment = comment_service.update_comment(
            comment_id=comment_id,
            comment_text=request.body,
            user_id=user.id
        )
        
        return CommentResponse(
            id=comment.id,
            ticket_id=comment.ticket_id,
            author_id=comment.user_id,
            author_name=comment.user.full_name if comment.user else "Unknown",
            author_avatar=None,
            body=comment.comment,
            visibility="internal" if comment.is_internal else "user",
            is_deleted=False,
            created_at=comment.created_at,
            updated_at=comment.updated_at
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/tickets/{ticket_id}/comments/{comment_id}", response_model=dict)
def delete_comment(
    ticket_id: str,
    comment_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Delete a comment (author or Super Admin only).
    """
    comment_service = CommentService(db)
    
    try:
        comment_service.delete_comment(
            comment_id=comment_id,
            actor_id=user.id,
            is_superadmin=user.superadmin
        )
        return {"ok": True, "message": "Comment deleted"}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


# ============================================================================
# ATTACHMENT ENDPOINTS
# ============================================================================

@router.get("/tickets/{ticket_id}/attachments", response_model=AttachmentListResponse)
def get_ticket_attachments(
    ticket_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Get all attachments for a ticket.
    """
    # Verify ticket exists and user has access
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    _check_ticket_access(db, user, ticket)
    
    attachment_service = AttachmentService(db)
    attachments = attachment_service.get_attachments(ticket_id)
    
    attachment_responses = [
        AttachmentResponse(
            id=a.id,
            ticket_id=a.ticket_id,
            uploaded_by_id=a.user_id,
            uploaded_by_name=a.user.full_name if a.user else "Unknown",
            filename=a.filename,
            file_size=a.file_size,
            mime_type=a.content_type,
            created_at=a.created_at
        )
        for a in attachments
    ]
    
    return AttachmentListResponse(
        ticket_id=ticket_id,
        attachments=attachment_responses,
        total_count=len(attachment_responses)
    )


@router.post("/tickets/{ticket_id}/attachments", response_model=AttachmentUploadResponse)
async def upload_attachment(
    ticket_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Upload a file attachment to a ticket.
    
    Max file size: 10MB.
    Allowed types: images, PDF, Word, Excel, text, CSV, ZIP, log files.
    """
    # Verify ticket exists and user has access
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    _check_ticket_access(db, user, ticket)
    
    # Read file content
    file_content = await file.read()
    
    attachment_service = AttachmentService(db)
    
    try:
        attachment = attachment_service.upload_file(
            ticket_id=ticket_id,
            user_id=user.id,
            filename=file.filename,
            file_content=file_content,
            content_type=file.content_type or "application/octet-stream"
        )
        
        return AttachmentUploadResponse(
            ok=True,
            attachment=AttachmentResponse(
                id=attachment.id,
                ticket_id=attachment.ticket_id,
                uploaded_by_id=attachment.user_id,
                uploaded_by_name=user.full_name,
                filename=attachment.filename,
                file_size=attachment.file_size,
                mime_type=attachment.content_type,
                created_at=attachment.created_at
            ),
            message="File uploaded successfully"
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/tickets/{ticket_id}/attachments/{attachment_id}/download", response_model=SignedUrlResponse)
def get_attachment_download_url(
    ticket_id: str,
    attachment_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Get a signed download URL for an attachment (expires in 1 hour).
    """
    # Verify ticket exists and user has access
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    _check_ticket_access(db, user, ticket)
    
    attachment_service = AttachmentService(db)
    
    try:
        # Get attachment info for filename
        attachment = db.query(TicketAttachment).filter(
            TicketAttachment.id == attachment_id
        ).first()
        
        if not attachment:
            raise HTTPException(status_code=404, detail="Attachment not found")
        
        # Generate signed URL
        url = attachment_service.generate_signed_url(attachment_id)
        
        # Set expiration time (1 hour from now)
        expires_at = datetime.utcnow() + timedelta(hours=1)
        
        return SignedUrlResponse(
            url=url,
            expires_at=expires_at,
            filename=attachment.filename
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.delete("/tickets/{ticket_id}/attachments/{attachment_id}", response_model=dict)
def delete_attachment(
    ticket_id: str,
    attachment_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Delete an attachment (uploader or Super Admin only).
    """
    attachment_service = AttachmentService(db)
    
    try:
        attachment_service.delete_attachment(
            attachment_id=attachment_id,
            actor_id=user.id,
            is_superadmin=user.superadmin
        )
        return {"ok": True, "message": "Attachment deleted"}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/attachments/{attachment_id}/file")
def download_attachment_file(
    attachment_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """
    Download the actual attachment file.
    
    Returns the file as a downloadable response.
    """
    attachment = db.query(TicketAttachment).filter(
        TicketAttachment.id == attachment_id
    ).first()
    
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")
    
    # Verify ticket access
    ticket = db.query(Ticket).filter(Ticket.id == attachment.ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    _check_ticket_access(db, user, ticket)
    
    if attachment.file_blob:
        return Response(
            content=attachment.file_blob,
            media_type=attachment.content_type,
            headers={"Content-Disposition": f'attachment; filename="{attachment.filename}"'}
        )

    if attachment.file_path:
        if not os.path.isfile(attachment.file_path):
            raise HTTPException(status_code=404, detail="Attachment file not found")
        return FileResponse(
            path=attachment.file_path,
            media_type=attachment.content_type,
            filename=attachment.filename
        )

    raise HTTPException(status_code=404, detail="Attachment content is missing")


# ============================================================================
# ============================================================================
# HELPER FUNCTIONS
# ============================================================================

def _check_ticket_access(db: Session, user: User, ticket: Ticket) -> None:
    """
    Check if user has access to a ticket.
    
    Raises HTTPException if access denied.
    """
    if user.superadmin:
        return
    
    membership = db.query(Membership).filter(
        Membership.user_id == user.id
    ).first()
    
    if membership:
        if membership.role == RoleEnum.ADMIN:
            if ticket.tenant_id != membership.tenant_id:
                raise HTTPException(
                    status_code=403,
                    detail="Access denied: Ticket belongs to different tenant"
                )
        else:
            if ticket.created_by_user_id != user.id:
                raise HTTPException(
                    status_code=403,
                    detail="Access denied: You can only access your own tickets"
                )
    else:
        if ticket.created_by_user_id != user.id:
            raise HTTPException(
                status_code=403,
                detail="Access denied: You can only access your own tickets"
            )
