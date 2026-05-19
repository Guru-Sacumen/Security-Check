# modules/lab/service.py - Lab module service layer

import base64
import json
import logging
import uuid
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy.orm import Session

from logo_cache import get_cached_logo, set_cached_logo, invalidate_logo_cache
from models import Membership, RoleEnum, Notification
from models.sandbox import Sandbox, SandboxCredentialLink, SandboxAuditLog
from models.system import System
from modules.lab.encryption import decrypt_credentials

logger = logging.getLogger(__name__)


def _create_lab_notification(
    db: Session,
    tenant_id: str,
    recipient_user_id: str,
    title: str,
    message: str,
    entity_type: str,
    entity_id: str,
    actor_user_id: str = None
) -> None:
    """
    Create in-app notification for lab events.
    
    Does NOT commit - caller owns the transaction.
    
    Args:
        db: Database session
        tenant_id: Tenant ID
        recipient_user_id: User to receive notification
        title: Notification title
        message: Notification message
        entity_type: Entity type for navigation
        entity_id: Entity ID for navigation
        actor_user_id: User who triggered the notification
    """
    
    
    notification = Notification(
        id=str(uuid.uuid4()),
        tenant_id=tenant_id,
        recipient_user_id=recipient_user_id,
        actor_user_id=actor_user_id,
        title=title,
        message=message,
        entity_type=entity_type,
        entity_id=entity_id,
        is_read=False,
    )
    db.add(notification)
    logger.info(f"Created lab notification for user {recipient_user_id}: {title}")


# ─────────────────────────────────────────
# SANDBOX SERVICE
# ─────────────────────────────────────────

class SandboxService:

    @staticmethod
    def _normalize_status(status: str | None) -> str | None:
        if status is None:
            return None
        # Backward compatibility with previous internal statuses
        status_map = {
            "pending": "syncing",
            "active": "running",
        }
        return status_map.get(status, status)

    @staticmethod
    def _get_logo_from_system(system: System) -> str | None:
        """
        Extract logo from system (handles both blob and url storage).

        Uses logo_url first (fast, no extra DB query). Falls back to logo_blob
        only when logo_url is empty — acceptable because it only happens for
        systems missing a URL.

        Returns: logo_url or data URI
        """
        if not system:
            return None

        # Fast path: use logo_url directly (already loaded, no extra DB query)
        if system.logo_url:
            return system.logo_url

        # Fallback: encode logo_blob if logo_url is missing (lazy-loads one blob)
        if system.logo_blob and system.logo_content_type:
            try:
                b64_data = base64.b64encode(system.logo_blob).decode('utf-8')
                return f"data:{system.logo_content_type};base64,{b64_data}"
            except Exception as e:
                logger.error(f"Failed to encode logo blob: {e}")
                return None

        return None

    @staticmethod
    def _denormalize_status(status: str | None) -> str | None:
        if status is None:
            return None
        # Map old DB values for API consumers
        status_map = {
            "pending": "syncing",
            "active": "running",
        }
        return status_map.get(status, status)

    @staticmethod
    def create_sandbox(db: Session, payload, tenant_id: str, user_id: str) -> Sandbox:
        """Create a new sandbox request."""

        # Block a new request if the same user already has a sandbox of the
        # same env type (virtual/live) for this system in any non-terminal
        # state — active, pending, or awaiting termination.
        BLOCKING_STATUSES = ["requested", "pending", "running", "pending_termination"]
        existing_sandbox = db.query(Sandbox).filter(
            Sandbox.system_name == payload.system_name,
            Sandbox.requested_by == user_id,  # Check by user, not tenant
            Sandbox.sandbox_type == payload.sandbox_type,
            Sandbox.status.in_(BLOCKING_STATUSES)
        ).first()

        if existing_sandbox:
            # Tailor the message to the actual state of the existing sandbox.
            if existing_sandbox.status in ("requested", "pending"):
                status_label = "pending"
                next_step = "Please wait for it to be approved before requesting again."
            elif existing_sandbox.status == "running":
                status_label = "active"
                next_step = "Please terminate the existing sandbox before requesting a new one."
            elif existing_sandbox.status == "pending_termination":
                status_label = "pending termination"
                next_step = "Please wait for it to be terminated before requesting again."
            else:
                status_label = existing_sandbox.status
                next_step = "Please resolve the existing request before requesting again."

            raise HTTPException(status_code=400, detail={
                "error": "DUPLICATE_REQUEST",
                "message": (
                    f"You already have a {status_label} {payload.sandbox_type} "
                    f"sandbox for {payload.system_name}. {next_step}"
                ),
                "detail": {
                    "existing_sandbox_id": existing_sandbox.id,
                    "existing_status": existing_sandbox.status,
                    "system_name": payload.system_name,
                    "sandbox_type": payload.sandbox_type
                }
            })

        # Validate based on sandbox type
        if payload.sandbox_type == "virtual":
            if not payload.connector_type:
                raise HTTPException(status_code=400, detail={
                    "error": "CONNECTOR_TYPE_REQUIRED",
                    "message": "connector_type is required for virtual sandbox",
                    "detail": {}
                })

        elif payload.sandbox_type == "live":
            # No required fields — admin provisions manually after ticket review
            logger.info(f"Live sandbox request - no validation required, admin will provision manually")

        else:
            raise HTTPException(status_code=400, detail={
                "error": "INVALID_SANDBOX_TYPE",
                "message": "sandbox_type must be virtual or live",
                "detail": {}
            })

        # No credentials encryption needed — credentials are handled by admin
        credentials_enc = None

        # Validate tenant_id exists
        if not tenant_id:
            raise HTTPException(status_code=400, detail={
                "error": "TENANT_REQUIRED",
                "message": "You must belong to a tenant to create a sandbox. Use an org_admin account instead.",
                "detail": {}
            })

        # Create sandbox record
        sandbox = Sandbox(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            sandbox_type=payload.sandbox_type,
            system_name=payload.system_name,
            status="requested",
            requested_by=user_id,

            # Common fields
            due_date=payload.due_date,
            priority=getattr(payload, 'priority', 'high'),
            number_of_pages=str(payload.number_of_pages) if payload.number_of_pages else None,
            data_volume=getattr(payload, 'data_volume', None),
            environment_type=getattr(payload, 'environment_type', None),

            # Virtual fields
            connector_type=getattr(payload, 'connector_type', None),
            description=getattr(payload, 'description', None),
            selected_endpoints=json.dumps(payload.selected_endpoints) if getattr(payload, 'selected_endpoints', None) else None,
            custom_data_volume=str(getattr(payload, 'custom_data_volume', None)) if getattr(payload, 'custom_data_volume', None) else None,
        )
        db.add(sandbox)
        db.flush()  # get the ID before committing

        # Create audit log
        SandboxService._create_audit_log(
            db=db,
            sandbox_id=sandbox.id,
            tenant_id=tenant_id,
            actor_id=user_id,
            action="requested",
            to_status="requested"
        )
        
        # Create in-app notification for org_admins - per PRD Section 4
        
        org_admins = db.query(Membership).filter(
            Membership.tenant_id == tenant_id,
            Membership.role == RoleEnum.ADMIN
        ).all()
        for membership in org_admins:
            _create_lab_notification(
                db=db,
                tenant_id=tenant_id,
                recipient_user_id=membership.user_id,
                title=f"Sandbox Requested: {payload.system_name}",
                message=f"{payload.sandbox_type.title()} sandbox requested",
                entity_type="SANDBOX_REQUESTED",
                entity_id=sandbox.id,
                actor_user_id=user_id
            )

        db.commit()
        db.refresh(sandbox)
        sandbox.status = SandboxService._denormalize_status(sandbox.status)
        return sandbox

    @staticmethod
    def get_sandboxes(db: Session, tenant_id: str = None, user_id: str = None,
                      status: str = None, sandbox_type: str = None, page: int = 1, limit: int = 20):
        """Get all sandboxes for a specific user (scoped by user_id from JWT)."""
        
        query = db.query(Sandbox)

        # Filter by user_id (the person who requested the sandbox)
        if user_id:
            query = query.filter(Sandbox.requested_by == user_id)
        # Fallback to tenant_id if user_id not provided (for backward compatibility)
        elif tenant_id:
            query = query.filter(Sandbox.tenant_id == tenant_id)

        if status:
            query = query.filter(Sandbox.status == SandboxService._normalize_status(status))
        if sandbox_type:
            query = query.filter(Sandbox.sandbox_type == sandbox_type)

        total = query.count()
        sandboxes = query.offset((page - 1) * limit).limit(limit).all()

        # Enrich sandboxes with system data (logo_url, api_link, url_endpoints, version)
        for s in sandboxes:
            s.status = SandboxService._denormalize_status(s.status)
            # Find matching system by name
            system = db.query(System).filter(System.name == s.system_name).first()
            if system:
                s.api_link = system.api_link
                s.url_endpoints = system.url_endpoints
                s.version = system.version
                s.logo_url = SandboxService._get_logo_from_system(system)

        return {
            "data": sandboxes,
            "total": total,
            "page": page,
            "limit": limit,
            "total_pages": (total + limit - 1) // limit
        }

    @staticmethod
    def get_sandbox_by_id(db: Session, sandbox_id: str, tenant_id: str = None) -> Sandbox:
        """Get a single sandbox — validates tenant_id to prevent IDOR if provided."""
        query = db.query(Sandbox).filter(Sandbox.id == sandbox_id)

        # Filter by tenant_id if provided (IDOR protection)
        if tenant_id:
            query = query.filter(Sandbox.tenant_id == tenant_id)

        sandbox = query.first()

        if not sandbox:
            raise HTTPException(status_code=404, detail={
                "error": "SANDBOX_NOT_FOUND",
                "message": "Sandbox does not exist for this tenant",
                "detail": {}
            })
        return sandbox

    @staticmethod
    def request_termination(db: Session, sandbox_id: str,
                            tenant_id: str = None, user_id: str = None) -> Sandbox:
        """org_admin requests termination — sets status to pending_termination."""
        sandbox = SandboxService.get_sandbox_by_id(db, sandbox_id, tenant_id)

        old_status = sandbox.status
        sandbox.status = "pending_termination"
        sandbox.updated_at = datetime.utcnow()

        SandboxService._create_audit_log(
            db=db,
            sandbox_id=sandbox.id,
            tenant_id=tenant_id,
            actor_id=user_id,
            action="termination_requested",
            from_status=old_status,
            to_status="pending_termination"
        )

        db.commit()
        db.refresh(sandbox)
        sandbox.status = SandboxService._denormalize_status(sandbox.status)
        return sandbox

    @staticmethod
    def get_dashboard_summary(db: Session, tenant_id: str = None, user_id: str = None) -> dict:
        """Dashboard summary counters for Lab Validation."""
        running_statuses = ["running", "active"]
        pending_statuses = ["requested", "syncing", "pending"]

        # Total systems available in the library
        total_systems = db.query(System).filter(System.is_active == True).count()

        # Build sandbox query with optional user/tenant filter
        sandbox_query = db.query(Sandbox)
        if user_id:
            # Filter by user who requested the sandbox
            sandbox_query = sandbox_query.filter(Sandbox.requested_by == user_id)
        elif tenant_id:
            # Fallback to tenant filter for backward compatibility
            sandbox_query = sandbox_query.filter(Sandbox.tenant_id == tenant_id)

        # Active labs - ONLY running status (not pending/requested)
        active_labs = sandbox_query.filter(
            Sandbox.status.in_(running_statuses)
        ).count()

        # Pending requests (requested, syncing, pending statuses)
        pending = sandbox_query.filter(
            Sandbox.status.in_(pending_statuses)
        ).count()

        # Systems available to request (total systems - systems already requested/active by this user)
        if user_id or tenant_id:
            requested_system_names = sandbox_query.filter(
                Sandbox.status.in_(running_statuses + pending_statuses)
            ).with_entities(Sandbox.system_name).distinct().all()
            requested_names = {name[0] for name in requested_system_names}
            to_request = total_systems - len(requested_names)
        else:
            to_request = total_systems

        return {
            "active_labs": active_labs,
            "total_systems": total_systems,
            "pending": pending,
            "to_request": max(0, to_request)
        }

    # ── Super Admin Methods ──

    @staticmethod
    def get_all_sandboxes(db: Session, status: str = None,
                          sandbox_type: str = None, tenant_id: str = None,
                          page: int = 1, limit: int = 20):
        """Super admin gets ALL sandboxes across all tenants."""
        query = db.query(Sandbox)

        if status:
            query = query.filter(Sandbox.status == SandboxService._normalize_status(status))
        if sandbox_type:
            query = query.filter(Sandbox.sandbox_type == sandbox_type)
        if tenant_id:
            query = query.filter(Sandbox.tenant_id == tenant_id)

        total = query.count()
        sandboxes = query.order_by(Sandbox.created_at.desc()) \
                         .offset((page - 1) * limit).limit(limit).all()

        for s in sandboxes:
            s.status = SandboxService._denormalize_status(s.status)

        return {
            "data": sandboxes,
            "total": total,
            "page": page,
            "limit": limit,
            "total_pages": (total + limit - 1) // limit
        }

    @staticmethod
    def admin_update_sandbox(db: Session, sandbox_id: str,
                             payload, actor_id: str) -> Sandbox:
        """Super admin updates sandbox status and details."""
        sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
        if not sandbox:
            raise HTTPException(status_code=404, detail={
                "error": "SANDBOX_NOT_FOUND",
                "message": "Sandbox not found",
                "detail": {}
            })

        old_status = sandbox.status

        # Update fields if provided
        if payload.environment_details is not None:
            sandbox.environment_details = payload.environment_details
        if payload.internal_notes is not None:
            sandbox.internal_notes = payload.internal_notes

        # Handle status change
        new_status = SandboxService._normalize_status(payload.status) if payload.status else None
        if new_status and new_status != SandboxService._normalize_status(old_status):
            sandbox.status = new_status
            sandbox.updated_at = datetime.utcnow()

            if new_status == "running":
                sandbox.activated_at = datetime.utcnow()
                # Generate credential link for live sandboxes
                if sandbox.sandbox_type == "live":
                    CredentialLinkService.generate_link(
                        db=db,
                        sandbox=sandbox,
                        actor_id=actor_id
                    )

            elif new_status == "terminated":
                sandbox.terminated_at = datetime.utcnow()
                # Revoke all credential links
                CredentialLinkService.revoke_all_links(db, sandbox.id)

            SandboxService._create_audit_log(
                db=db,
                sandbox_id=sandbox.id,
                tenant_id=sandbox.tenant_id,
                actor_id=actor_id,
                action="activated" if new_status == "running" else new_status,
                from_status=old_status,
                to_status=new_status
            )
            
            # Create in-app notification for requester
            if sandbox.requested_by:
                if new_status == "running":
                    _create_lab_notification(
                        db=db,
                        tenant_id=sandbox.tenant_id,
                        recipient_user_id=sandbox.requested_by,
                        title=f"Sandbox Activated: {sandbox.system_name}",
                        message="Your sandbox is now ready to use",
                        entity_type="SANDBOX_ACTIVATED",
                        entity_id=sandbox.id,
                        actor_user_id=actor_id
                    )
                elif new_status == "terminated":
                    _create_lab_notification(
                        db=db,
                        tenant_id=sandbox.tenant_id,
                        recipient_user_id=sandbox.requested_by,
                        title=f"Sandbox Terminated: {sandbox.system_name}",
                        message="Your sandbox has been terminated",
                        entity_type="SANDBOX_TERMINATED",
                        entity_id=sandbox.id,
                        actor_user_id=actor_id
                    )

        db.commit()
        db.refresh(sandbox)
        return sandbox

    @staticmethod
    def _create_audit_log(db: Session, sandbox_id: str, tenant_id: str,
                          actor_id: str, action: str,
                          from_status: str = None, to_status: str = None,
                          notes: str = None):
        """Helper to create audit log entries."""
        log = SandboxAuditLog(
            id=str(uuid.uuid4()),
            sandbox_id=sandbox_id,
            tenant_id=tenant_id,
            actor_id=actor_id,
            action=action,
            from_status=from_status,
            to_status=to_status,
            notes=notes
        )
        db.add(log)


# ─────────────────────────────────────────
# CREDENTIAL LINK SERVICE
# ─────────────────────────────────────────

class CredentialLinkService:

    @staticmethod
    def generate_link(db: Session, sandbox: Sandbox, actor_id: str) -> SandboxCredentialLink:
        """Generate a new time-limited credential link."""
        # Revoke old links first
        CredentialLinkService.revoke_all_links(db, sandbox.id)

        link = SandboxCredentialLink(
            id=str(uuid.uuid4()),
            sandbox_id=sandbox.id,
            tenant_id=sandbox.tenant_id,
            token=str(uuid.uuid4()),       # this goes in the email URL
            expires_at=datetime.utcnow() + timedelta(hours=24),
            is_revoked=False
        )
        db.add(link)

        # Audit log
        SandboxService._create_audit_log(
            db=db,
            sandbox_id=sandbox.id,
            tenant_id=sandbox.tenant_id,
            actor_id=actor_id,
            action="credentials_link_sent"
        )
        
        # Create in-app notification for requester
        if sandbox.requested_by:
            _create_lab_notification(
                db=db,
                tenant_id=sandbox.tenant_id,
                recipient_user_id=sandbox.requested_by,
                title=f"Credentials Available: {sandbox.system_name}",
                message="Credential link is ready - expires in 24 hours",
                entity_type="SANDBOX_CREDENTIALS",
                entity_id=sandbox.id,
                actor_user_id=actor_id
            )
        
        return link

    @staticmethod
    def revoke_all_links(db: Session, sandbox_id: str):
        """Revoke all active credential links for a sandbox."""
        db.query(SandboxCredentialLink).filter(
            SandboxCredentialLink.sandbox_id == sandbox_id,
            SandboxCredentialLink.is_revoked == False
        ).update({"is_revoked": True})

    @staticmethod
    def get_credentials_by_token(db: Session, token: str) -> dict:
        """Public endpoint — validate token and return decrypted credentials."""
        link = db.query(SandboxCredentialLink).filter(
            SandboxCredentialLink.token == token
        ).first()

        if not link or link.is_revoked:
            raise HTTPException(status_code=404, detail={
                "error": "CREDENTIAL_LINK_INVALID",
                "message": "This credential link is invalid or has been revoked.",
                "detail": {}
            })

        if link.expires_at < datetime.utcnow():
            raise HTTPException(status_code=410, detail={
                "error": "CREDENTIAL_LINK_EXPIRED",
                "message": "This credential link has expired. Contact your administrator.",
                "detail": {}
            })

        sandbox = db.query(Sandbox).filter(Sandbox.id == link.sandbox_id).first()
        if not sandbox or sandbox.status not in ("running", "active"):
            raise HTTPException(status_code=409, detail={
                "error": "SANDBOX_NOT_ACTIVE",
                "message": "This sandbox is no longer active.",
                "detail": {}
            })

        # Log access
        link.accessed_at = datetime.utcnow()
        SandboxService._create_audit_log(
            db=db,
            sandbox_id=sandbox.id,
            tenant_id=sandbox.tenant_id,
            actor_id=link.sandbox_id,  # system action
            action="credentials_viewed"
        )
        db.commit()

        return {
            "sandbox_id": sandbox.id,
            "system_name": sandbox.system_name,
            "environment_url": sandbox.environment_url,
            "credentials": decrypt_credentials(sandbox.credentials_enc),
            "expires_at": link.expires_at
        }


# ─────────────────────────────────────────
# SYSTEM SERVICE
# ─────────────────────────────────────────

class SystemService:

    @staticmethod
    def _get_logo_for_response(system: System, user=None) -> dict:
        """
        Convert logo from storage format to API response format with conditional caching.
        
        Caching is only enabled for regular users (not superadmins).
        
        Returns: {"type": "url"|"blob", "value": "..."}
        Priority:
        1. If logo_blob is set → encode as base64 data URI (most reliable)
        2. If logo_url is a data URI → return as blob
        3. If logo_url is a URL → return as URL
        """
        # Check if user is superadmin - don't cache for superadmins
        is_superadmin = getattr(user, 'superadmin', False) if user else False
        should_cache = not is_superadmin
        
        # Check cache first (only for regular users)
        if should_cache:
            cached_logo = get_cached_logo("system", str(system.id))
            if cached_logo:
                return {
                    "type": "blob" if cached_logo.startswith('data:') else "url",
                    "value": cached_logo
                }
        
        # Process logo (no cache or cache miss)
        # Fast path: use logo_url directly (already loaded, no extra DB query)
        logo_value = getattr(system, 'logo_url', None)

        # Fallback: encode logo_blob if logo_url is missing (lazy-loads one blob)
        if not logo_value and system.logo_blob and system.logo_content_type:
            try:
                b64_data = base64.b64encode(system.logo_blob).decode('utf-8')
                logo_value = f"data:{system.logo_content_type};base64,{b64_data}"
            except Exception as e:
                logger.error(f"Failed to encode logo blob for system {system.id}: {e}")

        if logo_value:
            if should_cache:
                set_cached_logo("system", str(system.id), logo_value)
            return {
                "type": "blob" if logo_value.startswith('data:') else "url",
                "value": logo_value
            }

        return {
            "type": "none",
            "value": None
        }
 
    @staticmethod
    def get_systems(db: Session, tenant_id: str = None, category: str = None,
                    name: str = None, exclude_with_sandboxes: bool = False,
                    page: int = 1, limit: int = 20, user=None):
        """Get active systems - shared across all tenants."""
        query = db.query(System).filter(System.is_active == True)
 
        if category:
            query = query.filter(System.category == category)
 
        if name:
            query = query.filter(System.name.ilike(f"%{name}%"))
 
        # Exclude systems that already have active sandboxes for this tenant
        if exclude_with_sandboxes and tenant_id:
            subquery = db.query(Sandbox.system_name).filter(
                Sandbox.tenant_id == tenant_id,
                Sandbox.status.in_(['running', 'pending', 'requested', 'syncing', 'pending_termination'])
            ).distinct()
            query = query.filter(~System.name.in_(subquery))
 
        total = query.count()
        systems = query.order_by(System.name.asc()).offset((page - 1) * limit).limit(limit).all()
 
        # Convert to dict with proper logo handling
        systems_data = []
        for s in systems:
            logo_data = SystemService._get_logo_for_response(s, user)
            
            systems_data.append({
                "id": s.id,
                "tenant_id": s.tenant_id,
                "name": s.name,
                "category": s.category,
                "logo_url": logo_data["value"],  # NOW HANDLES BOTH URL AND BLOB
                "description": s.description,
                "api_link": s.api_link,
                "access_username": getattr(s, 'access_username', None),
                "url_endpoints": s.url_endpoints,
                "supports_virtual": s.supports_virtual,
                "supports_live": s.supports_live,
                "is_active": s.is_active,
                "version": getattr(s, 'version', None),
            })
 
        return {
            "data": systems_data,
            "total": total,
            "page": page,
            "limit": limit,
            "total_pages": (total + limit - 1) // limit
        }
 
    @staticmethod
    def create_system(db: Session, payload) -> System:
        """Super admin creates a system in the library."""
        # Handle logo: check if it's base64 data or URL
        logo_url = None
        logo_blob = None
        logo_content_type = None
        
        if hasattr(payload, 'logo_url') and payload.logo_url:
            logo_input = payload.logo_url
            
            if logo_input.startswith('data:image'):
                # Base64 encoded image - store in blob
                try:
                    header, data = logo_input.split(',', 1)
                    mime_type = header.split(':')[1].split(';')[0]
                    binary_data = base64.b64decode(data)
                    
                    logo_blob = binary_data
                    logo_content_type = mime_type
                    logo_url = None  # Don't store in URL
                    
                    logger.info(f"Storing logo as blob for system {payload.name}: {mime_type} ({len(binary_data)} bytes)")
                except Exception as e:
                    logger.error(f"Failed to decode base64 logo: {e}")
                    raise HTTPException(status_code=400, detail={"error": "INVALID_BASE64_LOGO"})
            else:
                # URL reference - store in logo_url
                logo_url = logo_input
        
        system = System(
            id=str(uuid.uuid4()),
            tenant_id=getattr(payload, 'tenant_id', None),
            name=payload.name,
            category=payload.category,
            logo_url=logo_url,
            logo_blob=logo_blob,
            logo_content_type=logo_content_type,
            description=getattr(payload, 'description', None),
            api_link=getattr(payload, 'api_link', None),
            url_endpoints=getattr(payload, 'url_endpoints', None),
            supports_virtual=getattr(payload, 'supports_virtual', True),
            supports_live=getattr(payload, 'supports_live', True),
        )
        db.add(system)
        db.commit()
        db.refresh(system)
        
        # Invalidate cache for this system
        invalidate_logo_cache("system", str(system.id))
        
        # Return with logo converted
        logo_data = SystemService._get_logo_for_response(system)
        result = {
            "id": system.id,
            "name": system.name,
            "category": system.category,
            "logo_url": logo_data["value"],
            "description": system.description,
        }
        return result
 
    @staticmethod
    def update_system(db: Session, system_id: str, payload) -> System:
        """Super admin updates a system."""
        system = db.query(System).filter(System.id == system_id).first()
        if not system:
            raise HTTPException(status_code=404, detail={
                "error": "SYSTEM_NOT_FOUND",
                "message": "System not found",
                "detail": {}
            })
        
        # Handle logo update specially
        logo_updated = False
        if hasattr(payload, 'logo_url') and payload.logo_url is not None:
            logo_input = payload.logo_url
            logo_updated = True
            
            if logo_input.startswith('data:image'):
                # Base64 encoded image - store in blob
                try:
                    header, data = logo_input.split(',', 1)
                    mime_type = header.split(':')[1].split(';')[0]
                    binary_data = base64.b64decode(data)
                    
                    system.logo_blob = binary_data
                    system.logo_content_type = mime_type
                    system.logo_url = None
                    
                    logger.info(f"Updated logo as blob for system {system.name}: {mime_type} ({len(binary_data)} bytes)")
                except Exception as e:
                    logger.error(f"Failed to decode base64 logo: {e}")
                    raise HTTPException(status_code=400, detail={"error": "INVALID_BASE64_LOGO"})
            else:
                # URL reference - store in logo_url
                system.logo_url = logo_input
                system.logo_blob = None
                system.logo_content_type = None
        
        # Update other fields
        for field, value in payload.dict(exclude_unset=True).items():
            if field != 'logo_url':  # logo_url handled above
                setattr(system, field, value)
        
        db.commit()
        db.refresh(system)
        
        # Invalidate cache if logo was updated
        if logo_updated:
            invalidate_logo_cache("system", str(system.id))
        
        # Return with logo converted
        logo_data = SystemService._get_logo_for_response(system)
        result = {
            "id": system.id,
            "name": system.name,
            "category": system.category,
            "logo_url": logo_data["value"],
        }
        return result
 
    @staticmethod
    def delete_system(db: Session, system_id: str):
        """Super admin deletes a system. Also terminates/deletes related sandboxes."""
        system = db.query(System).filter(System.id == system_id).first()
        if not system:
            raise HTTPException(status_code=404, detail={
                "error": "SYSTEM_NOT_FOUND",
                "message": "System not found",
                "detail": {}
            })
        
        # Find and handle all sandboxes related to this system (by system_name)
        related_sandboxes = db.query(Sandbox).filter(Sandbox.system_name == system.name).all()
        for sandbox in related_sandboxes:
            if sandbox.status in ('requested', 'syncing'):
                # Delete pending/requested sandboxes
                db.delete(sandbox)
            else:
                # Terminate active sandboxes
                sandbox.status = 'terminated'
                sandbox.terminated_at = datetime.utcnow()
        
        db.delete(system)
        db.commit()
 