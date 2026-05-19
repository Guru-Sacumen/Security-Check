# modules/support/schemas.py - Support module Pydantic schemas
from pydantic import BaseModel, Field, field_validator, ConfigDict, field_serializer
from typing import Optional, Dict, Any, List
from datetime import datetime, timezone
from enum import Enum


def serialize_datetime(dt: Optional[datetime]) -> Optional[str]:
    """
    Serialize datetime to ISO format with UTC timezone.
    
    Args:
        dt: datetime object (naive or aware)
        
    Returns:
        str: ISO format string with 'Z' suffix for UTC
    """
    if dt is None:
        return None
    # If datetime is naive, assume it's UTC
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    dt = dt.astimezone(timezone.utc)
    
    return dt.isoformat().replace('+00:00', 'Z')


class ClosureReasonEnum(str, Enum):
    RESOLVED = "resolved"
    NOT_REPRODUCIBLE = "not_reproducible"
    DUPLICATE = "duplicate"
    OUT_OF_SCOPE = "out_of_scope"
    USER_CANCELLED = "user_cancelled"
    WONT_FIX = "wont_fix"
    DEFERRED = "deferred"


class PriorityEnum(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class StatusCategoryEnum(str, Enum):
    TODO = "TODO"
    IN_PROGRESS = "IN_PROGRESS"
    RESOLVED = "RESOLVED"
    CLOSED = "CLOSED"


class StatusEnum(str, Enum):
    BACKLOG = "Backlog"
    TODO = "To Do"
    IN_PROGRESS = "In Progress"
    RESOLVED = "Resolved"
    CLOSED = "Closed"


# Mapping from database values to display values
STATUS_DB_TO_DISPLAY = {
    "BACKLOG": "Backlog",
    "TO_DO": "To Do",
    "IN_PROGRESS": "In Progress",
    "RESOLVED": "Resolved",
    "CLOSED": "Closed",
}

# Mapping from display values to database values
STATUS_DISPLAY_TO_DB = {v: k for k, v in STATUS_DB_TO_DISPLAY.items()}


class VisibilityEnum(str, Enum):
    INTERNAL = "internal"
    USER = "user"


class ModuleEnum(str, Enum):
    """Module enum with display-friendly values."""
    PRE_BUILT_CONNECTORS = "Pre-Built Connectors"
    LAB = "Lab"
    AUTOMATED_TESTING = "Automated Testing"
    AGENTIC_MONITOR = "Agentic Monitor"
    SUPPORT = "Support"


# Backward compatibility: Map old DB values to new enum values
MODULE_DB_TO_DISPLAY = {
    "pre_built_connectors": "Pre-Built Connectors",
    "lab": "Lab",
    "automated_testing": "Automated Testing",
    "agentic_monitor": "Agentic Monitor",
    "support": "Support",
    # Also support lowercase variants
    "pre-built-connectors": "Pre-Built Connectors",
    "integration_library": "Pre-Built Connectors",
}

# Map new display values to old DB values (for queries)
MODULE_DISPLAY_TO_DB = {v: k for k, v in MODULE_DB_TO_DISPLAY.items() if k == v.lower().replace(" ", "_").replace("-", "_")}
# Ensure all display values map correctly
MODULE_DISPLAY_TO_DB = {
    "Pre-Built Connectors": "pre_built_connectors",
    "Lab": "lab",
    "Automated Testing": "automated_testing",
    "Agentic Monitor": "agentic_monitor",
    "Support": "support",
}


# ============================================================================
# MODULE REFERENCE CONFIGURATION - Backend-driven validation rules
# ============================================================================

# Allowed resource types per module (None means any resource_type is allowed)
MODULE_RESOURCE_TYPES: Dict[str, Optional[List[str]]] = {
    "Pre-Built Connectors": ["api", "connector_request", "connector_access"],
    "Lab": ["sandbox", "environment", "instance"],
    "Automated Testing": ["test", "test_suite", "test_run", "assertion"],
    "Agentic Monitor": ["endpoint", "monitor", "alert", "health_check"],
    "Support": None,  # Support module doesn't require resource_type
}

# Modules that require resource_type and resource_id (automatic ticket creation)
MODULES_REQUIRING_RESOURCE = ["Pre-Built Connectors", "Lab", "Automated Testing", "Agentic Monitor"]

# Modules that allow manual ticket creation (no resource required)
MODULES_MANUAL_CREATION = ["Support"]


class ModuleReference(BaseModel):
    """
    Reference to source module for ticket creation.
    
    Structure:
        {
            "module": "Lab",           # Required: Module name (enum value)
            "resource_type": "sandbox", # Required for automatic tickets, optional for manual
            "resource_id": "uuid"       # Required for automatic tickets, optional for manual
        }
    
    Validation Rules:
        - module: Required, must be a valid ModuleEnum value
        - resource_type: Required for automatic tickets (Lab, Connectors, etc.)
        - resource_id: Required for automatic tickets
        - For Support module (manual tickets): resource_type and resource_id are optional
    """
    module: ModuleEnum
    resource_type: Optional[str] = None
    resource_id: Optional[str] = None

    model_config = ConfigDict(use_enum_values=True)

    @field_validator('module', mode='before')
    @classmethod
    def normalize_module(cls, v):
        """Convert old DB values to new display values for backward compatibility."""
        if isinstance(v, str):
            # Handle lowercase/snake_case variants
            normalized = v.lower().replace("-", "_").replace(" ", "_")
            # Check direct mapping first
            if v in MODULE_DB_TO_DISPLAY:
                return MODULE_DB_TO_DISPLAY[v]
            # Check normalized version
            if normalized in MODULE_DB_TO_DISPLAY:
                return MODULE_DB_TO_DISPLAY[normalized]
            # Check if it's already a valid display value
            try:
                ModuleEnum(v)
                return v
            except ValueError:
                pass
        return v

    @field_validator('resource_type')
    @classmethod
    def validate_resource_type(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if len(v) == 0:
                raise ValueError("resource_type cannot be empty string")
            # Normalize to lowercase for consistency
            return v.lower()
        return None

    @field_validator('resource_id')
    @classmethod
    def validate_resource_id(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if len(v) == 0:
                raise ValueError("resource_id cannot be empty string")
        return v if v else None

    def validate_for_automatic_creation(self) -> None:
        """
        Validate that module_reference has required fields for automatic ticket creation.
        Raises ValueError if validation fails.
        """
        module_value = self.module.value if isinstance(self.module, ModuleEnum) else self.module
        
        if module_value in MODULES_REQUIRING_RESOURCE:
            if not self.resource_type:
                raise ValueError(f"resource_type is required for module '{module_value}'")
            if not self.resource_id:
                raise ValueError(f"resource_id is required for module '{module_value}'")
            
            # Validate resource_type against allowed types for this module
            allowed_types = MODULE_RESOURCE_TYPES.get(module_value)
            if allowed_types and self.resource_type not in allowed_types:
                raise ValueError(
                    f"Invalid resource_type '{self.resource_type}' for module '{module_value}'. "
                    f"Allowed types: {', '.join(allowed_types)}"
                )

    def is_automatic_ticket(self) -> bool:
        """Check if this module_reference represents an automatic ticket."""
        module_value = self.module.value if isinstance(self.module, ModuleEnum) else self.module
        return module_value in MODULES_REQUIRING_RESOURCE and self.resource_type and self.resource_id

    def is_manual_ticket(self) -> bool:
        """Check if this module_reference represents a manual ticket."""
        return not self.is_automatic_ticket()

    def get_display_name(self) -> str:
        """Get human-readable display name for the module reference."""
        module_value = self.module.value if isinstance(self.module, ModuleEnum) else self.module
        if self.resource_type and self.resource_id:
            return f"{module_value} - {self.resource_type}"
        return module_value

    def to_db_format(self) -> Dict[str, Any]:
        """Convert to database storage format (JSON-serializable dict)."""
        module_value = self.module.value if isinstance(self.module, ModuleEnum) else self.module
        return {
            "module": module_value,
            "resource_type": self.resource_type,
            "resource_id": self.resource_id,
        }

    @classmethod
    def from_db(cls, data: Optional[Dict[str, Any]]) -> Optional['ModuleReference']:
        """Create ModuleReference from database JSON data."""
        if not data:
            return None
        try:
            return cls(**data)
        except Exception:
            # Return None for invalid data (backward compatibility)
            return None


class TicketCreate(BaseModel):
    title: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1, max_length=10000)
    priority: PriorityEnum = PriorityEnum.MEDIUM
    due_date: Optional[datetime] = Field(None, description="Due date for the ticket (optional)")
    module_reference: Optional[ModuleReference] = None
    metadata: Optional[Dict[str, Any]] = None
    force_create: bool = False

    @field_validator('priority', mode='before')
    @classmethod
    def normalize_priority(cls, v):
        """Normalize priority value to uppercase to handle case variations."""
        if isinstance(v, str):
            return v.upper()
        return v

    @field_validator('title', mode='before')
    @classmethod
    def truncate_title(cls, v: str) -> str:
        if isinstance(v, str):
            v = v.strip()
            if len(v) > 200:
                return v[:200]
        return v

    @field_validator('description')
    @classmethod
    def validate_description(cls, v: str) -> str:
        v = v.strip()
        if len(v) == 0:
            raise ValueError("description cannot be empty")
        if len(v) > 10000:
            raise ValueError("description cannot exceed 10000 characters")
        return v

    @field_validator('due_date', mode='before')
    @classmethod
    def parse_due_date(cls, v):
        """Parse due date from string or datetime object."""
        if v is None:
            return None
        
        if isinstance(v, datetime):
            return v
        
        if isinstance(v, str):
            # Handle date strings like "2026-03-27"
            try:
                # Try parsing as date only first
                if len(v) == 10 and v.count('-') == 2:  # YYYY-MM-DD format
                    return datetime.strptime(v, "%Y-%m-%d")
                # Try parsing as full datetime
                return datetime.fromisoformat(v.replace('Z', '+00:00'))
            except ValueError:
                raise ValueError(f"Invalid datetime format: {v}. Expected YYYY-MM-DD or ISO datetime")
        
        raise ValueError(f"Invalid datetime type: {type(v)}")


class TicketUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1)
    description: Optional[str] = Field(None, min_length=1, max_length=10000)
    priority: Optional[PriorityEnum] = None
    due_date: Optional[datetime] = None

    @field_validator('priority', mode='before')
    @classmethod
    def normalize_priority(cls, v):
        """Normalize priority value to uppercase to handle case variations."""
        if v is not None and isinstance(v, str):
            return v.upper()
        return v

    @field_validator('title', mode='before')
    @classmethod
    def truncate_title(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and isinstance(v, str):
            v = v.strip()
            if len(v) > 200:
                return v[:200]
        return v


class TicketCloseRequest(BaseModel):
    """Request schema for closing a ticket with closure details."""
    closure_reason: ClosureReasonEnum
    closure_notes: Optional[str] = Field(None, max_length=2000)

    @field_validator('closure_notes')
    @classmethod
    def validate_closure_notes(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if len(v) > 2000:
                raise ValueError("closure_notes cannot exceed 2000 characters")
        return v


class TicketResponse(BaseModel):
    """
    Ticket response schema with all fields needed for display.
    
    module_reference is normalized to display format:
    {
        "module": "Lab",           # Display value (normalized from DB)
        "resource_type": "sandbox", # Lowercase, optional
        "resource_id": "uuid"       # Optional
    }
    """
    id: str
    ticket_number: str
    tenant_id: str
    title: str
    description: str
    priority: PriorityEnum
    status: str  # Will be display value like "To Do"
    status_category: StatusCategoryEnum
    module_reference: Optional[Dict[str, Any]] = None
    created_by: str
    created_by_user_id: Optional[str] = None
    created_by_name: Optional[str] = None
    assigned_to: Optional[str] = None
    assigned_to_user_id: Optional[str] = None
    assigned_to_name: Optional[str] = None
    reopened_count: int
    reopened_at: Optional[datetime] = None
    resolved_at: Optional[datetime] = None
    due_date: Optional[datetime] = None
    # Closed section fields
    closed_by_user_id: Optional[str] = None
    closed_by_name: Optional[str] = None
    closed_at: Optional[datetime] = None
    closure_reason: Optional[ClosureReasonEnum] = None
    closure_notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
    
    @field_validator('status', mode='before')
    @classmethod
    def transform_status(cls, v):
        """Transform database status value to display value."""
        if hasattr(v, 'value'):
            v = v.value
        return STATUS_DB_TO_DISPLAY.get(v, v)
    
    @field_validator('module_reference', mode='before')
    @classmethod
    def normalize_module_reference(cls, v):
        """
        Normalize module_reference to display format for backward compatibility.
        Converts old DB values (e.g., 'lab') to display values (e.g., 'Lab').
        """
        if v is None:
            return None
        if isinstance(v, dict):
            module_value = v.get('module')
            if module_value:
                # Normalize module to display value
                normalized_module = MODULE_DB_TO_DISPLAY.get(module_value, module_value)
                return {
                    'module': normalized_module,
                    'resource_type': v.get('resource_type'),
                    'resource_id': v.get('resource_id'),
                }
        return v
    
    @field_serializer('created_at', 'updated_at', 'reopened_at', 'closed_at', 'resolved_at', 'due_date')
    def serialize_dt(self, dt: datetime) -> str:
        return serialize_datetime(dt) if dt else None


class DuplicateTicketInfo(BaseModel):
    id: str
    ticket_number: str
    title: str
    status: str  # Display value like "To Do"
    created_at: datetime
    url: str
    
    @field_validator('status', mode='before')
    @classmethod
    def transform_status(cls, v):
        if hasattr(v, 'value'):
            v = v.value
        return STATUS_DB_TO_DISPLAY.get(v, v)
    
    @field_serializer('created_at')
    def serialize_dt(self, dt: datetime) -> str:
        return serialize_datetime(dt)


class DuplicateSuggestion(BaseModel):
    """
    Represents a potential duplicate ticket with similarity scoring.
    Used for displaying suggestions to users during ticket creation.
    """
    id: str
    ticket_number: str
    title: str
    status: str  # Display value like "To Do"
    priority: PriorityEnum
    created_at: datetime
    url: str
    similarity_score: float = Field(..., ge=0.0, le=1.0, description="Overall similarity score (0-1)")
    match_reason: str = Field(..., description="Human-readable explanation of why this is a potential duplicate")
    
    @field_validator('status', mode='before')
    @classmethod
    def transform_status(cls, v):
        if hasattr(v, 'value'):
            v = v.value
        return STATUS_DB_TO_DISPLAY.get(v, v)
    
    @field_serializer('created_at')
    def serialize_dt(self, dt: datetime) -> str:
        return serialize_datetime(dt)


class DuplicateCheckResult(BaseModel):
    """
    Result of duplicate detection check with suggestions.
    """
    has_blocking_duplicate: bool = Field(default=False, description="True if a high-confidence duplicate blocks creation")
    blocking_duplicate: Optional[DuplicateTicketInfo] = None
    suggestions: List[DuplicateSuggestion] = Field(default_factory=list, description="Top similar tickets for user review")
    allow_creation: bool = Field(default=True, description="Whether ticket creation should be allowed")
    message: str = Field(default="", description="User-facing message about duplicate status")


class DuplicateSuggestionsRequest(BaseModel):
    """
    Request payload for checking duplicate suggestions before ticket creation.
    """
    title: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1, max_length=10000)
    priority: PriorityEnum = PriorityEnum.MEDIUM
    module_reference: Optional[ModuleReference] = None
    
    @field_validator('priority', mode='before')
    @classmethod
    def normalize_priority(cls, v):
        """Normalize priority value to uppercase to handle case variations."""
        if isinstance(v, str):
            return v.upper()
        return v
    
    @field_validator('title', mode='before')
    @classmethod
    def truncate_title(cls, v: str) -> str:
        if isinstance(v, str):
            v = v.strip()
            if len(v) > 200:
                return v[:200]
        return v


class DuplicateSuggestionsResponse(BaseModel):
    """
    Response containing duplicate suggestions for frontend display.
    """
    suggestions: List[DuplicateSuggestion] = Field(default_factory=list)
    has_blocking_duplicate: bool = False
    blocking_duplicate: Optional[DuplicateTicketInfo] = None
    allow_creation: bool = True
    message: str = ""


class TicketCreateResponse(BaseModel):
    is_duplicate: bool
    existing_ticket_id: Optional[str] = None
    existing_ticket: Optional[DuplicateTicketInfo] = None
    ticket_id: Optional[str] = None
    ticket: Optional[TicketResponse] = None
    message: str


class TicketListResponse(BaseModel):
    tickets: List[TicketResponse]
    total: int
    page: int
    page_size: int


class TicketPreviewRequest(BaseModel):
    title: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1, max_length=10000)
    priority: PriorityEnum = PriorityEnum.MEDIUM
    module_reference: Optional[ModuleReference] = None
    metadata: Optional[Dict[str, Any]] = None

    @field_validator('title', mode='before')
    @classmethod
    def truncate_title(cls, v: str) -> str:
        if isinstance(v, str):
            v = v.strip()
            if len(v) > 200:
                return v[:200]
        return v


class PreviewData(BaseModel):
    title: str
    module: Optional[str] = None
    priority: PriorityEnum
    description: str
    metadata: Optional[Dict[str, Any]] = None
    attachments: List[str] = []


class ValidationError(BaseModel):
    field: str
    message: str


class TicketPreviewResponse(BaseModel):
    preview: Optional[PreviewData] = None
    validation_errors: List[ValidationError] = []
    is_valid: bool


class CommentCreate(BaseModel):
    body: str = Field(..., min_length=1, max_length=5000)
    visibility: VisibilityEnum = VisibilityEnum.USER

    @field_validator('body')
    @classmethod
    def validate_body(cls, v: str) -> str:
        v = v.strip()
        if len(v) == 0:
            raise ValueError("comment body cannot be empty")
        return v


class CommentResponse(BaseModel):
    id: str
    ticket_id: str
    author_id: str
    author_name: Optional[str] = None
    author_avatar: Optional[str] = None
    body: str
    visibility: VisibilityEnum
    is_deleted: bool = False
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
    
    @field_serializer('created_at', 'updated_at')
    def serialize_dt(self, dt: datetime) -> str:
        return serialize_datetime(dt)


class CommentListResponse(BaseModel):
    ticket_id: str
    comments: List[CommentResponse]
    total_count: int
    page: int
    page_size: int
    has_more: bool


class CommentUpdate(BaseModel):
    body: str = Field(..., min_length=1, max_length=5000)


class AttachmentUpload(BaseModel):
    filename: str
    file_size: int
    mime_type: str

    @field_validator('file_size')
    @classmethod
    def validate_file_size(cls, v: int) -> int:
        max_size = 10 * 1024 * 1024  # 10MB
        if v > max_size:
            raise ValueError(f"file size cannot exceed {max_size} bytes (10MB)")
        if v <= 0:
            raise ValueError("file size must be positive")
        return v

    @field_validator('mime_type')
    @classmethod
    def validate_mime_type(cls, v: str) -> str:
        allowed_types = [
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/msword',
            'image/png', 'image/jpeg', 'image/jpg', 'image/gif',
            'text/plain', 'text/csv',
            'application/json', 'application/xml',
            'application/zip', 'application/x-tar',
            'text/x-log'
        ]
        if v not in allowed_types:
            raise ValueError(f"mime type {v} not allowed")
        return v


class AttachmentResponse(BaseModel):
    id: str
    ticket_id: str
    uploaded_by_id: str
    uploaded_by_name: Optional[str] = None
    filename: str
    file_size: int
    mime_type: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
    
    @field_serializer('created_at')
    def serialize_dt(self, dt: datetime) -> str:
        return serialize_datetime(dt)


class AttachmentListResponse(BaseModel):
    ticket_id: str
    attachments: List[AttachmentResponse]
    total_count: int


class AttachmentUploadResponse(BaseModel):
    ok: bool
    attachment: AttachmentResponse
    message: str


class SignedUrlResponse(BaseModel):
    url: str
    expires_at: datetime
    filename: str


class BoardTicket(BaseModel):
    id: str
    ticket_number: str
    title: str
    priority: PriorityEnum
    status: str  # Display value like "To Do"
    status_category: StatusCategoryEnum
    assigned_to: Optional[str] = None
    created_at: datetime
    module_reference: Optional[Dict[str, Any]] = None
    due_date: Optional[datetime] = None
    
    @field_validator('status', mode='before')
    @classmethod
    def transform_status(cls, v):
        if hasattr(v, 'value'):
            v = v.value
        return STATUS_DB_TO_DISPLAY.get(v, v)
    
    @field_validator('module_reference', mode='before')
    @classmethod
    def normalize_module_reference(cls, v):
        """Normalize module_reference to display format for backward compatibility."""
        if v is None:
            return None
        if isinstance(v, dict):
            module_value = v.get('module')
            if module_value:
                normalized_module = MODULE_DB_TO_DISPLAY.get(module_value, module_value)
                return {
                    'module': normalized_module,
                    'resource_type': v.get('resource_type'),
                    'resource_id': v.get('resource_id'),
                }
        return v


class BoardColumn(BaseModel):
    status: str  # Display value like "To Do"
    tickets: List[BoardTicket]
    count: int
    
    @field_validator('status', mode='before')
    @classmethod
    def transform_status(cls, v):
        if hasattr(v, 'value'):
            v = v.value
        return STATUS_DB_TO_DISPLAY.get(v, v)


class BoardResponse(BaseModel):
    columns: List[BoardColumn]
    total_tickets: int
    open_tickets: int


class ActivityEvent(BaseModel):
    event_type: str
    actor_name: str
    timestamp: datetime
    description: str
    
    @field_serializer('timestamp')
    def serialize_timestamp(self, dt: datetime) -> str:
        return serialize_datetime(dt)


class ActivityTimelineResponse(BaseModel):
    events: List[ActivityEvent]
    total: int


class DashboardStatsResponse(BaseModel):
    """Dashboard statistics response."""
    priority: Dict[str, int]
    status: Dict[str, int]
    category: Dict[str, int]


class StatusUpdateRequest(BaseModel):
    new_status: str  # Accept display value like "To Do"
    
    @field_validator('new_status', mode='before')
    @classmethod
    def transform_status(cls, v):
        # Convert display value to database value for processing
        if v in STATUS_DISPLAY_TO_DB:
            return STATUS_DISPLAY_TO_DB[v]
        return v


class StatusUpdateResponse(BaseModel):
    ok: bool
    ticket_id: str
    old_status: str
    new_status: str
    updated_at: datetime
    message: str
    
    @field_serializer('updated_at')
    def serialize_updated_at(self, dt: datetime) -> str:
        return serialize_datetime(dt)


class ResolvedTicketsResponse(BaseModel):
    """Response schema for closed/resolved tickets endpoint."""
    tickets: List[TicketResponse]
    total: int
    page: int
    page_size: int
