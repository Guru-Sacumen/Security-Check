# modules/lab/router.py - Lab module router

import json
import logging
import os
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query, HTTPException, BackgroundTasks, Request
from sqlalchemy.orm import Session

from auth import get_current_user, get_db, get_current_superadmin
from auth.email_service import EmailService
from auth.rate_limiter import public_rate_limit
from entity_cache import get_tenant_with_cache
from models import User
from models.sandbox import Sandbox
from models.system import System
from models.tenant import Membership, Tenant
from modules.lab.encryption import decrypt_credentials
from modules.lab.schemas import (
    SandboxCreate,
    ModifyEndpointsRequest,
    DataGenerationRequest,
    UpdateEndpointsRequest,
    CredentialsSubmitRequest,
)
from modules.lab.service import SandboxService, CredentialLinkService, SystemService
from modules.support.schemas import TicketCreate, PriorityEnum, ModuleReference, ModuleEnum
from modules.support.service import TicketService
from utils.email import send_html_email_async, SMTP_USER

logger = logging.getLogger(__name__)


router = APIRouter(prefix="/lab", tags=["Lab Management"])


def _build_lab_notification_email(
    title: str,
    system_name: str,
    intro: str,
    fields: list,
    list_title: Optional[str] = None,
    list_items: Optional[list] = None,
) -> tuple:
    """Build (text_body, html_body) for a branded lab admin notification email.

    `fields` is a list of (label, value) tuples shown in a credential-style
    table. `list_items` (optional) is rendered as a bulleted list under
    `list_title` — useful for things like "Updated Endpoints".
    """
    # ── plain-text body ─────────────────────────────────────────
    text_lines = [f"{title} - {system_name}", "", intro, ""]
    for label, value in fields:
        text_lines.append(f"{label.ljust(14)}{value}")
    if list_items:
        text_lines.append("")
        text_lines.append(f"{list_title}:")
        for item in list_items:
            text_lines.append(f"  - {item}")
    text_lines += ["", "Please review in the Admin Panel.", "",
                   "- ConnectX Lab Validation System"]
    text_body = "\n".join(text_lines)

    # ── html body ───────────────────────────────────────────────
    field_rows = "".join(
        f'<div class="credential-row"><span class="label">{label}</span> '
        f'<span class="value">{value}</span></div>'
        for label, value in fields
    )
    list_html = ""
    if list_items:
        items_html = "".join(f"<li>{item}</li>" for item in list_items)
        list_html = (
            '<div class="credentials" style="border-left-color:#0891b2;">'
            f'<strong>{list_title}</strong>'
            f'<ul style="margin:8px 0 0 20px; padding:0;">{items_html}</ul>'
            '</div>'
        )

    html_body = f"""
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body {{ font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }}
        .header {{ background: linear-gradient(135deg, #00B4D8 0%, #0891b2 100%); color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }}
        .content {{ background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e5e7eb; }}
        .credentials {{ background: white; padding: 20px; border-radius: 8px; border-left: 4px solid #00B4D8; margin: 20px 0; }}
        .credential-row {{ margin: 12px 0; }}
        .label {{ font-weight: 600; color: #0891b2; display: inline-block; width: 130px; }}
        .value {{ font-family: 'Courier New', monospace; background: #e7f5f8; padding: 4px 8px; border-radius: 4px; word-break: break-all; }}
        .footer {{ text-align: center; color: #6b7280; font-size: 12px; margin-top: 20px; }}
      </style>
    </head>
    <body>
      <div class="header">
        <h2 style="margin:0;">{title}</h2>
        <p style="margin:6px 0 0; opacity:0.9;">System: <strong>{system_name}</strong></p>
      </div>
      <div class="content">
        <p>{intro}</p>
        <div class="credentials">{field_rows}</div>
        {list_html}
        <div class="footer">
          <p>Please review in the Admin Panel.</p>
          <p>This is an automated message from ConnectX Lab Validation System.</p>
        </div>
      </div>
    </body>
    </html>
    """
    return text_body, html_body



# ─────────────────────────────────────────
# SYSTEM LIBRARY — with name filter + pagination
# ─────────────────────────────────────────

@router.get("/systems/categories")
def list_system_categories(db: Session = Depends(get_db)):
    """Get all unique categories from systems library."""
    
    categories = db.query(System.category).filter(
        System.is_active == True
    ).distinct().all()
    
    # Extract category strings from tuples and filter out None/empty
    category_list = sorted([cat[0] for cat in categories if cat[0]])
    
    return {"categories": category_list}


@router.get("/systems")
def list_systems(
    category: str = Query(None),
    name: str = Query(None),      
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    exclude_with_sandboxes: bool = Query(False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get system library — paginated, filterable by category and name."""
    tenant_id = current_user.tenant_id if exclude_with_sandboxes else None
    
    # get_systems already returns serialized dicts (excludes logo_blob)
    return SystemService.get_systems(
        db=db,
        tenant_id=tenant_id,
        category=category,
        name=name,
        exclude_with_sandboxes=exclude_with_sandboxes,
        page=page,
        limit=limit,
        user=current_user
    )


# ─────────────────────────────────────────
# SANDBOX — CREATE (Provision New Sandbox)
# ─────────────────────────────────────────

@router.post("/sandbox", status_code=201)
def create_sandbox(
    payload: SandboxCreate,
    background_tasks: BackgroundTasks,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):

    membership = db.query(Membership).filter(Membership.user_id == current_user.id).first()
    
    if not membership:
        raise HTTPException(status_code=403, detail={
            "error": "NO_TENANT_MEMBERSHIP",
            "message": "You must belong to a company to request lab access. Please contact your administrator.",
            "detail": {}
        })
    
    tenant_id = membership.tenant_id

    sandbox = SandboxService.create_sandbox(
        db=db,
        payload=payload,
        tenant_id=tenant_id,
        user_id=current_user.id
    )

    tenant       = get_tenant_with_cache(db, tenant_id)
    company_name = tenant['name'] if tenant else "Unknown Company"

    # ── Build description based on sandbox type ──────────────────────
    is_virtual = sandbox.sandbox_type == "virtual"

    # Build a plain-text description for the support ticket and structured
    # field/list data for the branded HTML email to the superadmin.
    if is_virtual:
        endpoint_items = []
        if payload.selected_endpoints:
            for ep in payload.selected_endpoints:
                endpoint_items.append(
                    f"{ep.get('method', '')} {ep.get('path', '')} — {ep.get('description', '')}".rstrip(" —")
                )

        description = (
            f"A new VIRTUAL sandbox has been requested.\n\n"
            f"Company:          {company_name}\n"
            f"Environment Type: Virtual Sandbox\n"
            f"Connector Type:   {getattr(payload, 'connector_type', 'N/A')}\n"
            f"Requested By:     {current_user.email}\n\n"
            + ("Selected Endpoints:\n  " + "\n  ".join(endpoint_items) + "\n\n" if endpoint_items else "")
            + f"Data Volume:      {payload.custom_data_volume or 'N/A'}\n"
            f"Due Date:         {payload.due_date or 'N/A'}"
        )
        email_intro = "A new VIRTUAL sandbox has been requested."
        email_fields = [
            ("Environment", "Virtual Sandbox"),
            ("Connector", getattr(payload, 'connector_type', 'N/A')),
            ("Requested By", current_user.email),
            ("Data Volume", payload.custom_data_volume or "N/A"),
            ("Due Date", payload.due_date or "N/A"),
        ]
        email_list_title = "Selected Endpoints"
        email_list_items = endpoint_items or ["N/A"]
    else:
        description = (
            f"A new LIVE sandbox has been requested.\n\n"
            f"Company:          {company_name}\n"
            f"Environment Type: Live Environment\n"
            f"Environment URL:  {getattr(payload, 'environment_url', 'N/A')}\n"
            f"Requested By:     {current_user.email}\n"
            f"Due Date:         {payload.due_date or 'N/A'}"
        )
        email_intro = "A new LIVE sandbox has been requested."
        email_fields = [
            ("Environment", "Live Environment"),
            ("Environment URL", getattr(payload, 'environment_url', 'N/A')),
            ("Requested By", current_user.email),
            ("Due Date", payload.due_date or "N/A"),
        ]
        email_list_title = None
        email_list_items = None

    # ── 1. Create support ticket ──────────────────────────────────────
    ticket_id = None
    try:

        # Convert due_date string to datetime if provided
        due_date_dt = None
        if payload.due_date:
            try:
                due_date_dt = datetime.strptime(payload.due_date, "%Y-%m-%d")
            except Exception:
                due_date_dt = None

        # Create Sandbox
        ticket_data = TicketCreate(
            title=f"Request Lab Access: {sandbox.system_name}",
            description=description,
            priority=PriorityEnum.HIGH,
            due_date=due_date_dt,
            module_reference=ModuleReference(
                module=ModuleEnum.LAB,
                resource_type="sandbox-request-access",
            )
        )

        ticket_result = TicketService(db).create_ticket(
            ticket_data=ticket_data,
            tenant_id=tenant_id,
            user_id=current_user.id,
            background_tasks=background_tasks
        )

        # Internal UUID (used for FK on sandbox.ticket_id) and the
        # human-friendly CX-XXXX number (used in the email subject/body).
        ticket_id = getattr(ticket_result, "ticket_id", None) or getattr(ticket_result, "existing_ticket_id", None)
        ticket_obj = getattr(ticket_result, "ticket", None) or getattr(ticket_result, "existing_ticket", None)
        ticket_number = getattr(ticket_obj, "ticket_number", None) if ticket_obj else None

        if ticket_id:
            sandbox.ticket_id = ticket_id
            db.commit()
            db.refresh(sandbox)

    except Exception as e:
        logger.error(f"Failed to create ticket for sandbox {sandbox.id}: {str(e)}")
        ticket_number = None

    # ── 2. Send email notification ────────────────────────────────────
    try:

        SUPERADMIN_EMAIL = os.getenv("SUPERADMIN_EMAIL")
        recipients = []
        if SMTP_USER:
            recipients.append(SMTP_USER)
        if SUPERADMIN_EMAIL and SUPERADMIN_EMAIL != SMTP_USER:
            recipients.append(SUPERADMIN_EMAIL)

        if recipients:
            subject = f"Request Lab Access: {sandbox.system_name} — {company_name}"
            text_body, html_body = _build_lab_notification_email(
                title="Lab Access Request",
                system_name=sandbox.system_name or "your lab",
                intro=email_intro,
                fields=[("Ticket", ticket_number or "N/A"),
                        ("Priority", "HIGH")] + email_fields,
                list_title=email_list_title,
                list_items=email_list_items,
            )
            send_html_email_async(recipients, subject, text_body, html_body)

    except Exception as e:
        logger.error(f"Email failed: {e}")

    return {
        "id":           sandbox.id,
        "sandbox_type": sandbox.sandbox_type,
        "system_name":  sandbox.system_name,
        "status":       sandbox.status,
        "ticket_id":    sandbox.ticket_id,
        "created_at":   sandbox.created_at
    }


# ─────────────────────────────────────────
# SANDBOX — LIST
# ─────────────────────────────────────────
@router.get("/sandbox")
def list_sandboxes(
    status: str = Query(None),
    sandbox_type: str = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    membership = db.query(Membership).filter(Membership.user_id == current_user.id).first()
    tenant_id = membership.tenant_id if membership else None

    return SandboxService.get_sandboxes(
        db=db,
        tenant_id=tenant_id,
        user_id=current_user.id,
        status=status,
        sandbox_type=sandbox_type,
        page=page,
        limit=limit
    )

# ─────────────────────────────────────────
# SANDBOX — GET SINGLE
# ─────────────────────────────────────────

@router.get("/sandbox/{sandbox_id}")
def get_sandbox(
    sandbox_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):

    membership = db.query(Membership).filter(Membership.user_id == current_user.id).first()
    tenant_id  = membership.tenant_id if membership else None
    sandbox    = SandboxService.get_sandbox_by_id(db=db, sandbox_id=sandbox_id, tenant_id=tenant_id)
    return {
        "id":                 sandbox.id,
        "sandbox_type":       sandbox.sandbox_type,
        "system_name":        sandbox.system_name,
        "status":             sandbox.status,
        "environment_url":    sandbox.environment_url,
        "integration_goal":   sandbox.integration_goal,
        "environment_details": sandbox.environment_details if sandbox.status == "running" else None,
        "activated_at":       sandbox.activated_at,
        "ticket_id":          sandbox.ticket_id,
        "created_at":         sandbox.created_at
    }


# ─────────────────────────────────────────
# SANDBOX — TERMINATE
# ─────────────────────────────────────────

@router.post("/sandbox/{sandbox_id}/terminate")
def terminate_sandbox(
    sandbox_id: str,
    background_tasks: BackgroundTasks,
    reason: str = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Terminate a sandbox with two scenarios:
    1. Regular users: Create termination request ticket + email to superadmin
    2. Admin/Superadmin: Actually terminate the sandbox + email to superadmin
    """

    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={
            "error": "SANDBOX_NOT_FOUND", "message": "Sandbox not found"
        })

    if sandbox.status == "terminated":
        raise HTTPException(status_code=400, detail={
            "error": "ALREADY_TERMINATED", "message": "Sandbox is already terminated"
        })

    # Check user permissions
    membership = db.query(Membership).filter(
        Membership.user_id == current_user.id,
        Membership.tenant_id == sandbox.tenant_id
    ).first()

    if not membership:
        raise HTTPException(status_code=403, detail={
            "error": "FORBIDDEN",
            "message": "You do not have permission to access this sandbox"
        })

    is_admin = membership and getattr(membership, 'role', None) in ('admin', 'org_admin', 'ADMIN')
    is_super = getattr(current_user, 'superadmin', False)

    tenant = db.query(Tenant).filter(Tenant.id == sandbox.tenant_id).first()
    company_name = tenant.name if tenant else "Unknown Company"

    ticket_id = None

    # SCENARIO 1: Regular User - Create termination request ticket
    if not (is_admin or is_super):
        try:
            
            # Termination request
            ticket_data = TicketCreate(
                title=f"Terminate Connector: {sandbox.system_name} — {company_name}",
                description=(
                    f"User has requested termination of a lab environment.\n\n"
                    f"Sandbox Type:   {sandbox.sandbox_type}\n"
                    f"Requested By:   {current_user.email}\n"
                    f"Reason:         {reason or 'Not provided'}\n\n"
                    f"Please review and terminate the environment if appropriate."
                ),
                priority=PriorityEnum.HIGH,
                module_reference=ModuleReference(
                    module=ModuleEnum.LAB,
                    resource_type="sandbox_termination-request",
                )
            )
            
            ticket_result = TicketService(db).create_ticket(
                ticket_data=ticket_data,
                tenant_id=sandbox.tenant_id,
                user_id=current_user.id,
                background_tasks=background_tasks
            )
            
            ticket_obj = getattr(ticket_result, "ticket", None) or getattr(ticket_result, "existing_ticket", None)
            ticket_id = getattr(ticket_obj, "ticket_number", None) if ticket_obj else None
        except Exception as e:
            logger.error(f"Failed to create termination ticket: {str(e)}")


        # Send email to superadmin
        try:
            
            SUPERADMIN_EMAIL = os.getenv("SUPERADMIN_EMAIL")
            recipients = []
            if SMTP_USER:
                recipients.append(SMTP_USER)
            if SUPERADMIN_EMAIL and SUPERADMIN_EMAIL != SMTP_USER:
                recipients.append(SUPERADMIN_EMAIL)
            
            if recipients:
                subject = f"Lab Termination Request: {sandbox.system_name} — {company_name}"
                text_body, html_body = _build_lab_notification_email(
                    title="Lab Termination Request",
                    system_name=sandbox.system_name or "your lab",
                    intro="A lab termination has been requested.",
                    fields=[
                        ("Ticket", ticket_id or "N/A"),
                        ("Priority", "HIGH"),
                        ("Sandbox Type", sandbox.sandbox_type),
                        ("Requested By", current_user.email),
                    ],
                )
                send_html_email_async(recipients, subject, text_body, html_body)
        except Exception as e:
            logger.error(f"Failed to send termination request email: {str(e)}")

        # Update sandbox status to pending_termination
        sandbox.status = "pending_termination"
        db.commit()
        db.refresh(sandbox)

        return {
            "message": "Termination request submitted successfully",
            "ticket_id": ticket_id,
            "status": "pending_termination"
        }

    # SCENARIO 2: Admin/Superadmin - Actually terminate the sandbox
    else:
        sandbox.status = "terminated"
        sandbox.terminated_at = datetime.utcnow()

        try:
            # TODO: Implement provisioning cleanup when provisioning_client is available
            # provisioning_client.stop(sandbox.environment_id)
            logger.info(f"Sandbox {sandbox_id} terminated - provisioning cleanup pending implementation")
        except Exception as e:
            logger.error(f"Provisioning cleanup failed: {str(e)}")

        db.commit()
        db.refresh(sandbox)

        # Send email to superadmin about admin termination
        try:
            
            SUPERADMIN_EMAIL = os.getenv("SUPERADMIN_EMAIL")
            recipients = []
            if SMTP_USER:
                recipients.append(SMTP_USER)
            if SUPERADMIN_EMAIL and SUPERADMIN_EMAIL != SMTP_USER:
                recipients.append(SUPERADMIN_EMAIL)
            
            if recipients:
                subject = f"Lab Terminated: {sandbox.system_name} — {company_name}"
                text_body, html_body = _build_lab_notification_email(
                    title="Lab Terminated",
                    system_name=sandbox.system_name or "your lab",
                    intro="A lab environment has been terminated by an admin. The environment has been decommissioned.",
                    fields=[
                        ("Sandbox Type", sandbox.sandbox_type),
                        ("Terminated By", current_user.email),
                        ("Terminated At", str(sandbox.terminated_at) if sandbox.terminated_at else "N/A"),
                    ],
                )
                send_html_email_async(recipients, subject, text_body, html_body)
        except Exception as e:
            logger.error(f"Failed to send termination notification email: {str(e)}")

        return {
            "id": sandbox.id,
            "status": sandbox.status,
            "terminated_at": sandbox.terminated_at,
            "message": "Sandbox terminated successfully"
        }


# ─────────────────────────────────────────
# SANDBOX — CREDENTIAL ENDPOINTS
# ─────────────────────────────────────────

@router.get("/validation/stats")
def get_validation_stats(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get lab validation statistics for Overview dashboard."""
    
    membership = db.query(Membership).filter(Membership.user_id == current_user.id).first()
    tenant_id = membership.tenant_id if membership else None
    
    # Get sandbox statistics - filter by user who requested them
    query = db.query(Sandbox)
    if current_user.id:
        query = query.filter(Sandbox.requested_by == current_user.id)
    
    total_validations = query.count()
    active_labs = query.filter(Sandbox.status.in_(["pending", "running"])).count()
    completed_labs = query.filter(Sandbox.status == "running").count()
    
    return {
        "total_validations": total_validations,
        "total_labs": total_validations,
        "active_labs": active_labs,
        "completed": completed_labs,
        "pending": query.filter(Sandbox.status == "pending").count(),
        "terminated": query.filter(Sandbox.status == "terminated").count()
    }


@router.get("/dashboard/summary")
def dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    membership = db.query(Membership).filter(Membership.user_id == current_user.id).first()
    tenant_id  = membership.tenant_id if membership else None
    return SandboxService.get_dashboard_summary(db=db, tenant_id=tenant_id, user_id=current_user.id)


@router.post("/sandbox/{sandbox_id}/credential-link")
def create_credential_link(
    sandbox_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    membership = db.query(Membership).filter(Membership.user_id == current_user.id).first()
    tenant_id  = membership.tenant_id if membership else None
    sandbox    = SandboxService.get_sandbox_by_id(db=db, sandbox_id=sandbox_id, tenant_id=tenant_id)
    link       = CredentialLinkService.generate_link(db=db, sandbox=sandbox, actor_id=current_user.id)
    return {"token": link.token, "expires_at": link.expires_at, "sandbox_id": sandbox.id}


@router.post("/sandbox/{sandbox_id}/request-credentials")
def request_credentials(
    sandbox_id: str,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Email the requesting user the lab access credentials.

    Password is decrypted server-side from `sandbox.credentials_enc` and sent
    to the authenticated user's email only. It is never returned in the HTTP
    response and is never rendered in the user portal UI.
    """
    membership = db.query(Membership).filter(Membership.user_id == current_user.id).first()
    if not membership and not getattr(current_user, 'superadmin', False):
        raise HTTPException(status_code=403, detail={
            "error": "NO_MEMBERSHIP",
            "message": "You are not associated with any tenant."
        })
    tenant_id = membership.tenant_id if membership else None
    sandbox   = SandboxService.get_sandbox_by_id(db=db, sandbox_id=sandbox_id, tenant_id=tenant_id)

    if not current_user.email:
        raise HTTPException(status_code=400, detail={
            "error": "NO_USER_EMAIL",
            "message": "Your account has no email address on file."
        })

    if not sandbox.credentials_enc:
        raise HTTPException(status_code=409, detail={
            "error": "CREDENTIALS_NOT_READY",
            "message": "Credentials for this lab have not been provisioned yet. Please try again later."
        })

    # ── Decrypt password ─────────────────────────────────────────────
    try:
        raw = decrypt_credentials(sandbox.credentials_enc)
        try:
            password = json.loads(raw).get("password")
        except (ValueError, TypeError):
            # Backwards compatibility for legacy plain-string payloads
            password = raw
    except Exception as e:
        logger.error(f"Failed to decrypt credentials for sandbox {sandbox.id}: {e}")
        raise HTTPException(status_code=500, detail={
            "error": "DECRYPTION_FAILED",
            "message": "Could not retrieve credentials. Contact your administrator."
        })

    if not password:
        raise HTTPException(status_code=409, detail={
            "error": "CREDENTIALS_NOT_READY",
            "message": "No password is stored for this lab yet."
        })

    # Delegate to the shared EmailService. Recipient details come from the
    # authenticated `current_user` (DB) — never from env or client input.
    url      = sandbox.access_url or sandbox.environment_url or "N/A"
    username = sandbox.access_username or "N/A"
    system   = sandbox.system_name or "your lab"

    background_tasks.add_task(
        EmailService.send_credentials_email,
        to_email=current_user.email,
        recipient_name=current_user.full_name or "",
        username=username,
        password=password,
        url=url,
        system_name=system,
    )

    return {
        "message": "Credentials emailed to your registered address.",
        "sandbox_id": sandbox.id,
        "sent_to": current_user.email,
    }




@router.post("/sandbox/{sandbox_id}/submit-credentials")
def submit_credentials_request(
    sandbox_id: str,
    payload: CredentialsSubmitRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    
    SUPERADMIN_EMAIL = os.getenv("SUPERADMIN_EMAIL")
    recipients = []
    
    if SMTP_USER:
        recipients.append(SMTP_USER)
    if SUPERADMIN_EMAIL and SUPERADMIN_EMAIL != SMTP_USER:
        recipients.append(SUPERADMIN_EMAIL)
        
    if not recipients:
        raise HTTPException(status_code=500, detail={"error": "NO_EMAIL_RECIPIENTS_CONFIGURED"})

    subject = f"Lab Credentials Submitted: {payload.system_name}"
    text_body, html_body = _build_lab_notification_email(
        title="Lab Credentials Submitted",
        system_name=payload.system_name or "your lab",
        intro="Lab credentials have been submitted by a user.",
        fields=[
            ("URL", payload.url or "N/A"),
            ("Username", payload.username or "N/A"),
            ("Submitted By", user.email),
        ],
    )
    send_html_email_async(recipients, subject, text_body, html_body)
        
    return {"ok": True, "message": "Credentials submitted successfully"}


@router.get("/credentials/{token}")
def get_credentials(token: str, request: Request, db: Session = Depends(get_db)):
    public_rate_limit(request, "credential-link")
    return CredentialLinkService.get_credentials_by_token(db=db, token=token)

@router.get("/sandbox/{sandbox_id}/access-details")
def get_access_details(
    sandbox_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get access details for a sandbox — URL, credentials, env type."""

    membership = db.query(Membership).filter(Membership.user_id == current_user.id).first()
    tenant_id = membership.tenant_id if membership else None

    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    # SECURITY: password is NEVER returned to user-facing clients. Users must
    # trigger the email-delivery flow (POST /sandbox/{id}/request-credentials)
    # to receive the password out-of-band.
    return {
        "sandbox_id": sandbox.id,
        "system_name": sandbox.system_name,
        "sandbox_type": sandbox.sandbox_type,
        "environment_type": sandbox.environment_type or (
            "Live Environment" if sandbox.sandbox_type == "live" else "Virtual Sandbox"
        ),
        "environment_url": sandbox.access_url or sandbox.environment_url or sandbox.environment_details,
        "username": sandbox.access_username,
        "has_password": bool(sandbox.credentials_enc),
        "status": sandbox.status,
    }

@router.post("/sandbox/{sandbox_id}/request-data-generation")
def request_data_generation(
    sandbox_id: str,
    payload: DataGenerationRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Request additional test data generation for a live sandbox."""

    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={
            "error": "SANDBOX_NOT_FOUND",
            "message": "Sandbox not found"
        })

    # Validation: Only allow data generation for LIVE sandboxes
    if sandbox.sandbox_type != "live":
        raise HTTPException(status_code=400, detail={
            "error": "INVALID_SANDBOX_TYPE",
            "message": "Data generation is only available for live sandboxes. Virtual sandboxes do not support this feature."
        })

    membership = db.query(Membership).filter(Membership.user_id == current_user.id).first()
    tenant_id = membership.tenant_id if membership else None
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    company_name = tenant.name if tenant else "Unknown Company"

    # Store data generation request in sandbox internal_notes
    data_gen_request = f"\n[{datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')}] Data Generation Request by {current_user.email}"
    if payload.notes:
        data_gen_request += f"\nNotes: {payload.notes}"
    
    if sandbox.internal_notes:
        sandbox.internal_notes += data_gen_request
    else:
        sandbox.internal_notes = data_gen_request
    
    sandbox.data_gen_requested = True
    db.commit()
    db.refresh(sandbox)

    ticket_id = None
    ticket_number = None
    try:

        # Data Generation request
        ticket_data = TicketCreate(
            title=f"Data Generation Request: {sandbox.system_name} — {company_name}",
            description=(
                f"Additional test data generation requested.\n\n"
                f"Requested By:   {current_user.email}\n"
                f"Notes:          {payload.notes or 'N/A'}"
            ),
            priority=PriorityEnum.HIGH,
            module_reference=ModuleReference(
                module=ModuleEnum.LAB,
                resource_type="sandbox-data-generation-request",
            ),
            force_create=True  # Allow multiple data generation requests for same sandbox
        )
        ticket_result = TicketService(db).create_ticket(
            ticket_data=ticket_data,
            tenant_id=tenant_id,
            user_id=current_user.id,
            background_tasks=background_tasks
        )
        ticket_id = getattr(ticket_result, "ticket_id", None) or getattr(ticket_result, "existing_ticket_id", None)
        ticket_obj = getattr(ticket_result, "ticket", None) or getattr(ticket_result, "existing_ticket", None)
        ticket_number = getattr(ticket_obj, "ticket_number", None) if ticket_obj else None
    except Exception as e:
        logger.error(f"Ticket creation failed: {e}")

    try:
        SUPERADMIN_EMAIL = os.getenv("SUPERADMIN_EMAIL")
        recipients = []
        if SMTP_USER:
            recipients.append(SMTP_USER)
        if SUPERADMIN_EMAIL and SUPERADMIN_EMAIL != SMTP_USER:
            recipients.append(SUPERADMIN_EMAIL)
        if recipients:
            subject = f"Data Generation Request: {sandbox.system_name} — {company_name}"
            text_body, html_body = _build_lab_notification_email(
                title="Data Generation Request",
                system_name=sandbox.system_name or "your lab",
                intro="Additional test data generation has been requested.",
                fields=[
                    ("Ticket", ticket_number or "N/A"),
                    ("Priority", "HIGH"),
                    ("Requested By", current_user.email),
                    ("Notes", payload.notes or "N/A"),
                ],
            )
            send_html_email_async(recipients, subject, text_body, html_body)
    except Exception as e:
        logger.error(f"Email failed: {e}")

    return {
        "message": "Data generation request submitted",
        "ticket_id": ticket_number or ticket_id,
        "sandbox_id": sandbox.id
    }

# ─────────────────────────────────────────
# SANDBOX ACTIVATION (called when ticket is resolved)
# ─────────────────────────────────────────

@router.post("/sandbox/activate-by-ticket/{ticket_id}")
def activate_sandbox_by_ticket(
    ticket_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin)
):
    """
    Activate a sandbox when its linked ticket is resolved.
    Updates sandbox status from requested/pending to running.
    Called by superadmin when resolving a lab request ticket.
    """
    
    if not user.superadmin:
        raise HTTPException(status_code=403, detail={"error": "UNAUTHORIZED"})
    
    # Find sandbox linked to this ticket
    sandbox = db.query(Sandbox).filter(Sandbox.ticket_id == ticket_id).first()
    
    if not sandbox:
        raise HTTPException(status_code=404, detail={
            "error": "SANDBOX_NOT_FOUND",
            "message": f"No sandbox found linked to ticket {ticket_id}"
        })
    
    if sandbox.status in ['requested', 'pending', 'syncing']:
        sandbox.status = 'running'
        sandbox.activated_at = datetime.utcnow()
        db.commit()
        db.refresh(sandbox)
        
        return {
            "ok": True,
            "sandbox_id": sandbox.id,
            "system_name": sandbox.system_name,
            "status": sandbox.status,
            "message": f"Sandbox {sandbox.system_name} activated successfully"
        }
    else:
        return {
            "ok": False,
            "sandbox_id": sandbox.id,
            "status": sandbox.status,
            "message": f"Sandbox is already in '{sandbox.status}' status"
        }

# ─────────────────────────────────────────
# SANDBOX — ENDPOINTS
# ─────────────────────────────────────────
# All endpoint data is now loaded from the Excel sheet and stored in the database
# No hardcoded dummy data

@router.get("/sandbox/{sandbox_id}/endpoints")
def get_sandbox_endpoints(
    sandbox_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get available API endpoints for a virtual sandbox."""
    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    if sandbox.sandbox_type != "virtual":
        raise HTTPException(status_code=400, detail={
            "error": "NOT_VIRTUAL",
            "message": "Endpoints are only available for virtual sandboxes"
        })

    # # Get endpoints by category
    # category = sandbox.connector_type or "SIEM"
    # endpoints = SYSTEM_ENDPOINTS.get(category, SYSTEM_ENDPOINTS.get("SIEM", []))

    # # Build full URLs using environment_details or a default base URL
    # base_url = sandbox.environment_details or f"https://lab-{sandbox_id[:8]}.connectx.io"

    # return {
    #     "sandbox_id": sandbox.id,
    #     "system_name": sandbox.system_name,
    #     "category": category,
    #     "base_url": base_url,
    #     "endpoints": [
    #         {
    #             "method": ep["method"],
    #             "path": ep["path"],
    #             "full_url": f"{base_url}{ep['path']}",
    #             "description": ep["description"],
    #             "mcp_tool": ep["mcp_tool"],
    #         }
    #         for ep in endpoints
    #     ]
    # }


    category = sandbox.connector_type or "Other"
    
    # Get the system to retrieve url_endpoints from Excel
    system = db.query(System).filter(System.name == sandbox.system_name).first()
    
    # Use access_url (set by superadmin on approval) as the base URL - same as View Access
    # This ensures Endpoints list shows the same URL as View Access modal
    base_url = sandbox.access_url or sandbox.environment_url or sandbox.environment_details or None

    # Use custom endpoints if saved, else get from system's url_endpoints (from Excel)
    if sandbox.custom_endpoints:
        endpoints = json.loads(sandbox.custom_endpoints)
    else:
        # Get endpoints from the system table (loaded from Excel)
        if system and system.url_endpoints:
            try:
                endpoints = json.loads(system.url_endpoints)
            except:
                endpoints = []
        else:
            endpoints = []

    return {
        "sandbox_id": sandbox.id,
        "system_name": sandbox.system_name,
        "category": category,
        "base_url": base_url,
        "is_custom": bool(sandbox.custom_endpoints),
        "endpoints": [
            {
                "method": ep.get("method", "GET"),
                "path": ep.get("path", ""),
                "full_url": f"{base_url}{ep.get('path', '')}",
                "description": ep.get("description", ""),
                "mcp_tool": ep.get("mcp_tool", ""),
                "name": ep.get("name", ""),
            }
            for ep in endpoints
        ]
    }



@router.put("/sandbox/{sandbox_id}/endpoints")
def update_sandbox_endpoints(
    sandbox_id: str,
    payload: UpdateEndpointsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Save custom endpoints for a virtual sandbox."""

    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    if sandbox.sandbox_type != "virtual":
        raise HTTPException(status_code=400, detail={"error": "NOT_VIRTUAL"})

    membership = db.query(Membership).filter(
        Membership.user_id == current_user.id,
        Membership.tenant_id == sandbox.tenant_id
    ).first()

    is_admin = membership and getattr(membership, 'role', None) in ('admin', 'org_admin', 'ADMIN')
    is_super = getattr(current_user, 'superadmin', False)

    if not (is_admin or is_super):
        raise HTTPException(status_code=403, detail={
            "error": "FORBIDDEN",
            "message": "Only admins can directly update endpoints. Regular users must submit a request."
        })

    if not payload.endpoints:
        raise HTTPException(status_code=400, detail={
            "error": "ENDPOINTS_REQUIRED",
            "message": "Endpoints list cannot be empty"
        })

    sandbox.custom_endpoints = json.dumps([ep.dict() for ep in payload.endpoints])
    db.commit()

    return {
        "ok": True,
        "message": f"Saved {len(payload.endpoints)} endpoints",
        "sandbox_id": sandbox.id
    }

@router.get("/systems/endpoints")
def get_default_endpoints_by_category(
    category: str = Query("SIEM"),
    db: Session = Depends(get_db)
):
    """Get default endpoints for a system category - returns empty as all data is now in Excel/DB."""
    # All endpoint data is now loaded from Excel sheet and stored in system.url_endpoints
    # This endpoint is deprecated but kept for backward compatibility
    return {
        "category": category,
        "endpoints": []
    }

@router.post("/sandbox/{sandbox_id}/modify-endpoints")
def modify_endpoints(
    sandbox_id: str,
    payload: ModifyEndpointsRequest,
    background_tasks: BackgroundTasks = BackgroundTasks(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Request changes to sandbox endpoints."""

    sandbox = db.query(Sandbox).filter(Sandbox.id == sandbox_id).first()
    if not sandbox:
        raise HTTPException(status_code=404, detail={"error": "SANDBOX_NOT_FOUND"})

    membership = db.query(Membership).filter(Membership.user_id == current_user.id).first()
    tenant_id = membership.tenant_id if membership else None
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    company_name = tenant.name if tenant else "Unknown Company"

    # Get current endpoints count from sandbox or system
    
    endpoints_count = 0
    if sandbox.custom_endpoints:
        try:
            endpoints = json.loads(sandbox.custom_endpoints)
            endpoints_count = len(endpoints) if isinstance(endpoints, list) else 0
        except Exception as e:
            logger.error(f"Failed to parse sandbox custom_endpoints: {e}")
    else:
        # Get from system table
        system = db.query(System).filter(System.name == sandbox.system_name).first()
        if system and system.url_endpoints:
            try:
                endpoints = json.loads(system.url_endpoints)
                endpoints_count = len(endpoints) if isinstance(endpoints, list) else 0
            except Exception as e:
                logger.error(f"Failed to parse system url_endpoints: {e}")

    # Store proposed endpoints in pending_endpoints field
    if payload.proposed_endpoints:
        sandbox.pending_endpoints = json.dumps(payload.proposed_endpoints)
    
    sandbox.endpoints_change_requested = True
    db.commit()

    # Build a human-readable summary of proposed endpoints for both ticket
    # description and the superadmin email.
    if payload.proposed_endpoints:
        endpoint_lines = []
        for ep in payload.proposed_endpoints:
            if isinstance(ep, dict):
                method = ep.get("method", "")
                path = ep.get("path", "")
                desc = ep.get("description", "")
                endpoint_lines.append(f"  - {method} {path} — {desc}".rstrip(" —"))
            else:
                endpoint_lines.append(f"  - {ep}")
        endpoints_summary = "\n".join(endpoint_lines)
    else:
        endpoints_summary = "N/A"

    ticket_number = None
    try:

        # Modify Endpoints request
        ticket_data = TicketCreate(
            title=f"Modify Endpoints Request: {sandbox.system_name} — {company_name}",
            description=(
                f"Endpoint modification requested.\n\n"
                f"Requested By:      {current_user.email}\n"
                f"Updated Endpoints:\n{endpoints_summary}"
            ),
            priority=PriorityEnum.HIGH,
            module_reference=ModuleReference(
                module=ModuleEnum.LAB,
                resource_type="sandbox-modify-endpoints-request",
            ),
            force_create=True  # Allow multiple modify requests for same sandbox
        )
        ticket_result = TicketService(db).create_ticket(
            ticket_data=ticket_data,
            tenant_id=tenant_id,
            user_id=current_user.id,
            background_tasks=background_tasks
        )
        # Prefer the human-friendly CX-XXXX number over the internal UUID.
        ticket_obj = getattr(ticket_result, "ticket", None) or getattr(ticket_result, "existing_ticket", None)
        ticket_number = getattr(ticket_obj, "ticket_number", None) if ticket_obj else None
    except Exception as e:
        logger.error(f"Ticket creation failed: {e}")

    try:
        SUPERADMIN_EMAIL = os.getenv("SUPERADMIN_EMAIL")
        recipients = []
        if SMTP_USER:
            recipients.append(SMTP_USER)
        if SUPERADMIN_EMAIL and SUPERADMIN_EMAIL != SMTP_USER:
            recipients.append(SUPERADMIN_EMAIL)
        if recipients:
            subject = f"Modify Endpoints Request: {sandbox.system_name} — {company_name}"
            # Build readable list of endpoints for the HTML/text body
            endpoint_items = []
            if payload.proposed_endpoints:
                for ep in payload.proposed_endpoints:
                    if isinstance(ep, dict):
                        method = ep.get("method", "")
                        path = ep.get("path", "")
                        desc = ep.get("description", "")
                        endpoint_items.append(
                            f"{method} {path} — {desc}".rstrip(" —")
                        )
                    else:
                        endpoint_items.append(str(ep))

            text_body, html_body = _build_lab_notification_email(
                title="Modify Endpoints Request",
                system_name=sandbox.system_name or "your lab",
                intro="Endpoint modification has been requested.",
                fields=[
                    ("Ticket", ticket_number or "N/A"),
                    ("Priority", "HIGH"),
                    ("Requested By", current_user.email),
                ],
                list_title="Updated Endpoints",
                list_items=endpoint_items or ["N/A"],
            )
            send_html_email_async(recipients, subject, text_body, html_body)
    except Exception as e:
        logger.error(f"Email failed: {e}")

    return {
        "message": "Endpoint modification request submitted",
        "ticket_id": ticket_number,
        "sandbox_id": sandbox.id
    }
