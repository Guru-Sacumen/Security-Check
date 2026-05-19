# modules/lab/router_admin.py - Lab Admin endpoints (superadmin only)

import json
import logging
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime

from auth import get_db, get_current_superadmin
from models import User
from models.sandbox import Sandbox
from modules.lab.encryption import encrypt_credentials, decrypt_credentials
from modules.lab.schemas import (
    SandboxAdminUpdate,
    SandboxApproveRequest,
    SandboxAccessUpdateRequest,
    SystemCreate,
    SystemUpdate,
)
from modules.lab.service import SandboxService, CredentialLinkService, SystemService
from lab_systems_sync import sync_lab_systems

logger = logging.getLogger(__name__)

admin_router = APIRouter(prefix="/lab/admin", tags=["Lab Admin"])


# ─────────────────────────────────────────
# SANDBOX ADMIN ENDPOINTS
# ─────────────────────────────────────────

@admin_router.get("/sandbox")
def admin_list_sandboxes(
    status: str = Query(None),
    sandbox_type: str = Query(None),
    tenant_id: str = Query(None),
    page: int = Query(1),
    limit: int = Query(20),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin),
):
    """List all sandboxes across all tenants — superadmin only."""
    result = SandboxService.get_all_sandboxes(
        db=db, status=status, sandbox_type=sandbox_type,
        tenant_id=tenant_id, page=page, limit=limit
    )

    sandboxes = result.get("data", [])
    enriched = []
    for s in sandboxes:
        requester_email = None
        if s.requested_by:
            requester = db.query(User).filter(User.id == s.requested_by).first()
            requester_email = requester.email if requester else None

        enriched.append({
            "id": s.id,
            "tenant_id": s.tenant_id,
            "sandbox_type": s.sandbox_type,
            "system_name": s.system_name,
            "status": s.status,
            "connector_type": s.connector_type,
            "description": s.description,
            "environment_url": s.environment_url,
            "environment_type": s.environment_type,
            "environment_details": s.environment_details,
            "internal_notes": s.internal_notes,
            "dataset_size": s.dataset_size,
            "integration_goal": s.integration_goal,
            "due_date": s.due_date,
            "custom_data_volume": s.custom_data_volume,
            "ticket_id": s.ticket_id,
            "requested_by": s.requested_by,
            "requested_by_email": requester_email,
            "activated_at": s.activated_at,
            "terminated_at": s.terminated_at,
            "created_at": s.created_at,
            # ── flags needed by frontend ──────────────────────────────
            "data_gen_requested": getattr(s, "data_gen_requested", False) or False,
            "endpoints_change_requested": getattr(s, "endpoints_change_requested", False) or False,
            "pending_endpoints": getattr(s, "pending_endpoints", None),
            # Password never leaves the server here — only a flag indicating
            # whether a password is stored (to show/hide the reveal button).
            "has_password": bool(getattr(s, "credentials_enc", None)),
            "access_url": getattr(s, "access_url", None),
            "access_username": getattr(s, "access_username", None),
        })

    return {
        "data": enriched,
        "total": result.get("total", 0),
        "page": result.get("page", 1),
        "limit": result.get("limit", limit),
        "total_pages": result.get("total_pages", 1),
    }


@admin_router.get("/sandbox/{sandbox_id}")
def admin_get_sandbox(
    sandbox_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Get full sandbox details including credentials — superadmin only."""
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    # SECURITY: passwords are ONLY collected in the approval form and never
    # returned by any endpoint (including superadmin detail). We only expose
    # a boolean flag indicating whether a password is stored.
    has_password = bool(sandbox.credentials_enc)

    requester_email = None
    if sandbox.requested_by:
        requester = db.query(User).filter(User.id == sandbox.requested_by).first()
        requester_email = requester.email if requester else None

    return {
        "id": sandbox.id,
        "tenant_id": sandbox.tenant_id,
        "sandbox_type": sandbox.sandbox_type,
        "system_name": sandbox.system_name,
        "status": sandbox.status,
        "environment_url": sandbox.environment_url,
        "access_url": sandbox.access_url,
        "access_username": sandbox.access_username,
        "has_password": has_password,
        "internal_notes": sandbox.internal_notes,
        "environment_details": sandbox.environment_details,
        "connector_type": sandbox.connector_type,
        "description": sandbox.description,
        "integration_goal": sandbox.integration_goal,
        "dataset_size": sandbox.dataset_size,
        "environment_type": sandbox.environment_type,
        "activated_at": sandbox.activated_at,
        "terminated_at": sandbox.terminated_at,
        "ticket_id": sandbox.ticket_id,
        "due_date": sandbox.due_date,
        "custom_data_volume": sandbox.custom_data_volume,
        "requested_by_email": requester_email,
        "created_at": sandbox.created_at,
    }


@admin_router.patch("/sandbox/{sandbox_id}")
def admin_update_sandbox(
    sandbox_id: str,
    payload: SandboxAdminUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Update sandbox status and details — superadmin only."""
    sandbox = SandboxService.admin_update_sandbox(
        db=db, sandbox_id=sandbox_id,
        payload=payload, actor_id=user.id
    )
    return {"id": sandbox.id, "status": sandbox.status}


@admin_router.post("/sandbox/{sandbox_id}/approve")
def admin_approve_sandbox(
    sandbox_id: str,
    payload: SandboxApproveRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Approve a sandbox request — sets status to running with access credentials."""
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    sandbox.status = "running"
    sandbox.activated_at = datetime.utcnow()
    sandbox.data_gen_requested = False
    sandbox.endpoints_change_requested = False
    sandbox.access_url = payload.access_url
    sandbox.access_username = payload.access_username

    # Encrypt password (stored as JSON blob so we can extend with more secret
    # fields later without a schema change) and persist on the sandbox row.
    try:
        sandbox.credentials_enc = encrypt_credentials(
            json.dumps({"password": payload.access_password})
        )
    except Exception as e:
        logger.error(f"Failed to encrypt credentials for sandbox {sandbox_id}: {e}")
        raise HTTPException(status_code=500, detail={
            "error": "ENCRYPTION_FAILED",
            "message": "Failed to securely store credentials. Please try again."
        })

    db.commit()
    db.refresh(sandbox)

    return {"id": sandbox.id, "status": sandbox.status, "message": "Sandbox approved successfully"}


@admin_router.post("/sandbox/{sandbox_id}/terminate")
def admin_terminate_sandbox(
    sandbox_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Terminate a sandbox — superadmin only."""
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    if sandbox.status == "terminated":
        raise HTTPException(status_code=400, detail={"error": "ALREADY_TERMINATED"})

    sandbox.status = "terminated"
    sandbox.terminated_at = datetime.utcnow()
    db.commit()
    db.refresh(sandbox)

    return {"id": sandbox.id, "status": sandbox.status, "message": "Sandbox terminated"}


@admin_router.post("/sandbox/{sandbox_id}/resend-credentials")
def admin_resend_credentials(
    sandbox_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Resend credential link for live sandbox — superadmin only."""
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})
    if sandbox.sandbox_type != "live" or sandbox.status != "running":
        raise HTTPException(status_code=400, detail={"error": "RESEND_NOT_APPLICABLE"})

    link = CredentialLinkService.generate_link(db=db, sandbox=sandbox, actor_id=user.id)
    db.commit()
    return {"sandbox_id": sandbox.id, "expires_at": link.expires_at}


@admin_router.get("/sandbox/{sandbox_id}/credentials")
def admin_reveal_credentials(
    sandbox_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Reveal decrypted credentials for a sandbox — superadmin only.

    This is the single server-side path where a stored password is returned
    to a caller (the superadmin who set it). Every access is logged for
    audit purposes.
    """
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    if not sandbox.credentials_enc:
        raise HTTPException(status_code=404, detail={
            "error": "NO_CREDENTIALS",
            "message": "No password has been set for this sandbox yet."
        })

    try:
        raw = decrypt_credentials(sandbox.credentials_enc)
        try:
            password = json.loads(raw).get("password")
        except (ValueError, TypeError):
            password = raw  # legacy plain-string payload
    except Exception as e:
        logger.error(f"Failed to decrypt credentials for sandbox {sandbox.id}: {e}")
        raise HTTPException(status_code=500, detail={
            "error": "DECRYPTION_FAILED",
            "message": "Could not decrypt stored credentials."
        })

    logger.info(
        f"AUDIT: superadmin {user.email} (id={user.id}) revealed credentials "
        f"for sandbox {sandbox.id} (tenant={sandbox.tenant_id})"
    )

    return {
        "sandbox_id": sandbox.id,
        "access_url": sandbox.access_url,
        "access_username": sandbox.access_username,
        "access_password": password,
    }


@admin_router.patch("/sandbox/{sandbox_id}/access")
def admin_update_sandbox_access(
    sandbox_id: str,
    payload: SandboxAccessUpdateRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Update access URL/username (and optionally password) for an active sandbox."""
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    sandbox.access_url = payload.access_url
    sandbox.access_username = payload.access_username

    if payload.access_password:
        try:
            sandbox.credentials_enc = encrypt_credentials(
                json.dumps({"password": payload.access_password})
            )
        except Exception as e:
            logger.error(f"Failed to encrypt credentials for sandbox {sandbox_id}: {e}")
            raise HTTPException(status_code=500, detail={
                "error": "ENCRYPTION_FAILED",
                "message": "Failed to securely store credentials."
            })

    db.commit()
    db.refresh(sandbox)

    return {
        "id": sandbox.id,
        "access_url": sandbox.access_url,
        "access_username": sandbox.access_username,
        "has_password": bool(sandbox.credentials_enc),
        "message": "Access details updated successfully"
    }


# ─────────────────────────────────────────
# ENDPOINT CHANGE REQUESTS
# ─────────────────────────────────────────

@admin_router.post("/sandbox/{sandbox_id}/approve-endpoints")
def admin_approve_endpoints(
    sandbox_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """
    Approve endpoint change request.
    If pending_endpoints exists, copies to custom_endpoints.
    Always resets the endpoints_change_requested flag.
    """
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    # Copy pending → custom if present (gracefully skip if column doesn't exist yet)
    pending = getattr(sandbox, "pending_endpoints", None)
    if pending:
        sandbox.custom_endpoints = pending
        sandbox.pending_endpoints = None

    sandbox.endpoints_change_requested = False
    db.commit()
    db.refresh(sandbox)

    return {"ok": True, "sandbox_id": sandbox.id, "message": "Endpoint changes approved"}


@admin_router.post("/sandbox/{sandbox_id}/reject-endpoints")
def admin_reject_endpoints(
    sandbox_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Reject endpoint change request — clears pending endpoints and resets flag."""
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    if hasattr(sandbox, "pending_endpoints"):
        sandbox.pending_endpoints = None
    sandbox.endpoints_change_requested = False
    db.commit()

    return {"ok": True, "message": "Endpoint changes declined"}


# ─────────────────────────────────────────
# DATA GENERATION REQUESTS
# ─────────────────────────────────────────

@admin_router.post("/sandbox/{sandbox_id}/approve-datagen")
def admin_approve_datagen(
    sandbox_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Approve data generation request — resets the flag so user can request again."""
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    sandbox.data_gen_requested = False
    db.commit()

    return {"ok": True, "message": "Data generation request approved"}


@admin_router.post("/sandbox/{sandbox_id}/reject-datagen")
def admin_reject_datagen(
    sandbox_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Reject data generation request — resets the flag so user can request again."""
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    sandbox.data_gen_requested = False
    db.commit()

    return {"ok": True, "message": "Data generation request declined"}

# ─────────────────────────────────────────
# SYSTEMS ADMIN ENDPOINTS
# ─────────────────────────────────────────

@admin_router.get("/systems")
def admin_list_systems(
    category: str = Query(None),
    name: str = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """List all systems with pagination and filtering — superadmin only."""
    return SystemService.get_systems(
        db=db,
        tenant_id=None,
        category=category,
        name=name,
        page=page,
        limit=limit,
        user=user
    )


@admin_router.post("/systems", status_code=201)
def admin_create_system(
    payload: SystemCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Add new system to catalog — superadmin only."""
    return SystemService.create_system(db=db, payload=payload)


@admin_router.patch("/systems/{system_id}")
def admin_update_system(
    system_id: str,
    payload: SystemUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Update a system — superadmin only."""
    return SystemService.update_system(db=db, system_id=system_id, payload=payload)


@admin_router.delete("/systems/{system_id}")
def admin_delete_system(
    system_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Delete a system — superadmin only."""
    SystemService.delete_system(db=db, system_id=system_id)
    return {"ok": True}


@admin_router.post("/systems/sync-systems")
def admin_sync_systems(
    force: bool = Query(False, description="Force update all endpoints from Excel"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """Sync systems from Excel file — superadmin only.
    
    Args:
        force: If True, always update endpoints from Excel regardless of count comparison.
               Use this to fix systems where endpoints weren't loaded correctly.
    """
    try:
        result = sync_lab_systems(force=force)
        if result.get("success"):
            total_synced = result.get("created", 0) + result.get("updated", 0)
            return {"ok": True, "synced": total_synced, "force": force, "message": f"Synced {total_synced} systems from Excel (force={force})"}
        else:
            raise HTTPException(status_code=500, detail=result.get("message", "Sync failed"))
    except Exception as e:
        logger.error(f"Error syncing systems from Excel: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="An unexpected error occurred")
