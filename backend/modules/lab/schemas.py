# modules/lab/schemas.py - Lab module specific schemas
from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List, Literal
from datetime import datetime
from uuid import UUID

class ValidationCreate(BaseModel):
    connector_id: str
    config: Dict[str, Any]
    test_type: Optional[str] = "full"


class ValidationResponse(BaseModel):
    id: str
    tenant_id: str
    connector_id: str
    status: str
    created_at: datetime
    completed_at: Optional[datetime] = None
    created_by: str
    test_results: Optional[Dict[str, Any]] = None
    config: Dict[str, Any]


class ValidationResult(BaseModel):
    test_name: str
    status: str
    message: Optional[str] = None
    duration_ms: Optional[int] = None
    details: Optional[Dict[str, Any]] = None


class ValidationSummary(BaseModel):
    total_tests: int
    passed: int
    failed: int
    skipped: int
    success_rate: float
    total_duration_ms: int


class ConnectorValidationRequest(BaseModel):
    connector_id: str
    validation_config: Dict[str, Any]
    test_suite: Optional[str] = "standard"


class ConnectorValidationResponse(BaseModel):
    ok: bool
    validation_id: str
    connector_id: str
    status: str
    test_results: Dict[str, Any]
    completed_at: datetime
    summary: ValidationSummary

# ============================================================================
# REQUEST SCHEMAS
# ============================================================================

class VirtualSandboxRequest(BaseModel):
    """Virtual sandbox request - org_admin"""
    sandbox_type: Literal["virtual"]
    system_name: str = Field(..., min_length=1, max_length=200)
    connector_type: Literal["SIEM", "SOAR", "EDR", "ITSM", "IAM", "Other"]
    description: str = Field(..., min_length=1)
    selected_endpoints: Optional[list] = None
    custom_data_volume: Optional[int] = None
    priority: Optional[str] = None
    due_date: Optional[str] = None


class LiveSandboxRequest(BaseModel):
    """Live sandbox request - org_admin"""
    sandbox_type: Literal["live"]
    system_name: str = Field(..., min_length=1, max_length=200)
    environment_url: str = Field(..., max_length=500)
    username: Optional[str] = None
    password: Optional[str] = None
    credentials: Optional[str] = None  # Keep for backward compatibility
    description: Optional[str] = None
    dataset_size: Literal["small", "medium", "large"]
    environment_type: Literal["virtual", "live"]


class SandboxUpdateRequest(BaseModel):
    """Update sandbox - super_admin only"""
    status: Optional[Literal["active", "inactive", "terminated"]] = None
    environment_details: Optional[str] = None
    internal_notes: Optional[str] = None


class SystemCreateRequest(BaseModel):
    """Create system - super_admin only"""
    tenant_id: UUID
    name: str = Field(..., min_length=1, max_length=200)
    category: Literal["SIEM", "SOAR", "EDR", "ITSM", "IAM", "Other"]
    logo_url: Optional[str] = Field(None, max_length=500)
    description: Optional[str] = None
    supports_virtual: bool = True
    supports_live: bool = True


class SystemUpdateRequest(BaseModel):
    """Update system - super_admin only"""
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    category: Optional[Literal["SIEM", "SOAR", "EDR", "ITSM", "IAM", "Other"]] = None
    logo_url: Optional[str] = Field(None, max_length=500)
    description: Optional[str] = None
    supports_virtual: Optional[bool] = None
    supports_live: Optional[bool] = None
    is_active: Optional[bool] = None

class DataGenerationRequest(BaseModel):
    notes: Optional[str] = None


class ModifyEndpointsRequest(BaseModel):
    notes: Optional[str] = None
    proposed_endpoints: Optional[List[Dict[str, Any]]] = []


class SandboxApproveRequest(BaseModel):
    """Approve sandbox with access credentials - superadmin only.

    The password collected here is encrypted at rest (AES-256 / Fernet) and is
    NEVER returned by any user-facing endpoint. It is only re-materialized
    server-side when delivering credentials to the requesting user via email.
    """
    access_url: str = Field(..., min_length=1, max_length=500)
    access_username: str = Field(..., min_length=1, max_length=200)
    access_password: str = Field(..., min_length=4, max_length=200)


class SandboxAccessUpdateRequest(BaseModel):
    """Update access URL/username (and optionally password) for an active sandbox."""
    access_url: str = Field(..., min_length=1, max_length=500)
    access_username: str = Field(..., min_length=1, max_length=200)
    access_password: Optional[str] = Field(None, min_length=4, max_length=200)


# ============================================================================
# RESPONSE SCHEMAS
# ============================================================================

class SandboxCreateResponse(BaseModel):
    """Response after creating sandbox request"""
    id: UUID
    sandbox_type: Literal["virtual", "live"]
    system_name: str
    status: str
    ticket_id: Optional[UUID] = None
    created_at: datetime

    class Config:
        from_attributes = True


class SandboxListItem(BaseModel):
    """Sandbox in list view - org_admin/org_user"""
    id: UUID
    sandbox_type: Literal["virtual", "live"]
    system_name: str
    status: str
    activated_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        from_attributes = True


class SandboxDetailResponse(BaseModel):
    """Sandbox detail - org_admin/org_user (NO credentials/internal_notes)"""
    id: UUID
    sandbox_type: Literal["virtual", "live"]
    system_name: str
    status: str
    
    # Virtual sandbox fields
    connector_type: Optional[str] = None
    description: Optional[str] = None
    
    # Live sandbox fields
    environment_url: Optional[str] = None
    integration_goal: Optional[str] = None
    dataset_size: Optional[str] = None
    environment_type: Optional[str] = None
    
    # Common fields
    environment_details: Optional[str] = None  # Only when status=active
    ticket_id: Optional[UUID] = None
    activated_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        from_attributes = True


class SandboxAdminDetailResponse(BaseModel):
    """Full sandbox detail - super_admin only (includes credentials)"""
    id: UUID
    tenant_id: UUID
    sandbox_type: Literal["virtual", "live"]
    system_name: str
    status: str
    requested_by: UUID
    
    # Virtual sandbox fields
    connector_type: Optional[str] = None
    description: Optional[str] = None
    
    # Live sandbox fields
    environment_url: Optional[str] = None
    credentials: Optional[str] = None  # Decrypted for super_admin
    integration_goal: Optional[str] = None
    dataset_size: Optional[str] = None
    environment_type: Optional[str] = None
    
    # Admin fields
    environment_details: Optional[str] = None
    internal_notes: Optional[str] = None
    ticket_id: Optional[UUID] = None
    
    # Timestamps
    activated_at: Optional[datetime] = None
    terminated_at: Optional[datetime] = None
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class SandboxAdminListItem(BaseModel):
    """Sandbox in admin list - super_admin only"""
    id: UUID
    tenant_id: UUID
    tenant_name: Optional[str] = None
    sandbox_type: Literal["virtual", "live"]
    system_name: str
    status: str
    requested_by: str  # Email of requester
    created_at: datetime

    class Config:
        from_attributes = True


class SystemResponse(BaseModel):
    """System in library - org_admin/org_user"""
    id: UUID
    name: str
    category: str
    logo_url: Optional[str] = None
    description: Optional[str] = None
    api_link: Optional[str] = None
    url_endpoints: Optional[str] = None
    supports_virtual: bool
    supports_live: bool

    class Config:
        from_attributes = True


class SystemAdminResponse(BaseModel):
    """System detail - super_admin"""
    id: UUID
    tenant_id: UUID
    name: str
    category: str
    logo_url: Optional[str] = None
    description: Optional[str] = None
    supports_virtual: bool
    supports_live: bool
    is_active: bool
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class CredentialLinkResponse(BaseModel):
    """Public credential link response - NO AUTH"""
    sandbox_id: UUID
    system_name: str
    environment_url: str
    credentials: str  # Decrypted
    expires_at: datetime

    class Config:
        from_attributes = True


class ResendCredentialsResponse(BaseModel):
    """Response after resending credentials - super_admin"""
    sandbox_id: UUID
    sent_to: str
    expires_at: datetime


class TerminationResponse(BaseModel):
    """Response after requesting termination"""
    id: UUID
    status: Literal["pending_termination"]

    class Config:
        from_attributes = True


# ============================================================================
# PAGINATED RESPONSES
# ============================================================================

class PaginatedSandboxList(BaseModel):
    """Paginated sandbox list"""
    data: list[SandboxListItem]
    total: int
    page: int
    limit: int
    total_pages: int


class PaginatedSandboxAdminList(BaseModel):
    """Paginated admin sandbox list"""
    data: list[SandboxAdminListItem]
    total: int
    page: int
    limit: int
    total_pages: int


class PaginatedSystemList(BaseModel):
    """Paginated system list"""
    data: list[SystemResponse]
    total: int
    page: int
    limit: int
    total_pages: int


class PaginatedSystemAdminList(BaseModel):
    """Paginated admin system list"""
    data: list[SystemAdminResponse]
    total: int
    page: int
    limit: int
    total_pages: int

# ─────────────────────────────────────────
# SANDBOX REQUEST SCHEMAS (what comes IN)
# ─────────────────────────────────────────

class SandboxCreate(BaseModel):
    sandbox_type: str                    # "virtual" | "live"
    system_name: str

    # Priority field: low | medium | high
    priority: Optional[str] = "high"

    # Virtual sandbox fields
    description: Optional[str] = None
    selected_endpoints: Optional[List[Dict[str, Any]]] = None
    custom_data_volume: Optional[int] = None 

    # Virtual sandbox fields
    connector_type: Optional[str] = None

    # Common new fields
    due_date: str                         # e.g. "2026-04-01" - now mandatory
    number_of_pages: Optional[int] = None
    data_volume: Optional[str] = None
    environment_type: Optional[str] = None


class SandboxAdminUpdate(BaseModel):
    status: Optional[str] = None          # active | inactive | terminated
    environment_details: Optional[str] = None
    internal_notes: Optional[str] = None

class EndpointItem(BaseModel):
    method: str
    path: str
    description: Optional[str] = ""
    mcp_tool: Optional[str] = ""

class UpdateEndpointsRequest(BaseModel):
    endpoints: list[EndpointItem]

class CredentialsSubmitRequest(BaseModel):
    system_name: str
    url: Optional[str] = None
    username: Optional[str] = None
    password: Optional[str] = None

# ─────────────────────────────────────────
# SANDBOX RESPONSE SCHEMAS (what goes OUT)
# ─────────────────────────────────────────

class SandboxResponse(BaseModel):
    id: str
    sandbox_type: str
    system_name: str
    status: str
    ticket_id: Optional[str] = None
    created_at: datetime
    api_link: Optional[str] = None
    url_endpoints: Optional[str] = None

    class Config:
        from_attributes = True


class SandboxDetailResponse(BaseModel):
    id: str
    sandbox_type: str
    system_name: str
    status: str
    environment_url: Optional[str] = None
    integration_goal: Optional[str] = None
    environment_details: Optional[str] = None
    activated_at: Optional[datetime] = None
    ticket_id: Optional[str] = None
    created_at: datetime

    # NOTE: credentials_enc and internal_notes are NEVER here

    class Config:
        from_attributes = True


class SandboxAdminDetailResponse(BaseModel):
    id: str
    tenant_id: str
    sandbox_type: str
    system_name: str
    status: str
    environment_url: Optional[str] = None
    credentials: Optional[str] = None    # decrypted — only for super_admin
    integration_goal: Optional[str] = None
    environment_details: Optional[str] = None
    internal_notes: Optional[str] = None  # only for super_admin
    connector_type: Optional[str] = None
    description: Optional[str] = None
    dataset_size: Optional[str] = None
    environment_type: Optional[str] = None
    activated_at: Optional[datetime] = None
    terminated_at: Optional[datetime] = None
    ticket_id: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ─────────────────────────────────────────
# SYSTEM SCHEMAS
# ─────────────────────────────────────────

class SystemCreate(BaseModel):
    tenant_id: Optional[str] = None
    name: str
    category: str
    version: Optional[str] = None
    logo_url: Optional[str] = None
    description: Optional[str] = None
    api_link: Optional[str] = None
    url_endpoints: Optional[str] = None
    supports_virtual: bool = True
    supports_live: bool = True


class SystemUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    version: Optional[str] = None
    logo_url: Optional[str] = None
    description: Optional[str] = None
    api_link: Optional[str] = None
    access_username: Optional[str] = None
    url_endpoints: Optional[str] = None
    supports_virtual: Optional[bool] = None
    supports_live: Optional[bool] = None
    is_active: Optional[bool] = None


class SystemResponse(BaseModel):
    id: str
    name: str
    category: str
    logo_url: Optional[str] = None
    description: Optional[str] = None
    api_link: Optional[str] = None
    access_username: Optional[str] = None
    url_endpoints: Optional[str] = None
    supports_virtual: bool
    supports_live: bool

    class Config:
        from_attributes = True


# ─────────────────────────────────────────
# CREDENTIAL LINK SCHEMA
# ─────────────────────────────────────────

class CredentialLinkResponse(BaseModel):
    sandbox_id: str
    system_name: str
    environment_url: Optional[str] = None
    credentials: str       # decrypted credentials
    expires_at: datetime


# ─────────────────────────────────────────
# PAGINATION WRAPPER
# ─────────────────────────────────────────

class PaginatedResponse(BaseModel):
    data: list
    total: int
    page: int
    limit: int
    total_pages: int