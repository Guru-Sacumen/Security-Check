"""Access request API endpoints."""
import logging
import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import and_, or_, desc
from sqlalchemy.orm import Session

from admin.domain_service import DomainService
from auth import get_db, get_current_superadmin
from auth.email_service import get_email_service
from auth.rate_limiter import public_rate_limit
from models import User, AccessRequest, AccessRequestStatus
from models.email_history import EmailHistory
from schemas import (
    AccessRequestCreate,
    AccessRequestResponse,
    AccessRequestDecision,
    AccessRequestFilter,
    AccessRequestList,
    EmailHistoryList
)

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post("/access-requests", response_model=AccessRequestResponse, status_code=201)
def create_access_request(
    request_data: AccessRequestCreate,
    request: Request,
    db: Session = Depends(get_db)
):
    """
    Create a new access request for ConnectX platform
    Public endpoint - no authentication required
    """
    public_rate_limit(request, "access-requests")
    
    # Check if email domain is restricted
    from admin.domain_service import DomainService
    is_restricted, restricted_domain = DomainService.is_domain_restricted(db, request_data.email)
    if is_restricted:
        raise HTTPException(
            status_code=400,
            detail=f"Email domain '{restricted_domain.domain}' is restricted. Please use your corporate email address."
        )
    
    # Check if there's already a pending request from this email
    existing_request = db.query(AccessRequest).filter(
        and_(
            AccessRequest.email == request_data.email,
            AccessRequest.status == AccessRequestStatus.PENDING
        )
    ).first()
    
    if existing_request:
        raise HTTPException(
            status_code=400,
            detail="You already have a pending access request. Please wait for approval."
        )
    
    # Check if email, company, or mobile already exists in any access request
    existing_access_request = db.query(AccessRequest).filter(
        or_(
            AccessRequest.email == request_data.email,
            AccessRequest.company_name == request_data.company_name,
            and_(
                AccessRequest.mobile_number.isnot(None),
                request_data.mobile_number is not None,
                AccessRequest.mobile_number == request_data.mobile_number
            )
        ),
        AccessRequest.deleted_at.is_(None)
    ).first()
    
    if existing_access_request:
        if existing_access_request.email == request_data.email:
            raise HTTPException(
                status_code=400,
                detail="An access request with this email has already been submitted for ConnectX."
            )
        elif existing_access_request.company_name == request_data.company_name:
            raise HTTPException(
                status_code=400,
                detail="An access request from this company has already been submitted for ConnectX."
            )
        elif (existing_access_request.mobile_number and request_data.mobile_number and 
              existing_access_request.mobile_number == request_data.mobile_number):
            raise HTTPException(
                status_code=400,
                detail="An access request with this mobile number has already been submitted for ConnectX."
            )
    
    # Check if email exists in users table (already onboarded)
    existing_user = db.query(User).filter(User.email == request_data.email).first()
    if existing_user:
        raise HTTPException(
            status_code=400,
            detail="This email is already registered with ConnectX. Please login to access your account."
        )
    
    # Create new access request
    access_request = AccessRequest(
        id=str(uuid.uuid4()),
        company_name=request_data.company_name,
        customer_name=request_data.customer_name,
        email=request_data.email,
        mobile_number=request_data.mobile_number,
        company_address=request_data.company_address,
        designation=request_data.designation,
        description=request_data.description,
        status=AccessRequestStatus.PENDING,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow()
    )
    
    db.add(access_request)
    db.commit()
    db.refresh(access_request)
    
    return access_request


@router.get("/admin/access-requests", response_model=AccessRequestList)
def get_access_requests(
    page: int = 1,
    per_page: int = 10,
    status: Optional[str] = None,
    search: Optional[str] = None,
    include_deleted: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Get list of access requests with pagination and filtering
    Super Admin only endpoint
    """
    try:
        # Build query
        query = db.query(AccessRequest)
        
        # Filter by deleted status
        if not include_deleted:
            query = query.filter(AccessRequest.deleted_at.is_(None))
        else:
            # When viewing trash, only show deleted records
            query = query.filter(AccessRequest.deleted_at.isnot(None))
        
        # Apply filters
        if status:
            query = query.filter(AccessRequest.status == status)
        
        if search:
            query = query.filter(
                or_(
                    AccessRequest.company_name.ilike(f"%{search}%"),
                    AccessRequest.customer_name.ilike(f"%{search}%"),
                    AccessRequest.email.ilike(f"%{search}%")
                )
            )
        
        # Order by created_at descending (latest first)
        query = query.order_by(desc(AccessRequest.created_at))
        
        # Get total count
        total = query.count()
        
        # Apply pagination
        offset = (page - 1) * per_page
        requests = query.offset(offset).limit(per_page).all()
        
        return AccessRequestList(
            requests=requests,
            total=total,
            page=page,
            per_page=per_page
        )
        
    except Exception as e:
        raise HTTPException(
            status_code=500, 
            detail="Failed to fetch access requests"
        )


@router.get("/admin/access-requests/{request_id}", response_model=AccessRequestResponse)
def get_access_request(
    request_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Get a specific access request by ID
    Super Admin only endpoint
    """
    request = db.query(AccessRequest).filter(AccessRequest.id == request_id).first()
    
    if not request:
        raise HTTPException(status_code=404, detail="Access request not found")
    
    return request


@router.post("/admin/access-requests/{request_id}/decision", response_model=AccessRequestResponse)
def make_access_request_decision(
    request_id: str,
    decision: AccessRequestDecision,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Approve or decline an access request
    Super Admin only endpoint
    """
    # Validate status
    if decision.status.upper() not in [AccessRequestStatus.APPROVED, AccessRequestStatus.DECLINED]:
        raise HTTPException(
            status_code=400,
            detail="Status must be either APPROVED or DECLINED"
        )
    
    # Get the request
    request = db.query(AccessRequest).filter(AccessRequest.id == request_id).first()
    
    if not request:
        raise HTTPException(status_code=404, detail="Access request not found")
    
    if request.status != AccessRequestStatus.PENDING:
        raise HTTPException(
            status_code=400,
            detail="This request has already been processed"
        )
    
    # Update the request
    request.status = decision.status.upper()
    request.approved_by_user_id = current_user.id
    request.approved_at = datetime.utcnow()
    request.approval_note = decision.approval_note
    request.updated_at = datetime.utcnow()
    
    db.commit()
    db.refresh(request)
    
    # Send email notification to requester (only for declined requests)
    try:
        status_text = "approved" if decision.status.upper() == AccessRequestStatus.APPROVED else "declined"
        subject = f"ConnectX Access Request {status_text.title()}"
        
        # Create email body - only send for declined requests
        if decision.status.upper() == AccessRequestStatus.DECLINED:
            body = f"""
Dear {request.customer_name},

Your access request for ConnectX platform has been **DECLINED**.

Company: {request.company_name}
Email: {request.email}
Request Date: {request.created_at.strftime('%Y-%m-%d %H:%M')}

{decision.approval_note or 'Unfortunately, we are unable to approve your request at this time.'}

If you have any questions, please don't hesitate to contact us.

Best regards,
ConnectX Team
            """
            
            # Send the email
            email_service = get_email_service()
            email_service.send_email(
                to_email=request.email,
                subject=subject,
                body=body.strip()
            )
            
            # Store the automatic email in history
            try:
                email_history = EmailHistory(
                    id=str(uuid.uuid4()),
                    access_request_id=request_id,
                    subject=subject,
                    message=body.strip(),
                    sent_at=datetime.utcnow(),
                    sent_by_user_id=current_user.id,
                    email_status="sent",
                    email_type="automatic",
                    recipient_email=request.email,
                    created_at=datetime.utcnow(),
                    updated_at=datetime.utcnow()
                )
                
                db.add(email_history)
                db.commit()
            except Exception as e:
                # If storing fails, log but don't fail the request
                logger.error(f"Failed to store automatic email in history: {e}")
        else:
            # For approved requests, no email is sent here - it will be sent when company is created
            logger.info(f"Access request {request_id} approved - combined email will be sent when company is created")
        
    except Exception as e:
        # Log error but don't fail the request
        logger.error(f"Failed to send email notification: {e}")
    
    return request


@router.post("/admin/access-requests/{request_id}/send-email")
def send_manual_email(
    request_id: str,
    email_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Send manual email to requester and store in history
    Super Admin only endpoint
    """
    request = db.query(AccessRequest).filter(AccessRequest.id == request_id).first()
    
    if not request:
        raise HTTPException(status_code=404, detail="Access request not found")
    
    # Validate required fields
    if not email_data.get('subject') or not email_data.get('message'):
        raise HTTPException(status_code=400, detail="Subject and message are required")
    
    try:
        # Create email body with proper formatting
        body = f"""
Dear {request.customer_name},

{email_data['message']}

---
Company: {request.company_name}
Email: {request.email}

Best regards,
ConnectX Team
        """.strip()
        
        # Send the email
        email_service = get_email_service()
        email_service.send_email(
            to_email=request.email,
            subject=email_data['subject'],
            body=body
        )
        
        # Store email in history
        email_history = EmailHistory(
            id=str(uuid.uuid4()),
            access_request_id=request_id,
            subject=email_data['subject'],
            message=email_data['message'],
            sent_at=datetime.utcnow(),
            sent_by_user_id=current_user.id,
            email_status="sent",
            email_type="manual",
            recipient_email=request.email,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow()
        )
        
        db.add(email_history)
        db.commit()
        
        return {"message": "Email sent successfully and stored in history"}
        
    except Exception as e:
        # If email fails, still store the attempt with failed status
        try:
            email_history = EmailHistory(
                id=str(uuid.uuid4()),
                access_request_id=request_id,
                subject=email_data['subject'],
                message=email_data['message'],
                sent_at=datetime.utcnow(),
                sent_by_user_id=current_user.id,
                email_status="failed",
                recipient_email=request.email,
                created_at=datetime.utcnow(),
                updated_at=datetime.utcnow()
            )
            
            db.add(email_history)
            db.commit()
        except Exception as store_err:
            logger.warning(f"Failed to store email history for access request: {store_err}")
        
        raise HTTPException(
            status_code=500, 
            detail="Failed to send email"
        )


@router.get("/admin/access-requests/{request_id}/email-history", response_model=EmailHistoryList)
def get_email_history(
    request_id: str,
    page: int = 1,
    per_page: int = 7,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Get email history for a specific access request with pagination
    Super Admin only endpoint
    """
    # Verify the access request exists
    request = db.query(AccessRequest).filter(AccessRequest.id == request_id).first()
    
    if not request:
        raise HTTPException(status_code=404, detail="Access request not found")
    
    try:
        # Calculate offset for pagination
        offset = (page - 1) * per_page
        
        # Get email history for this request, ordered by most recent first
        email_history = db.query(EmailHistory).filter(
            EmailHistory.access_request_id == request_id
        ).order_by(EmailHistory.sent_at.desc()).offset(offset).limit(per_page).all()
        
        # Get total count for pagination info
        total_count = db.query(EmailHistory).filter(
            EmailHistory.access_request_id == request_id
        ).count()
        
        return EmailHistoryList(
            emails=email_history,
            total=total_count
        )
        
    except Exception as e:
        raise HTTPException(
            status_code=500, 
            detail="Failed to fetch email history"
        )


@router.post("/admin/access-requests/{request_id}/trash")
def move_to_trash(
    request_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Move an access request to trash (soft delete)
    Super Admin only endpoint
    """
    request = db.query(AccessRequest).filter(AccessRequest.id == request_id).first()
    
    if not request:
        raise HTTPException(status_code=404, detail="Access request not found")
    
    if request.deleted_at:
        raise HTTPException(status_code=400, detail="Request is already in trash")
    
    try:
        request.deleted_at = datetime.utcnow()
        request.updated_at = datetime.utcnow()
        db.commit()
        
        return {"message": "Request moved to trash successfully"}
        
    except Exception as e:
        raise HTTPException(
            status_code=500, 
            detail="Failed to move request to trash"
        )


@router.post("/admin/access-requests/{request_id}/restore")
def restore_request(
    request_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Restore an access request from trash
    Super Admin only endpoint
    """
    request = db.query(AccessRequest).filter(AccessRequest.id == request_id).first()
    
    if not request:
        raise HTTPException(status_code=404, detail="Access request not found")
    
    if not request.deleted_at:
        raise HTTPException(status_code=400, detail="Request is not in trash")
    
    try:
        request.deleted_at = None
        request.updated_at = datetime.utcnow()
        db.commit()
        
        return {"message": "Request restored successfully"}
        
    except Exception as e:
        raise HTTPException(
            status_code=500, 
            detail="Failed to restore request"
        )


@router.delete("/admin/access-requests/{request_id}/permanent")
def permanently_delete_request(
    request_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Permanently delete an access request from database
    Super Admin only endpoint
    """
    request = db.query(AccessRequest).filter(AccessRequest.id == request_id).first()
    
    if not request:
        raise HTTPException(status_code=404, detail="Access request not found")
    
    if not request.deleted_at:
        raise HTTPException(status_code=400, detail="Request must be in trash to be permanently deleted")
    
    try:
        # Delete related email history first
        email_history = db.query(EmailHistory).filter(EmailHistory.access_request_id == request_id).all()
        for email in email_history:
            db.delete(email)
        
        # Delete the request
        db.delete(request)
        db.commit()
        
        return {"message": "Request permanently deleted"}
        
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=500, 
            detail="Failed to permanently delete request"
        )


@router.post("/admin/access-requests/bulk-trash")
def bulk_move_to_trash(
    request_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Move multiple access requests to trash
    Super Admin only endpoint
    """
    request_ids = request_data.get('request_ids', [])
    
    if not request_ids:
        raise HTTPException(status_code=400, detail="No request IDs provided")
    
    try:
        requests = db.query(AccessRequest).filter(
            AccessRequest.id.in_(request_ids),
            AccessRequest.deleted_at.is_(None)
        ).all()
        
        updated_count = 0
        for request in requests:
            request.deleted_at = datetime.utcnow()
            request.updated_at = datetime.utcnow()
            updated_count += 1
        
        db.commit()
        
        return {"message": f"{updated_count} requests moved to trash successfully"}
        
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=500, 
            detail="Failed to move requests to trash"
        )


@router.post("/admin/access-requests/bulk-restore")
def bulk_restore_requests(
    request_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Restore multiple access requests from trash
    Super Admin only endpoint
    """
    request_ids = request_data.get('request_ids', [])
    
    if not request_ids:
        raise HTTPException(status_code=400, detail="No request IDs provided")
    
    try:
        requests = db.query(AccessRequest).filter(
            AccessRequest.id.in_(request_ids),
            AccessRequest.deleted_at.isnot(None)
        ).all()
        
        updated_count = 0
        for request in requests:
            request.deleted_at = None
            request.updated_at = datetime.utcnow()
            updated_count += 1
        
        db.commit()
        
        return {"message": f"{updated_count} requests restored successfully"}
        
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=500, 
            detail="Failed to restore requests"
        )


@router.delete("/admin/access-requests/bulk-permanent")
def bulk_permanently_delete(
    request_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin)
):
    """
    Permanently delete multiple access requests from database
    Super Admin only endpoint
    """
    request_ids = request_data.get('request_ids', [])
    
    if not request_ids:
        raise HTTPException(status_code=400, detail="No request IDs provided")
    
    try:
        # Get requests that are in trash
        requests = db.query(AccessRequest).filter(
            AccessRequest.id.in_(request_ids),
            AccessRequest.deleted_at.isnot(None)
        ).all()
        
        deleted_count = 0
        for request in requests:
            # Delete related email history first
            email_history = db.query(EmailHistory).filter(EmailHistory.access_request_id == request.id).all()
            for email in email_history:
                db.delete(email)
            
            # Delete the request
            db.delete(request)
            deleted_count += 1
        
        db.commit()
        
        return {"message": f"{deleted_count} requests permanently deleted"}
        
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=500, 
            detail="Failed to permanently delete requests"
        )
