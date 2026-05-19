"""Admin module router."""
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from auth import get_current_admin, get_db
from auth.services import AuthService
from auth.email_service import get_email_service
from config import settings
from auth.mfa_service import MFAService
from auth.services import UserService
from google_authenticator.totp_service import TOTPService
from models import (
    Membership, RoleEnum, User, Tenant, Connector, Ticket, TicketComment,
    TicketAttachment, EmailNotification, ConnectorRequest, ConnectorRequestStatus,
    Notification, UserAuthProvider, AuditEvent, Sandbox, SandboxAuditLog,
    SandboxCredentialLink, AccessRequest, PasswordReset
)
from schemas import UserCreateRequest, UserOut, UserPasswordUpdate, AdminPasswordUpdate, UserUpdate, ResendInvitationResponse

logger = logging.getLogger(__name__)


router = APIRouter(prefix="/admin/{tenant_id}", tags=["admin"])


def _user_out(user: User, role: RoleEnum) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        created_at=user.created_at,
        role=role,
        superadmin=user.superadmin,
        auth_provider_enabled=user.auth_provider_enabled,
    )


@router.get("/users")
def list_tenant_users(
    tenant_id: str,
    page: int = Query(1, ge=1, description="Page number (1-based)"),
    size: int = Query(10, ge=1, le=100, description="Number of users per page"),
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """
    Get list of tenant users with pagination.
    
    Args:
        tenant_id: Tenant ID
        page: Page number (1-based, default: 1)
        size: Number of users per page (1-100, default: 10)
        db: Database session
        _admin: Current admin user
    
    Returns:
        Paginated list of users with metadata
    """
    try:
        
        # Calculate skip value for pagination
        skip = (page - 1) * size
        
        # Query total count
        total = (
            db.query(Membership)
            .filter(Membership.tenant_id == tenant_id)
            .count()
        )
        
        # Query paginated results
        memberships = (
            db.query(Membership)
            .filter(Membership.tenant_id == tenant_id)
            .join(User)
            .offset(skip)
            .limit(size)
            .all()
        )
        
        # Convert to response format
        users = [_user_out(m.user, m.role) for m in memberships]
        
        result = {
            "users": users,
            "total": total,
            "page": page,
            "per_page": size,
            "total_pages": (total + size - 1) // size  # Ceiling division
        }
        return result
        
    except Exception as e:
        logger.error(f"Error fetching users: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail="Failed to retrieve users"
        )


@router.get("/admin-users")
def list_tenant_admin_users(
    tenant_id: str,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """
    Get list of tenant admin users only.
    
    Args:
        tenant_id: Tenant ID
        db: Database session
        _admin: Current admin user
    
    Returns:
        List of admin users
    """
    try:    
        # Query admin user results
        memberships = (
            db.query(Membership)
            .filter(Membership.tenant_id == tenant_id, Membership.role == RoleEnum.ADMIN)
            .join(User)
            .all()
        )
        
        # Convert to response format
        admin_users = [_user_out(m.user, m.role) for m in memberships]
        
        return admin_users
        
    except Exception as e:
        logger.error(f"Error fetching admin users: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail="Failed to retrieve admin users"
        )


@router.post("/users", response_model=UserOut, status_code=201)
def create_tenant_user(
    tenant_id: str,
    email: str = Query(...),
    full_name: str = Query(...),
    password: str = Query(""),
    role: RoleEnum = Query(RoleEnum.USER),
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    # Check if tenant exists first
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    
    existing_admin = (
        db.query(Membership)
        .filter(Membership.tenant_id == tenant_id, Membership.role == RoleEnum.ADMIN)
        .first()
    )

    role_to_use = role
    # Allow creation of admin users if explicitly requested
    # Only restrict if trying to create additional admins when one exists and role is not explicitly set to admin
    if existing_admin and role == RoleEnum.USER:
        # This is fine - creating a regular user
        role_to_use = RoleEnum.USER
    elif existing_admin and role == RoleEnum.ADMIN:
        # Allow creating additional admin users if explicitly requested
        role_to_use = RoleEnum.ADMIN
    elif not existing_admin:
        # If no admin exists, make the first user an admin
        role_to_use = RoleEnum.ADMIN

    if db.query(User.id).filter(User.email == email).first():
        raise HTTPException(status_code=400, detail="Email already in use")

    # Auto-generate password if not provided
    generated_password = None
    if not password:
        from auth import generate_secure_password
        generated_password = generate_secure_password()
        password = generated_password

    # Create user using UserService to handle providers properly
    from auth.services import UserService
    user = UserService.create_user(
        db=db,
        email=email,
        full_name=full_name,
        password=password,
        tenant_id=tenant_id,
        role=role_to_use.value,
        enable_multi_provider=True  # This will create only GOOGLE_AUTH_MANUAL
    )
    
    # Get the membership to get the role
    membership = db.query(Membership).filter(
        Membership.user_id == user.id,
        Membership.tenant_id == tenant_id
    ).first()

    # Send user invite email
    try:
        email_service = get_email_service()
        email_sent = email_service.send_user_invite_email(
            to_email=email,
            full_name=full_name,
            temporary_password=password,
            company_name=tenant.name,
            login_url=f"{settings.frontend_url}/login"
        )
        
        if not email_sent:
            # Log warning but don't fail the operation
            logger.warning(f"Failed to send user invite email to {email}")
            
    except Exception as e:
        # Log warning but don't fail the operation
        logger.warning(f"Error sending user invite email: {str(e)}")

    user_out = _user_out(user, RoleEnum(membership.role))
    
    # Include generated password in response for frontend display
    if generated_password:
        user_out.generated_password = generated_password

    return user_out


@router.patch("/users/{user_id}", response_model=dict)
def update_tenant_user(
    tenant_id: str,
    user_id: str,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    try:
        logger.debug(f"Received update request for user {user_id} in tenant {tenant_id}")
        logger.debug(f"Payload: {payload}")
        logger.debug(f"Payload full_name: {payload.full_name}")
        logger.debug(f"Payload role: {payload.role}")
        
        target_user = db.query(User).filter(User.id == user_id).first()
        if not target_user:
            raise HTTPException(status_code=404, detail="User not found")

        membership = (
            db.query(Membership)
            .filter(Membership.tenant_id == tenant_id, Membership.user_id == user_id)
            .first()
        )
        if not membership:
            raise HTTPException(status_code=404, detail="User membership not found")

        if payload.full_name is not None:
            target_user.full_name = payload.full_name
        if payload.role is not None and payload.role != membership.role:
            # Allow role changes for admin users
            logger.info(f"Updating role from {membership.role} to {payload.role} for user {user_id}")
            membership.role = payload.role
            db.flush()  # Ensure the change is tracked before commit

        try:
            db.commit()
            return {"ok": True}
        except Exception as e:
            db.rollback()
            logger.error(f"Database error during user update: {str(e)}", exc_info=True)
            raise HTTPException(status_code=500, detail="Failed to update user")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error during user update: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="An unexpected error occurred")


@router.patch("/password", response_model=dict)
def update_admin_password(
    payload: UserPasswordUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """Update current admin's own password"""
    admin.password_hash = AuthService.hash_password(payload.new_password)
    db.commit()
    db.refresh(admin)
    return {"ok": True}


@router.patch("/users/{user_id}/password", response_model=dict)
def update_user_password(
    tenant_id: str,
    user_id: str,
    payload: AdminPasswordUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    membership = (
        db.query(Membership)
        .filter(Membership.tenant_id == tenant_id, Membership.user_id == user_id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="User membership not found")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.password_hash = AuthService.hash_password(payload.new_password)
    db.commit()
    db.refresh(user)
    return {"ok": True}


@router.get("/company", response_model=dict)
def get_company_details(
    tenant_id: str,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """Get company details for the current admin's tenant"""
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Company not found")
    
    # Get admin user details
    admin_membership = db.query(Membership).filter(
        Membership.tenant_id == tenant_id,
        Membership.role == RoleEnum.ADMIN
    ).first()
    
    admin_user = None
    if admin_membership:
        admin_user = db.query(User).filter(User.id == admin_membership.user_id).first()
    
    # Get connectors for this tenant
    connectors = db.query(Connector).filter(Connector.tenant_id == tenant_id).all()
    
    return {
        "id": tenant.id,
        "name": tenant.name,
        "company_address": tenant.company_address,
        "mobile_number": tenant.mobile_number,
        "designation": tenant.designation,
        "created_at": tenant.created_at,
        "admin_email": admin_user.email if admin_user else None,
        "admin_full_name": admin_user.full_name if admin_user else None,
        "connectors": [{"id": c.id, "name": c.name} for c in connectors]
    }


@router.delete("/users/{user_id}", response_model=dict)
def delete_tenant_user(
    tenant_id: str,
    user_id: str,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """
    Delete a tenant user and all associated data using CASCADE delete.
    """
    try:
        # Verify membership exists and get user info
        membership = (
            db.query(Membership)
            .filter(Membership.tenant_id == tenant_id, Membership.user_id == user_id)
            .first()
        )
        if not membership:
            raise HTTPException(status_code=404, detail="User membership not found")

        if membership.role == RoleEnum.ADMIN and not _admin.superadmin:
            raise HTTPException(status_code=400, detail="Cannot delete company admin")
        
        # Get user info before deletion
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        user_email = user.email
        
        # Delete all related records in proper order to handle foreign key constraints
        
        # 1. Delete membership for this tenant
        db.delete(membership)
        
        # 2. Delete tickets where user is creator, assignee, or closer
        db.query(Ticket).filter(Ticket.created_by_user_id == user_id).delete()
        db.query(Ticket).filter(Ticket.assigned_to_user_id == user_id).delete()
        db.query(Ticket).filter(Ticket.closed_by_user_id == user_id).delete()
        
        # 3. Delete ticket comments and attachments
        db.query(TicketComment).filter(TicketComment.user_id == user_id).delete()
        db.query(TicketAttachment).filter(TicketAttachment.user_id == user_id).delete()
        
        # 4. Delete email notifications
        db.query(EmailNotification).filter(EmailNotification.user_id == user_id).delete()
        
        # 5. Reassign connector requests to tenant admin
        # Get tenant admin
        admin_membership = db.query(Membership).filter(
            Membership.tenant_id == tenant_id,
            Membership.role == RoleEnum.ADMIN
        ).first()
        
        if admin_membership and admin_membership.user_id != user_id:
            admin_id = admin_membership.user_id
            # Reassign requests where this user was the requester
            db.query(ConnectorRequest).filter(
                ConnectorRequest.requested_by_user_id == user_id
            ).update({"requested_by_user_id": admin_id})
            # Reassign requests where this user was the decider
            db.query(ConnectorRequest).filter(
                ConnectorRequest.decided_by_user_id == user_id
            ).update({"decided_by_user_id": admin_id})
        
        # 6. Delete notifications
        db.query(Notification).filter(Notification.actor_user_id == user_id).delete()
        db.query(Notification).filter(Notification.recipient_user_id == user_id).delete()
        
        # 7. Delete audit events where user is the actor
        db.query(AuditEvent).filter(AuditEvent.actor_id == user_id).delete()
        
        # 8. Delete lab-related requests and data
        # Get user's sandbox IDs before deleting them
        user_sandbox_ids = [s.id for s in db.query(Sandbox).filter(Sandbox.requested_by == user_id).all()]
        
        # Delete sandbox credential links for user's sandboxes
        if user_sandbox_ids:
            db.query(SandboxCredentialLink).filter(
                SandboxCredentialLink.sandbox_id.in_(user_sandbox_ids)
            ).delete(synchronize_session=False)
        
        # Delete sandbox audit logs where user is actor
        db.query(SandboxAuditLog).filter(
            SandboxAuditLog.actor_id == user_id
        ).delete(synchronize_session=False)
        
        # Delete sandbox records requested by user
        db.query(Sandbox).filter(
            Sandbox.requested_by == user_id
        ).delete(synchronize_session=False)
        
        # Flush to ensure sandbox deletions are committed before deleting user
        db.flush()
        
        # Delete access requests where user was the approver
        db.query(AccessRequest).filter(
            AccessRequest.approved_by_user_id == user_id
        ).delete(synchronize_session=False)
        
        # 9. Delete password reset tokens
        db.query(PasswordReset).filter(
            PasswordReset.user_id == user_id
        ).delete(synchronize_session=False)
        
        # 10. Delete user auth provider records
        db.query(UserAuthProvider).filter(
            UserAuthProvider.user_id == user_id
        ).delete(synchronize_session=False)
        
        # 11. Finally delete the user
        db.delete(user)
        
        db.commit()
        
        return {"ok": True, "message": f"User '{user_email}' and all associated data deleted successfully"}
        
    except Exception as e:
        db.rollback()
        logger.error(f"Error deleting user: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to delete user")


@router.get("/connectors", response_model=list[dict])
def get_admin_connectors(
    tenant_id: str,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """Get connectors for admin management"""
    connectors = (
        db.query(Connector)
        .filter(Connector.tenant_id == tenant_id)
        .all()
    )
    return [
        {
            "id": connector.id,
            "name": connector.name,
            "category": connector.category,
            "type": connector.type,
            "logo_url": connector.logo_url,
            "external_url": connector.external_url,
            "created_at": connector.created_at
        }
        for connector in connectors
    ]


@router.get("/connector-requests", response_model=list[dict])
def get_connector_requests(
    tenant_id: str,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """Get connector requests for admin management"""
    requests = (
        db.query(ConnectorRequest)
        .filter(ConnectorRequest.tenant_id == tenant_id)
        .all()
    )
    return [
        {
            "id": request.id,
            "connector_id": request.connector_id,
            "connector_name": request.connector_name,
            "connector_type": request.connector_type,
            "status": request.status,
            "requested_by_user_id": request.requested_by_user_id,
            "request_comment": request.request_comment,
            "created_at": request.created_at
        }
        for request in requests
    ]


@router.post("/users/{user_id}/reset-2fa", response_model=dict)
def reset_user_2fa(
    tenant_id: str,
    user_id: str,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """Reset 2FA for a user - disables Google Authenticator and requires user to set it up again"""
    membership = (
        db.query(Membership)
        .filter(Membership.tenant_id == tenant_id, Membership.user_id == user_id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="User membership not found")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Use MFAService to reset MFA (keeps MFA enabled for re-setup)
    MFAService.reset_mfa(db, user)
    
    return {"ok": True, "message": "2FA reset successfully. User will need to set up Google Authenticator again."}


@router.post("/users/{user_id}/resend-invitation", response_model=ResendInvitationResponse)
def resend_invitation(
    tenant_id: str,
    user_id: str,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    """
    Resend invitation email to a user with a new temporary password
    """
    # Verify user membership exists in the tenant
    membership = (
        db.query(Membership)
        .filter(Membership.tenant_id == tenant_id, Membership.user_id == user_id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="User membership not found")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    try:
        # Generate new secure password
        from auth import generate_secure_password
        new_password = generate_secure_password()
        
        # Update user password hash
        user.password_hash = AuthService.hash_password(new_password)
        
        # Send invitation email
        email_service = get_email_service()
        email_sent = email_service.send_invitation_email(
            to_email=user.email,
            temporary_password=new_password,
            login_url=f"{settings.frontend_url}/login"
        )
        
        if not email_sent:
            raise HTTPException(status_code=500, detail="Failed to send invitation email")
        
        # Commit database changes
        db.commit()
        
        return ResendInvitationResponse(
            success=True,
            message="Invitation email successfully sent"
        )
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error resending invitation to {user.email if 'user' in locals() else 'unknown'}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to resend invitation")
