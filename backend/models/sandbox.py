# models/sandbox.py - Lab related models
import uuid
from sqlalchemy import Column, String, Text, Boolean, DateTime, ForeignKey
from sqlalchemy.sql import func
from .base import Base

def gen_uuid():
    return str(uuid.uuid4())

class Sandbox(Base):
    __tablename__ = "sandboxes"

    id                  = Column(String, primary_key=True, default=gen_uuid)
    tenant_id           = Column(String, ForeignKey("tenants.id"), nullable=False)
    system_id           = Column(String, ForeignKey("systems.id"), nullable=True)
    sandbox_type        = Column(String(10), nullable=False)   # virtual | live
    status              = Column(String(30), nullable=False, default="pending")
    requested_by        = Column(String, ForeignKey("users.id"), nullable=False)
    system_name         = Column(String(200), nullable=False)
    
    # Virtual sandbox fields
    connector_type      = Column(String(50), nullable=True)
    description         = Column(Text, nullable=True)
    number_of_pages     = Column(String(50), nullable=True)
    environment_details = Column(Text, nullable=True)   # super_admin fills

    # Live sandbox fields
    environment_url     = Column(String(500), nullable=True)
    credentials_enc     = Column(Text, nullable=True)   # AES-256 encrypted
    integration_goal    = Column(Text, nullable=True)
    dataset_size        = Column(String(20), nullable=True)
    environment_type    = Column(String(30), nullable=True)

    priority            = Column(String(20), nullable=True, default="high")
    due_date            = Column(String(20), nullable=True)   # stored as "YYYY-MM-DD"
    data_volume         = Column(String(50), nullable=True)

    # Super admin only
    internal_notes      = Column(Text, nullable=True)

    # Custom endpoints (JSON stored as Text)
    custom_endpoints    = Column(Text, nullable=True)

    pending_endpoints = Column(Text, nullable=True)

    # Request Access fields
    selected_endpoints  = Column(Text, nullable=True)  # JSON list of selected endpoints
    custom_data_volume  = Column(Text, nullable=True)  # Custom data volume request

    # Add after custom_data_volume
    data_gen_requested        = Column(Boolean, default=False, nullable=True)
    endpoints_change_requested = Column(Boolean, default=False, nullable=True)

    # Linked ticket
    ticket_id           = Column(String, nullable=True)

    # Access credentials (set by superadmin on approval)
    access_url          = Column(String(500), nullable=True)
    access_username     = Column(String(200), nullable=True)

    # Timestamps
    activated_at        = Column(DateTime, nullable=True)
    terminated_at       = Column(DateTime, nullable=True)
    created_at          = Column(DateTime, server_default=func.now())
    updated_at          = Column(DateTime, server_default=func.now(), onupdate=func.now())


class SandboxCredentialLink(Base):
    __tablename__ = "sandbox_credential_links"

    id          = Column(String, primary_key=True, default=gen_uuid)
    sandbox_id  = Column(String, ForeignKey("sandboxes.id"), nullable=False)
    tenant_id   = Column(String, ForeignKey("tenants.id"), nullable=False)
    token       = Column(String, unique=True, nullable=False)
    expires_at  = Column(DateTime, nullable=False)
    is_revoked  = Column(Boolean, default=False, nullable=False)
    accessed_at = Column(DateTime, nullable=True)
    created_at  = Column(DateTime, server_default=func.now())


class SandboxAuditLog(Base):
    __tablename__ = "sandbox_audit_logs"

    id          = Column(String, primary_key=True, default=gen_uuid)
    sandbox_id  = Column(String, ForeignKey("sandboxes.id"), nullable=False)
    tenant_id   = Column(String, ForeignKey("tenants.id"), nullable=False)
    actor_id    = Column(String, ForeignKey("users.id"), nullable=False)
    action      = Column(String(30), nullable=False)
    from_status = Column(String(30), nullable=True)
    to_status   = Column(String(30), nullable=True)
    notes       = Column(Text, nullable=True)
    created_at  = Column(DateTime, server_default=func.now())