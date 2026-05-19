"""Superadmin routes for ConnectX administration."""
import logging
import traceback
import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response, Request, Query
from sqlalchemy.orm import Session

from admin.domain_service import DomainService
from entity_cache import get_tenant_with_cache, invalidate_tenant_cache
from auth import (
    get_current_superadmin,
    get_db,
    get_current_user_with_context,
    get_current_admin,
    get_current_superadmin_with_role,
    require_super_admin_or_admin,
    require_super_admin_only,
    require_any_super_admin,
)
from auth.services import AuthService
from auth.email_service import get_email_service
from config import settings
from auth.jwt_handler import (
    create_access_token,
    set_auth_cookies,
    clear_auth_cookies,
    create_refresh_token,
    get_refresh_token_expiry,
    get_token_from_cookie,
    decode_token,
    should_use_secure_cookies,
)
from models import (
    Membership,
    RoleEnum,
    Tenant,
    User,
    Ticket,
    TicketSequence,
    TicketComment,
    TicketAttachment,
    EmailNotification,
    ConnectorRequest,
    Notification,
    UserAuthProvider,
    Connector,
    AuditEvent,
    PasswordReset,
    RefreshToken,
    Sandbox,
    SandboxAuditLog,
    SandboxCredentialLink,
    TenantModuleVisibility,
    DEFAULT_VISIBLE_MODULES,
    AVAILABLE_MODULES,
    TenantProductMapping,
    TestExecution,
    EndpointHealthSnapshot,
    System,
    EmailHistory,
    TenantConnectorAsset,
    SuperAdminRole,
    SuperAdminRoleEnum,
)
from models.access_request import AccessRequest
from models.connector import Connector as ConnectorModel
from schemas import CompanyAdminCreate, CompanyCreate, TenantUpdate, UserOut
from schemas.super_admin_role import (
    SuperAdminUserCreate,
    SuperAdminUserUpdate,
    SuperAdminUser,
    UserManagementResponse,
    RolePermission,
    RolePermissionsResponse,
)

logger = logging.getLogger(__name__)


router = APIRouter(prefix="/superadmin", tags=["superadmin"])


@router.get("/modules/available")
def get_available_modules(
    _super: User = Depends(get_current_superadmin),
):
    """
    Get list of available modules that can be assigned to tenants.
    
    Only superadmins can access this endpoint.
    
    Returns:
        List of available modules with their details
    """
    return {
        "modules": AVAILABLE_MODULES,
        "default_modules": DEFAULT_VISIBLE_MODULES
    }


def _user_out(user: User, role: RoleEnum) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        created_at=user.created_at,
        role=role,
        superadmin=user.superadmin,
        auth_provider_enabled=user.auth_provider_enabled,
        tenant_id=user.tenant_id,
    )


@router.get("/companies")
def list_companies(
    page: int = Query(1, ge=1, description="Page number (1-based)"),
    size: int = Query(10, ge=1, le=100, description="Number of companies per page"),
    db: Session = Depends(get_db),
    _super: User = Depends(get_current_superadmin),
):
    """
    Get list of all companies with pagination.

    Only superadmins can view all companies.

    Args:
        page: Page number (1-based, default: 1)
        size: Number of companies per page (1-100, default: 10)
        db: Database session
        _super: Current superadmin user

    Returns:
        Paginated list of companies with metadata
    """
    try:
        # Calculate skip value for pagination
        skip = (page - 1) * size

        # Query total count
        total = db.query(Tenant).count()

        # Query paginated results sorted by created_at (latest to oldest)
        tenants = db.query(Tenant).order_by(Tenant.created_at.desc()).offset(skip).limit(size).all()

        # Convert to response format and cache each tenant
        companies = []
        for tenant in tenants:
            # Cache this tenant for future use
            get_tenant_with_cache(db, tenant.id)

            companies.append({
                "id": tenant.id,
                "name": tenant.name,
                "created_at": tenant.created_at
            })

        result = {
            "companies": companies,
            "total": total,
            "page": page,
            "per_page": size,
            "total_pages": (total + size - 1) // size  # Ceiling division
        }
        return result
    except Exception as e:
        logger.error(f"Error fetching companies: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail="Failed to retrieve companies"
        )


@router.get("/total-companies")
def get_total_companies(
    db: Session = Depends(get_db),
    _super: User = Depends(get_current_superadmin),
):
    """
    Get total number of companies.
    
    Only superadmins can access this endpoint.
    
    Args:
        db: Database session
        _super: Current superadmin user
    
    Returns:
        Total number of companies
    """
    try:
        
        # Query total count of companies
        total = db.query(Tenant).count()
        
        result = {
            "total_companies": total
        }
        return result
        
    except Exception as e:
        logger.error(f"Error fetching total companies: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail="Failed to retrieve total companies"
        )


@router.get("/companies/{tenant_id}", response_model=dict)
def get_company_details(
    tenant_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_admin),
):
    """Get company details for a specific tenant (superadmin or admin of that tenant)"""
    logger.info(f"=== ENDPOINT UPDATED === User {user.email} (superadmin: {user.superadmin}) fetching company details for tenant_id: {tenant_id}")
    
    # User is already validated by get_current_admin dependency
    # If user is not superadmin, get_current_admin already verified they are admin of this tenant
    if not user.superadmin:
        logger.info(f"User {user.email} confirmed as admin of tenant {tenant_id}")
    else:
        logger.info(f"User {user.email} is superadmin, allowing access")
    
    # Try to get from cache first
    tenant_data = get_tenant_with_cache(db, tenant_id)
    if tenant_data:
        logger.info(f"Found tenant in cache: {tenant_data['name']}")
        tenant = type('Tenant', (), tenant_data)()  # Create object from dict
    else:
        logger.info(f"Tenant not in cache, querying database")
        tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if not tenant:
            logger.error(f"Tenant not found: {tenant_id}")
            raise HTTPException(
                status_code=404, 
                detail={
                    "error": "company_not_found",
                    "message": "Company not found or has been deleted",
                    "tenant_id": tenant_id
                }
            )
        logger.info(f"Found tenant: {tenant.name}")
    
    # Get admin user details
    admin_membership = db.query(Membership).filter(
        Membership.tenant_id == tenant_id,
        Membership.role == RoleEnum.ADMIN
    ).first()
    
    admin_user = None
    if admin_membership:
        admin_user = db.query(User).filter(User.id == admin_membership.user_id).first()
        logger.info(f"Found admin user: {admin_user.email if admin_user else 'None'}")
    
    # Get connectors for this tenant
    connectors = db.query(Connector).filter(Connector.tenant_id == tenant_id).all()
    logger.info(f"Found {len(connectors)} connectors")
    
    # Get module visibility for this tenant
    module_visibility = db.query(TenantModuleVisibility).filter(
        TenantModuleVisibility.tenant_id == tenant_id
    ).first()
    
    visible_modules = module_visibility.visible_modules if module_visibility else DEFAULT_VISIBLE_MODULES
    
    result = {
        "id": tenant.id,
        "name": tenant.name,
        "company_address": tenant.company_address,
        "mobile_number": tenant.mobile_number,
        "designation": tenant.designation,
        "created_at": tenant.created_at,
        "admin_email": admin_user.email if admin_user else None,
        "admin_full_name": admin_user.full_name if admin_user else None,
        "connectors": [{"id": c.id, "name": c.name} for c in connectors],
        "visible_modules": visible_modules
    }
    
    logger.info(f"Returning company details for: {result['name']}")
    return result


@router.patch("/companies/{tenant_id}", response_model=dict)
def update_company_details(
    tenant_id: str,
    payload: dict,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_admin),
):
    """Update company details for a specific tenant (superadmin or admin of that tenant)"""
    logger.info(f"=== UPDATE ENDPOINT === User {user.email} (superadmin: {user.superadmin}) updating company details for tenant_id: {tenant_id}")
    
    # User is already validated by get_current_admin dependency
    # If user is not superadmin, get_current_admin already verified they are admin of this tenant
    if not user.superadmin:
        logger.info(f"User {user.email} confirmed as admin of tenant {tenant_id}")
    else:
        logger.info(f"User {user.email} is superadmin, allowing access")
    
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        logger.error(f"Tenant not found: {tenant_id}")
        raise HTTPException(status_code=404, detail="Company not found")
    
    logger.info(f"Found tenant: {tenant.name}")
    
    # Invalidate cache before updating
    invalidate_tenant_cache(tenant_id)
    
    # Update tenant fields if provided
    if "name" in payload and payload["name"]:
        # Check if the new name already exists for another tenant
        existing_tenant = db.query(Tenant).filter(
            Tenant.name == payload["name"],
            Tenant.id != tenant_id
        ).first()
        
        if existing_tenant:
            logger.error(f"Company name '{payload['name']}' already exists for tenant {existing_tenant.id}")
            raise HTTPException(
                status_code=400, 
                detail=f"Company name '{payload['name']}' already exists. Please choose a different name."
            )
        
        tenant.name = payload["name"]
        logger.info(f"Updated name to: {payload['name']}")
    if "company_address" in payload:
        tenant.company_address = payload["company_address"]
        logger.info(f"Updated company_address")
    if "mobile_number" in payload:
        tenant.mobile_number = payload["mobile_number"]
        logger.info(f"Updated mobile_number")
    if "designation" in payload:
        tenant.designation = payload["designation"]
        logger.info(f"Updated designation")
    
    # Update admin email if provided
    if "admin_email" in payload and payload["admin_email"]:
        # Get admin user for this tenant
        admin_membership = db.query(Membership).filter(
            Membership.tenant_id == tenant_id,
            Membership.role == RoleEnum.ADMIN
        ).first()
        
        if not admin_membership:
            logger.error(f"No admin found for tenant {tenant_id}")
            raise HTTPException(status_code=404, detail="No admin found for this tenant")
        
        admin_user = db.query(User).filter(User.id == admin_membership.user_id).first()
        if not admin_user:
            logger.error(f"Admin user not found for tenant {tenant_id}")
            raise HTTPException(status_code=404, detail="Admin user not found")
        
        # Check if the new email already exists for another user
        existing_user = db.query(User).filter(
            User.email == payload["admin_email"],
            User.id != admin_user.id
        ).first()
        
        if existing_user:
            logger.error(f"Email '{payload['admin_email']}' already exists for user {existing_user.id}")
            raise HTTPException(
                status_code=400, 
                detail=f"Email '{payload['admin_email']}' is already taken. Please choose a different email."
            )
        
        admin_user.email = payload["admin_email"]
        logger.info(f"Updated admin email to: {payload['admin_email']}")
    
    # Update admin full name if provided
    if "admin_full_name" in payload and payload["admin_full_name"]:
        # Get admin user for this tenant (if not already retrieved)
        if not admin_user:
            admin_membership = db.query(Membership).filter(
                Membership.tenant_id == tenant_id,
                Membership.role == RoleEnum.ADMIN
            ).first()
            
            if not admin_membership:
                logger.error(f"No admin found for tenant {tenant_id}")
                raise HTTPException(status_code=404, detail="No admin found for this tenant")
            
            admin_user = db.query(User).filter(User.id == admin_membership.user_id).first()
            if not admin_user:
                logger.error(f"Admin user not found for tenant {tenant_id}")
                raise HTTPException(status_code=404, detail="Admin user not found")
        
        admin_user.full_name = payload["admin_full_name"]
        logger.info(f"Updated admin full name to: {payload['admin_full_name']}")
    
    # Update admin password if provided
    if "admin_password" in payload and payload["admin_password"]:
        # Get admin user for this tenant (if not already retrieved)
        if not admin_user:
            admin_membership = db.query(Membership).filter(
                Membership.tenant_id == tenant_id,
                Membership.role == RoleEnum.ADMIN
            ).first()
            
            if not admin_membership:
                logger.error(f"No admin found for tenant {tenant_id}")
                raise HTTPException(status_code=404, detail="No admin found for this tenant")
            
            admin_user = db.query(User).filter(User.id == admin_membership.user_id).first()
            if not admin_user:
                logger.error(f"Admin user not found for tenant {tenant_id}")
                raise HTTPException(status_code=404, detail="Admin user not found")
        
        from auth import hash_password
        admin_user.password_hash = hash_password(payload["admin_password"])
        logger.info(f"Updated admin password")
    
    # Update module visibility if provided
    if "visible_modules" in payload:
        module_visibility = db.query(TenantModuleVisibility).filter(
            TenantModuleVisibility.tenant_id == tenant_id
        ).first()
        
        if module_visibility:
            # Update existing record
            module_visibility.visible_modules = payload["visible_modules"]
            logger.info(f"Updated visible_modules to: {payload['visible_modules']}")
        else:
            # Create new record if it doesn't exist
            module_visibility = TenantModuleVisibility(
                id=str(uuid.uuid4()),
                tenant_id=tenant_id,
                visible_modules=payload["visible_modules"]
            )
            db.add(module_visibility)
            logger.info(f"Created new module visibility with modules: {payload['visible_modules']}")
    
    db.commit()
    db.refresh(tenant)
    logger.info(f"Successfully updated tenant {tenant_id}")
    
    # Get admin user details
    admin_membership = db.query(Membership).filter(
        Membership.tenant_id == tenant_id,
        Membership.role == RoleEnum.ADMIN
    ).first()
    
    admin_user = None
    if admin_membership:
        admin_user = db.query(User).filter(User.id == admin_membership.user_id).first()
    
    # Get module visibility for this tenant
    module_visibility = db.query(TenantModuleVisibility).filter(
        TenantModuleVisibility.tenant_id == tenant_id
    ).first()
    
    visible_modules = module_visibility.visible_modules if module_visibility else DEFAULT_VISIBLE_MODULES
    
    result = {
        "id": tenant.id,
        "name": tenant.name,
        "company_address": tenant.company_address,
        "mobile_number": tenant.mobile_number,
        "designation": tenant.designation,
        "created_at": tenant.created_at,
        "admin_email": admin_user.email if admin_user else None,
        "admin_full_name": admin_user.full_name if admin_user else None,
        "connectors": [],
        "visible_modules": visible_modules
    }
    
    logger.info(f"Returning updated company details for: {result['name']}")
    return result




@router.post("/companies", response_model=dict, status_code=201)
def create_company(
    payload: CompanyCreate,
    access_request_id: Optional[str] = None,
    db: Session = Depends(get_db),
    _super: User = Depends(get_current_superadmin),
):
    if db.query(Tenant).filter(Tenant.name == payload.name).first():
        raise HTTPException(status_code=400, detail="Tenant name already exists")

    # Check if email domain is restricted - if so, block creation
    is_restricted, restricted_domain = DomainService.is_domain_restricted(db, payload.admin_email)
    if is_restricted:
        logger.warning(f"Attempted to create company with restricted email domain: {restricted_domain.domain}")
        raise HTTPException(
            status_code=400, 
            detail={
                "error": "domain_restricted",
                "message": f"Email domain '{restricted_domain.domain}' is restricted. Please use your corporate email address.",
                "domain": restricted_domain.domain
            }
        )

    tenant = Tenant(
        id=str(uuid.uuid4()), 
        name=payload.name,
        company_address=payload.company_address,
        mobile_number=payload.mobile_number,
        designation=payload.designation
    )
    db.add(tenant)
    db.flush()

    # Auto-generate password if not provided
    admin_password = payload.admin_password
    generated_password = None
    
    if not admin_password:
        from auth import generate_secure_password
        generated_password = generate_secure_password()
        admin_password = generated_password

    try:
        from auth import create_user_with_membership
        user, _membership = create_user_with_membership(
            db=db,
            email=payload.admin_email,
            full_name=payload.admin_full_name,
            password=admin_password,
            tenant_id=tenant.id,
            role=RoleEnum.ADMIN,
        )
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Invalid request") from exc

    # Handle access request linking if created from access request
    access_request = None
    include_approval = False
    if access_request_id:
        access_request = db.query(AccessRequest).filter(AccessRequest.id == access_request_id).first()
        if access_request:
            # Link the access request to the created tenant
            access_request.tenant_id = tenant.id
            access_request.status = 'APPROVED'
            access_request.approved_at = datetime.utcnow()
            access_request.approved_by_user_id = _super.id
            access_request.updated_at = datetime.utcnow()
            logger.info(f"Linked and approved access request {access_request_id} to tenant {tenant.id}")
            
            # Include approval message since we're approving the request
            include_approval = True

    try:
        email_service = get_email_service()
        
        email_sent = email_service.send_admin_invite_email(
            to_email=payload.admin_email,
            full_name=payload.admin_full_name,
            temporary_password=admin_password,
            company_name=payload.name,
            login_url=f"{settings.frontend_url}/login",
            include_approval=include_approval
        )
        
        
        if not email_sent:
            # Log warning but don't fail the operation
            logger.warning(f"Failed to send admin invite email to {payload.admin_email}")
        else:
            logger.info(f"Admin invite email sent to {payload.admin_email}")
            
    except Exception as e:
        # Log warning but don't fail the operation
        traceback.print_exc()

    # Create module visibility record for the tenant
    visible_modules = payload.visible_modules if payload.visible_modules is not None else DEFAULT_VISIBLE_MODULES

    module_visibility = TenantModuleVisibility(
        id=str(uuid.uuid4()),
        tenant_id=tenant.id,
        visible_modules=visible_modules
    )
    db.add(module_visibility)
    db.commit()  # Commit the module visibility record

    response_data = {"tenant_id": tenant.id, "admin_id": user.id}
    
    # Include generated password in response for frontend display
    if generated_password:
        response_data["generated_password"] = generated_password

    return response_data


@router.post("/companies/{tenant_id}/admin", response_model=UserOut, status_code=201)
def add_company_admin(
    tenant_id: str,
    payload: CompanyAdminCreate,
    db: Session = Depends(get_db),
    _super: User = Depends(get_current_superadmin),
):
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    # Multiple admins allowed per tenant - removing restriction

    try:
        from auth import create_user_with_membership
        user, membership = create_user_with_membership(
            db=db,
            email=payload.email,
            full_name=payload.full_name,
            password=payload.password,
            tenant_id=tenant_id,
            role=RoleEnum.ADMIN,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid request") from exc

    return _user_out(user, membership.role)


@router.get("/all-users", response_model=list[UserOut])
def list_all_users(
    db: Session = Depends(get_db),
    _super: User = Depends(get_current_superadmin),
):
    result: list[UserOut] = []
    users = db.query(User).all()
    for user in users:
        if user.superadmin:
            role = RoleEnum.SUPER_ADMIN
        else:
            membership = db.query(Membership).filter(Membership.user_id == user.id).first()
            role = membership.role if membership else RoleEnum.USER
        result.append(_user_out(user, role))
    return result


@router.delete("/companies/{tenant_id}/admin", response_model=dict)
def remove_company_admin(
    tenant_id: str,
    db: Session = Depends(get_db),
    _super: User = Depends(get_current_superadmin),
):
    membership = (
        db.query(Membership)
        .filter(Membership.tenant_id == tenant_id, Membership.role == RoleEnum.ADMIN)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Tenant has no admin")

    user_id = membership.user_id
    db.delete(membership)
    if db.query(Membership).filter(Membership.user_id == user_id).count() == 0:
        db.query(User).filter(User.id == user_id).delete()
    db.commit()
    return {"ok": True}


@router.delete("/companies/{tenant_id}", response_model=dict)
def delete_company(
    tenant_id: str,
    db: Session = Depends(get_db),
    _super: User = Depends(get_current_superadmin),
):
    """
    Delete a company and all its associated data using CASCADE delete.
    """
    try:
        # Invalidate cache before deletion
        invalidate_tenant_cache(tenant_id)
        
        # Verify tenant exists and get info before deletion
        tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if not tenant:
            raise HTTPException(status_code=404, detail="Company not found")
        
        # Store tenant name for response message
        tenant_name = tenant.name
        
        # Delete all related records in proper order to handle foreign key constraints
        
        # 1. Get all users for this tenant
        users = db.query(User).filter(User.tenant_id == tenant_id).all()
        user_ids = [user.id for user in users]
        
        # 2. Delete all memberships for this tenant
        db.query(Membership).filter(Membership.tenant_id == tenant_id).delete()
        
        # 3. Delete all audit events for this tenant
        db.query(AuditEvent).filter(AuditEvent.tenant_id == tenant_id).delete()
        
        # 4. Delete all tickets, comments, and attachments for this tenant
        db.query(Ticket).filter(Ticket.tenant_id == tenant_id).delete()
        # Note: ticket comments and attachments have CASCADE delete on ticket_id
        
        # 5. Delete email notifications for users in this tenant
        if user_ids:
            db.query(EmailNotification).filter(EmailNotification.user_id.in_(user_ids)).delete()
            
            # 6. Delete connector requests for users in this tenant
            db.query(ConnectorRequest).filter(ConnectorRequest.requested_by_user_id.in_(user_ids)).delete()
            db.query(ConnectorRequest).filter(ConnectorRequest.decided_by_user_id.in_(user_ids)).delete()
            
            # 7. Delete notifications for users in this tenant
            db.query(Notification).filter(Notification.actor_user_id.in_(user_ids)).delete()
            db.query(Notification).filter(Notification.recipient_user_id.in_(user_ids)).delete()
            
            # 8. Delete audit events where users in this tenant are actors
            db.query(AuditEvent).filter(AuditEvent.actor_id.in_(user_ids)).delete()
            
            # 9. Delete user auth provider records
            db.query(UserAuthProvider).filter(UserAuthProvider.user_id.in_(user_ids)).delete()

            # 9a. Delete password resets for users in this tenant
            db.query(PasswordReset).filter(PasswordReset.user_id.in_(user_ids)).delete()

            # 9b. Delete refresh tokens for users in this tenant
            db.query(RefreshToken).filter(RefreshToken.user_id.in_(user_ids)).delete()
            
            # 9c. Delete sandbox credential links for sandboxes created by users in this tenant
            db.query(SandboxCredentialLink).filter(SandboxCredentialLink.sandbox_id.in_(
                db.query(Sandbox.id).filter(Sandbox.requested_by.in_(user_ids))
            )).delete()
            
            # 9d. Delete sandbox audit logs for sandboxes created by users in this tenant
            db.query(SandboxAuditLog).filter(SandboxAuditLog.sandbox_id.in_(
                db.query(Sandbox.id).filter(Sandbox.requested_by.in_(user_ids))
            )).delete()
            
            # 9e. Delete sandboxes for users in this tenant (handle foreign key constraint)
            db.query(Sandbox).filter(Sandbox.requested_by.in_(user_ids)).delete()
            
            # 10. Delete all users for this tenant
            db.query(User).filter(User.tenant_id == tenant_id).delete()
        
        # 6b. Delete all remaining connector requests for this tenant
        db.query(ConnectorRequest).filter(ConnectorRequest.tenant_id == tenant_id).delete()
        
        # 11. Delete all connectors for this tenant
        db.query(Connector).filter(Connector.tenant_id == tenant_id).delete()
        
        # 11a. Delete tenant connector assets for this tenant
        db.query(TenantConnectorAsset).filter(TenantConnectorAsset.tenant_id == tenant_id).delete()
        
        # 12. Delete ticket sequences for this tenant
        db.query(TicketSequence).filter(TicketSequence.tenant_id == tenant_id).delete()
        
        # 13. Delete module visibility for this tenant
        db.query(TenantModuleVisibility).filter(TenantModuleVisibility.tenant_id == tenant_id).delete()
        
        # 13a. Delete sandbox credential links with direct tenant_id reference
        db.query(SandboxCredentialLink).filter(SandboxCredentialLink.tenant_id == tenant_id).delete()
        
        # 14. Delete integration services records for this tenant
        db.query(TenantProductMapping).filter(TenantProductMapping.tenant_id == tenant_id).delete()
        db.query(TestExecution).filter(TestExecution.tenant_id == tenant_id).delete()
        db.query(EndpointHealthSnapshot).filter(EndpointHealthSnapshot.tenant_id == tenant_id).delete()
        
        # 15. Delete system records for this tenant
        db.query(System).filter(System.tenant_id == tenant_id).delete()
        
        # 16. Delete notifications with direct tenant_id reference
        db.query(Notification).filter(Notification.tenant_id == tenant_id).delete()
        
        # 17. Delete access requests for this tenant
        access_requests = db.query(AccessRequest).filter(AccessRequest.tenant_id == tenant_id).all()
        access_request_ids = [ar.id for ar in access_requests]
        if access_request_ids:
            # Delete email history for these access requests first
            db.query(EmailHistory).filter(EmailHistory.access_request_id.in_(access_request_ids)).delete()
        db.query(AccessRequest).filter(AccessRequest.tenant_id == tenant_id).delete()
        
        # 18. Finally delete the tenant
        db.delete(tenant)
        
        db.commit()
        
        return {
            "ok": True,
            "message": f"Company '{tenant_name}' and all associated data deleted successfully",
            "deleted": True,
            "tenant_id": tenant_id
        }
        
    except Exception as e:
        db.rollback()
        logger.error(f"Error deleting company: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to delete company")


@router.post("/impersonate", response_model=dict)
def impersonate_tenant(
    tenant_id: str,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    super_admin: User = Depends(get_current_superadmin),
):
    """
    Switch to tenant context as a super admin.
    Creates a new JWT token with tenant context using an actual admin user from that tenant.
    """
    # Verify tenant exists
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    
    # Find an admin user from this tenant
    admin_membership = db.query(Membership).filter(
        Membership.tenant_id == tenant_id,
        Membership.role == RoleEnum.ADMIN
    ).first()
    
    if not admin_membership:
        raise HTTPException(status_code=404, detail="No admin found for this tenant")
    
    admin_user = db.query(User).filter(User.id == admin_membership.user_id).first()
    if not admin_user:
        raise HTTPException(status_code=404, detail="Admin user not found")
    
    # Create impersonation token with actual admin user's ID as sub
    impersonated_token = create_access_token(
        user_id=admin_user.id,  # Use admin user's ID as sub
        tenant_id=tenant_id,
        role="admin",  # Act as company admin
        impersonated_by=super_admin.id,  # Track who is impersonating
    )
    
    # Create refresh token for the impersonated session and store it
    raw_refresh_token, hashed_refresh_token = create_refresh_token()
    
    # Store refresh token for impersonated admin user
    refresh_token_record = RefreshToken(
        id=str(uuid.uuid4()),
        user_id=admin_user.id,  # Store under impersonated admin user
        token=hashed_refresh_token,
        expires_at=get_refresh_token_expiry(),
    )
    db.add(refresh_token_record)
    db.commit()
    
    # Set cookies with the impersonated token
    from auth.router import _should_use_secure_cookies
    secure_cookies = _should_use_secure_cookies(request)
    set_auth_cookies(response, impersonated_token, raw_refresh_token, secure=secure_cookies)
    
    return {
        "message": f"Switched to tenant: {tenant.name}",
        "tenant_id": tenant_id,
        "tenant_name": tenant.name,
        "role": "admin",
        "is_impersonating": True,
        "impersonated_user_id": admin_user.id,
        "impersonated_email": admin_user.email,
    }


# User Management Endpoints

@router.get("/users", response_model=UserManagementResponse)
def list_super_admin_users(
    page: int = Query(1, ge=1, description="Page number (1-based)"),
    size: int = Query(10, ge=1, le=100, description="Number of users per page"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_super_admin()),
):
    """
    Get list of all Super Admin users with pagination.
    
    Only superadmins can view all Super Admin users.
    
    Args:
        page: Page number (1-based, default: 1)
        size: Number of users per page (1-100, default: 10)
        db: Database session
        current_user: Current superadmin user
    
    Returns:
        Paginated list of Super Admin users with metadata
    """
    try:
        # Check if current user has permission to view users
        current_role = get_current_user_super_admin_role(db, current_user)
        if not current_role:
            raise HTTPException(status_code=403, detail="No Super Admin role assigned")
        
        # Calculate skip value for pagination
        skip = (page - 1) * size
        
        # Query total count
        total = db.query(SuperAdminRole).count()
        
        # Query paginated results
        super_admin_roles = db.query(SuperAdminRole).order_by(
            SuperAdminRole.created_at.desc()
        ).offset(skip).limit(size).all()
        
        # Convert to response format
        users = []
        for role in super_admin_roles:
            user = role.user
            users.append(SuperAdminUser(
                id=user.id,
                email=user.email,
                full_name=user.full_name,
                superadmin=user.superadmin,
                role=role.role,
                created_at=role.created_at,
                updated_at=role.updated_at,
                created_by=role.created_by
            ))
        
        response_data = UserManagementResponse(
            users=users,
            total=total,
            page=page,
            per_page=size,
            total_pages=(total + size - 1) // size
        )
        
        logger.debug(f"Returning users response: total={response_data.total} page={response_data.page}")
        
        return response_data
    except Exception as e:
        logger.error(f"Error fetching super admin users: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail="Failed to retrieve users"
        )


@router.post("/users", response_model=SuperAdminUser, status_code=201)
def create_super_admin_user(
    payload: SuperAdminUserCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin_or_admin()),
):
    """
    Create a new Super Admin user.
    
    Only Super Admin can create Admin/User, Admin can create User only.
    
    Args:
        payload: User creation data
        db: Database session
        current_user: Current superadmin user
    
    Returns:
        Created Super Admin user
    """
    try:
        # Check if current user has permission to create users
        current_role = get_current_user_super_admin_role(db, current_user)
        if not current_role:
            raise HTTPException(status_code=403, detail="No Super Admin role assigned")
        
        # Validate role creation permissions
        if current_role.role == SuperAdminRoleEnum.USER:
            raise HTTPException(status_code=403, detail="Users cannot create other users")
        elif current_role.role == SuperAdminRoleEnum.ADMIN and payload.role != SuperAdminRoleEnum.USER:
            raise HTTPException(status_code=403, detail="Admins can only create User roles, not Admin or Super Admin roles")
        elif payload.role not in [SuperAdminRoleEnum.SUPER_ADMIN, SuperAdminRoleEnum.ADMIN, SuperAdminRoleEnum.USER]:
            raise HTTPException(status_code=400, detail="Invalid role specified")
        
        # Check if email already exists
        existing_user = db.query(User).filter(User.email == payload.email).first()
        if existing_user:
            raise HTTPException(status_code=400, detail="Email already exists")
        
        # Auto-generate password if not provided
        password = payload.password
        if not password:
            # Import here to avoid circular import
            import secrets
            import string
            lowercase = secrets.choice(string.ascii_lowercase)
            uppercase = secrets.choice(string.ascii_uppercase)
            digit = secrets.choice(string.digits)
            special = secrets.choice("!@#$%^&*")
            all_chars = string.ascii_letters + string.digits + "!@#$%^&*"
            remaining_length = 6  # 10 total - 4 required chars
            random_chars = ''.join(secrets.choice(all_chars) for _ in range(remaining_length))
            password_chars = list(lowercase + uppercase + digit + special + random_chars)
            secrets.SystemRandom().shuffle(password_chars)
            password = ''.join(password_chars)
        
        # Create user with superadmin=True
        user = User(
            id=str(uuid.uuid4()),
            email=payload.email,
            full_name=payload.full_name,
            password_hash=AuthService.hash_password(password),
            superadmin=True,
            auth_provider_enabled=False
        )
        db.add(user)
        db.flush()
        
        # Create super admin role
        super_admin_role = SuperAdminRole(
            id=str(uuid.uuid4()),
            user_id=user.id,
            role=payload.role,
            created_by=current_user.id
        )
        db.add(super_admin_role)
        db.commit()
        
        # Send email invitation
        try:
            email_service = get_email_service()
            email_sent = email_service.send_admin_invite_email(
                to_email=payload.email,
                full_name=payload.full_name or payload.email,
                temporary_password=password,
                company_name="ConnectX Super Admin",
                login_url=f"{settings.frontend_url}/login",
                include_approval=False
            )
            if not email_sent:
                logger.warning(f"Failed to send admin invite email to {payload.email}")
        except Exception as e:
            logger.warning(f"Failed to send admin invite email: {str(e)}")
        
        return SuperAdminUser(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            superadmin=user.superadmin,
            role=super_admin_role.role,
            created_at=super_admin_role.created_at,
            updated_at=super_admin_role.updated_at,
            created_by=super_admin_role.created_by
        )
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Invalid request") from exc
    except Exception as e:
        db.rollback()
        logger.error(f"Error creating super admin user: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to create user")


@router.patch("/users/{user_id}", response_model=SuperAdminUser)
def update_super_admin_user(
    user_id: str,
    payload: SuperAdminUserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin_or_admin()),
):
    """
    Update a Super Admin user.
    
    Only Super Admin can update Admin/User, Admin can update User only.
    Users cannot be updated by anyone except Super Admin.
    
    Args:
        user_id: ID of user to update
        payload: User update data
        db: Database session
        current_user: Current superadmin user
    
    Returns:
        Updated Super Admin user
    """
    try:
        # Check if current user has permission to update users
        current_role = get_current_user_super_admin_role(db, current_user)
        if not current_role:
            raise HTTPException(status_code=403, detail="No Super Admin role assigned")
        
        # Get target user and role
        target_user = db.query(User).filter(User.id == user_id).first()
        if not target_user:
            raise HTTPException(status_code=404, detail="User not found")
        
        target_role = db.query(SuperAdminRole).filter(SuperAdminRole.user_id == user_id).first()
        if not target_role:
            raise HTTPException(status_code=404, detail="Super Admin role not found")
        
        # Validate update permissions
        if current_role.role == SuperAdminRoleEnum.USER:
            raise HTTPException(status_code=403, detail="Users cannot update other users")
        elif current_role.role == SuperAdminRoleEnum.ADMIN:
            if target_role.role in [SuperAdminRoleEnum.SUPER_ADMIN, SuperAdminRoleEnum.ADMIN]:
                raise HTTPException(status_code=403, detail="Admins cannot update Super Admin or Admin users")
            elif payload.role and payload.role != SuperAdminRoleEnum.USER:
                raise HTTPException(status_code=403, detail="Admins can only assign User role")
        
        # Update user fields if provided
        if payload.email and payload.email != target_user.email:
            # Check if new email already exists
            existing_user = db.query(User).filter(User.email == payload.email, User.id != user_id).first()
            if existing_user:
                raise HTTPException(status_code=400, detail="Email already exists")
            target_user.email = payload.email
        
        if payload.full_name is not None:
            target_user.full_name = payload.full_name
        
        if payload.password:
            target_user.password_hash = AuthService.hash_password(payload.password)
        
        # Update role if provided and user has permission
        if payload.role and payload.role != target_role.role:
            if current_role.role == SuperAdminRoleEnum.SUPER_ADMIN:
                target_role.role = payload.role
                target_role.updated_at = datetime.utcnow()
            elif current_role.role == SuperAdminRoleEnum.ADMIN and payload.role == SuperAdminRoleEnum.USER:
                target_role.role = payload.role
                target_role.updated_at = datetime.utcnow()
            else:
                raise HTTPException(status_code=403, detail="Insufficient permissions to change role")
        
        db.commit()
        
        return SuperAdminUser(
            id=target_user.id,
            email=target_user.email,
            full_name=target_user.full_name,
            superadmin=target_user.superadmin,
            role=target_role.role,
            created_at=target_role.created_at,
            updated_at=target_role.updated_at,
            created_by=target_role.created_by
        )
    except Exception as e:
        db.rollback()
        logger.error(f"Error updating super admin user: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to update user")


@router.delete("/users/{user_id}", response_model=dict)
def delete_super_admin_user(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin_or_admin()),
):
    """
    Delete a Super Admin user.
    
    Only Super Admin can delete Admin/User, Admin can delete User only.
    Users cannot delete anyone.
    
    Args:
        user_id: ID of user to delete
        db: Database session
        current_user: Current superadmin user
    
    Returns:
        Success message
    """
    try:
        # Check if current user has permission to delete users
        current_role = get_current_user_super_admin_role(db, current_user)
        if not current_role:
            raise HTTPException(status_code=403, detail="No Super Admin role assigned")
        
        # Prevent self-deletion
        if user_id == current_user.id:
            raise HTTPException(status_code=400, detail="Cannot delete your own account")
        
        # Get target user and role
        target_user = db.query(User).filter(User.id == user_id).first()
        if not target_user:
            raise HTTPException(status_code=404, detail="User not found")
        
        target_role = db.query(SuperAdminRole).filter(SuperAdminRole.user_id == user_id).first()
        if not target_role:
            raise HTTPException(status_code=404, detail="Super Admin role not found")
        
        # Validate delete permissions
        if current_role.role == SuperAdminRoleEnum.USER:
            raise HTTPException(status_code=403, detail="Users cannot delete other users")
        elif current_role.role == SuperAdminRoleEnum.ADMIN:
            if target_role.role in [SuperAdminRoleEnum.SUPER_ADMIN, SuperAdminRoleEnum.ADMIN]:
                raise HTTPException(status_code=403, detail="Admins cannot delete Super Admin or Admin users")
        
        
        # Handle connector_requests where this user is the decision maker
        connector_requests = db.query(ConnectorRequest).filter(
            ConnectorRequest.decided_by_user_id == user_id
        ).all()
        
        for request in connector_requests:
            request.decided_by_user_id = None
            request.decided_by_user_name = None
            request.decided_at = None
        
        # Handle connector_requests where this user is the requester
        connector_requests_requested = db.query(ConnectorRequest).filter(
            ConnectorRequest.requested_by_user_id == user_id
        ).all()
        
        for request in connector_requests_requested:
            # Option 1: Delete the requests entirely since the requester no longer exists
            db.delete(request)
            # Option 2: Keep the request but clear the requester reference
            # request.requested_by_user_id = None
            # request.requested_by_user_name = None
        
        # Handle notifications where this user is actor or recipient
        notifications_actor = db.query(Notification).filter(
            Notification.actor_user_id == user_id
        ).all()
        
        for notification in notifications_actor:
            db.delete(notification)
        
        notifications_recipient = db.query(Notification).filter(
            Notification.recipient_user_id == user_id
        ).all()
        
        for notification in notifications_recipient:
            db.delete(notification)
        
        # Handle email notifications for this user
        email_notifications = db.query(EmailNotification).filter(
            EmailNotification.user_id == user_id
        ).all()
        
        for email_notification in email_notifications:
            db.delete(email_notification)
        
        # Handle audit events where this user is the actor
        from models import AuditEvent
        audit_events = db.query(AuditEvent).filter(
            AuditEvent.actor_id == user_id
        ).all()
        
        for audit_event in audit_events:
            db.delete(audit_event)
        
        # Handle user auth provider records
        from models import UserAuthProvider
        auth_providers = db.query(UserAuthProvider).filter(
            UserAuthProvider.user_id == user_id
        ).all()
        
        for auth_provider in auth_providers:
            db.delete(auth_provider)
        
        # Handle password resets for this user
        from models import PasswordReset
        password_resets = db.query(PasswordReset).filter(
            PasswordReset.user_id == user_id
        ).all()
        
        for password_reset in password_resets:
            db.delete(password_reset)
        
        # Handle refresh tokens for this user
        from models import RefreshToken
        refresh_tokens = db.query(RefreshToken).filter(
            RefreshToken.user_id == user_id
        ).all()
        
        for refresh_token in refresh_tokens:
            db.delete(refresh_token)
        
        
        # Delete the super admin role and user
        db.delete(target_role)
        db.delete(target_user)
        db.commit()
        
        return {"ok": True, "message": "User deleted successfully"}
    except HTTPException:
        # Re-raise HTTP exceptions (validation, permission errors)
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error deleting super admin user: {str(e)}")
        
        # Check for foreign key constraint violations
        if "ForeignKeyViolation" in str(e) or "foreign key constraint" in str(e).lower():
            raise HTTPException(
                status_code=400, 
                detail="Cannot delete user: This user is referenced in other records (e.g., connector requests). Please remove these references first."
            )
        else:
            logger.error(f"Error deleting super admin user: {str(e)}", exc_info=True)
            raise HTTPException(status_code=500, detail="Failed to delete user")


@router.get("/users/permissions", response_model=RolePermissionsResponse)
def get_role_permissions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin_with_role),
):
    """
    Get role permissions for Super Admin panel.
    
    Returns the permissions for the current user's role only.
    
    Args:
        db: Database session
        current_user: Current superadmin user
    
    Returns:
        Role permissions for current user
    """
    try:
        # Get current user's role
        user_role = current_user.super_admin_role.role
        
        # Define role permissions
        role_permissions = {
            SuperAdminRoleEnum.SUPER_ADMIN: [
                "view_users", "create_users", "update_users", "delete_users",
                "create_admin_users", "update_admin_users", "delete_admin_users",
                "view_companies", "create_companies", "update_companies", "delete_companies",
                "approve_connector_requests", "manage_domains", "approve_access_requests",
                "manage_marketplace", "manage_lab", "view_support", "manage_support"
            ],
            SuperAdminRoleEnum.ADMIN: [
                "view_users", "create_users", "update_users", "delete_users",
                "view_companies", "create_companies", "update_companies", "delete_companies",
                "approve_connector_requests", "manage_domains", "approve_access_requests",
                "manage_marketplace", "manage_lab", "view_support", "manage_support"
            ],
            SuperAdminRoleEnum.USER: [
                "view_users", "view_companies", "view_marketplace", "view_lab", "view_support"
            ]
        }
        
        # Get permissions for current user's role only
        current_permissions = role_permissions.get(user_role, [])
        
        return RolePermissionsResponse(
            roles=[RolePermission(role=user_role, permissions=current_permissions)],
            current_user_role=user_role
        )
    except Exception as e:
        logger.error(f"Error fetching role permissions: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to retrieve permissions")


# Helper functions
def get_current_user_super_admin_role(db: Session, user: User) -> Optional[SuperAdminRole]:
    """Get the Super Admin role for a user"""
    # If user already has super_admin_role attribute (from auth dependency), use it
    if hasattr(user, 'super_admin_role'):
        return user.super_admin_role
    
    # Otherwise, query the database
    return db.query(SuperAdminRole).filter(SuperAdminRole.user_id == user.id).first()


@router.get("/test-version")
def test_version(_super: User = Depends(get_current_superadmin)):
    """Test endpoint to verify backend restart"""
    return {"version": "2.0", "message": "Backend has been restarted with new code"}


@router.post("/impersonate/exit", response_model=dict)
def exit_impersonation(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Exit impersonation and return to super admin context.
    Handles both cases: when user is impersonated or already a superadmin.
    Enhanced to handle expired tokens and proper cleanup.
    """
    # Get token from cookies
    token = get_token_from_cookie(request)
    
    if token:
        payload = decode_token(token)
        
        if payload and payload.get("impersonated_by"):
            # Case 1: User is impersonated - exit back to original superadmin
            superadmin_id = payload.get("impersonated_by")
            superadmin_user = db.query(User).filter(User.id == superadmin_id).first()
            
            if superadmin_user:
                # Revoke all tokens for the impersonated user to clean up session
                AuthService.revoke_all_user_tokens(db, payload.get("sub"))
                
                # Create fresh superadmin token
                original_token = create_access_token(
                    user_id=superadmin_user.id,
                    tenant_id=None,
                    role="super_admin",
                    impersonated_by=None,
                )
                
                # Create refresh token
                raw_refresh_token, hashed_refresh_token = create_refresh_token()
                
                refresh_token_record = RefreshToken(
                    id=str(uuid.uuid4()),
                    user_id=superadmin_user.id,
                    token=hashed_refresh_token,
                    expires_at=get_refresh_token_expiry(),
                )
                db.add(refresh_token_record)
                db.commit()
                
                # Set new superadmin cookies
                from auth.router import _should_use_secure_cookies
                secure_cookies = _should_use_secure_cookies(request)
                set_auth_cookies(response, original_token, raw_refresh_token, secure=secure_cookies)
                
                logging.info(f"User {superadmin_user.email} exited impersonation and received fresh superadmin token")
                
                return {
                    "message": "Returned to super admin context with fresh token",
                    "role": "super_admin",
                    "is_impersonating": False,
                    "access_token": original_token,
                    "token_refreshed": True,
                }
            else:
                # Superadmin not found - clear all cookies and force login
                clear_auth_cookies(response)
                raise HTTPException(
                    status_code=401,
                    detail="Original superadmin not found. Please login again."
                )
        
        elif payload and payload.get("role") == "super_admin":
            # Case 2: User is already a superadmin (not impersonated)
            user_id = payload.get("sub")
            superadmin_user = db.query(User).filter(User.id == user_id).first()
            
            if superadmin_user:
                # Create fresh superadmin token
                original_token = create_access_token(
                    user_id=superadmin_user.id,
                    tenant_id=None,
                    role="super_admin",
                    impersonated_by=None,
                )
                
                # Create refresh token
                raw_refresh_token, hashed_refresh_token = create_refresh_token()
                
                refresh_token_record = RefreshToken(
                    id=str(uuid.uuid4()),
                    user_id=superadmin_user.id,
                    token=hashed_refresh_token,
                    expires_at=get_refresh_token_expiry(),
                )
                db.add(refresh_token_record)
                db.commit()
                
                # Set cookies
                from auth.router import _should_use_secure_cookies
                secure_cookies = _should_use_secure_cookies(request)
                set_auth_cookies(response, original_token, raw_refresh_token, secure=secure_cookies)
                
                return {
                    "message": "Already in super admin context (token refreshed)",
                    "role": "super_admin",
                    "is_impersonating": False,
                    "access_token": original_token,
                }
    
    raise HTTPException(status_code=403, detail="Could not exit impersonation")


@router.get("/chat/usage")
def get_chat_token_usage(
    db: Session = Depends(get_db),
    _=Depends(require_any_super_admin),
):
    """Per-tenant AI chat token usage summary for Super Admin console."""
    from sqlalchemy import func, case
    from models.chat import ChatConversation, ChatMessage

    # Aggregate tokens and conversation counts per tenant
    rows = (
        db.query(
            ChatConversation.tenant_id,
            func.count(func.distinct(ChatConversation.id)).label("conversation_count"),
            func.count(ChatMessage.id).label("message_count"),
            func.coalesce(func.sum(ChatMessage.input_tokens), 0).label("input_tokens"),
            func.coalesce(func.sum(ChatMessage.output_tokens), 0).label("output_tokens"),
        )
        .outerjoin(ChatMessage, ChatMessage.conversation_id == ChatConversation.id)
        .group_by(ChatConversation.tenant_id)
        .all()
    )

    # Module breakdown per tenant
    module_rows = (
        db.query(
            ChatConversation.tenant_id,
            ChatConversation.module,
            func.count(ChatConversation.id).label("count"),
        )
        .group_by(ChatConversation.tenant_id, ChatConversation.module)
        .all()
    )
    module_map: dict[str, dict] = {}
    for r in module_rows:
        module_map.setdefault(r.tenant_id, {})[r.module] = r.count

    # Fetch tenant names
    tenant_ids = [r.tenant_id for r in rows]
    tenants = db.query(Tenant.id, Tenant.name).filter(Tenant.id.in_(tenant_ids)).all()
    tenant_names = {t.id: t.name for t in tenants}

    result = []
    for r in rows:
        total = (r.input_tokens or 0) + (r.output_tokens or 0)
        result.append({
            "tenant_id": r.tenant_id,
            "tenant_name": tenant_names.get(r.tenant_id, r.tenant_id),
            "conversation_count": r.conversation_count,
            "message_count": r.message_count,
            "input_tokens": r.input_tokens or 0,
            "output_tokens": r.output_tokens or 0,
            "total_tokens": total,
            "modules": module_map.get(r.tenant_id, {}),
        })

    result.sort(key=lambda x: x["total_tokens"], reverse=True)
    return {"usage": result}
