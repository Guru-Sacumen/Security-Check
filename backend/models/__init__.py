# models/__init__.py - Shared SQLAlchemy database models
from .base import Base, RoleEnum, ConnectorRequestStatus
from .user import User, PasswordReset, RefreshToken
from .super_admin_role import SuperAdminRole, SuperAdminRoleEnum
from .user_auth_provider import UserAuthProvider, AuthProviderEnum
from .tenant import Tenant, Membership
from .connector import (
    Connector, 
    ConnectorCatalog, 
    ConnectorCategory, 
    ConnectorRequest,
    TenantConnectorAsset,
)
from .ticket import (
    Notification, Ticket, TicketSequence, TicketComment, TicketAttachment,
    PriorityEnum, StatusEnum, VisibilityEnum
)
from .audit import AuditEvent, EmailNotification, EmailStatusEnum
from .integration_services import TenantProductMapping, TestExecution, EndpointHealthSnapshot
from .access_request import AccessRequest, AccessRequestStatus
from .email_history import EmailHistory
from .system import System
from .sandbox import Sandbox, SandboxCredentialLink, SandboxAuditLog
from .restricted_domain import RestrictedDomain
from .tenant_module_visibility import TenantModuleVisibility, AVAILABLE_MODULES, DEFAULT_VISIBLE_MODULES
from .sync_metadata import SyncMetadata
from .chat import ChatConversation, ChatMessage, ChatFeedback

# Export all models for easy importing
__all__ = [
    "Base",
    "RoleEnum",
    "ConnectorRequestStatus",
    "User",
    "PasswordReset",
    "RefreshToken",
    "SuperAdminRole",
    "SuperAdminRoleEnum",
    "UserAuthProvider",
    "AuthProviderEnum",
    "Tenant",
    "Membership",
    "Connector",
    "ConnectorCatalog",
    "ConnectorCategory", 
    "ConnectorRequest",
    "TenantConnectorAsset",
    "Notification",
    "Ticket",
    "TicketSequence",
    "TicketComment",
    "TicketAttachment",
    "PriorityEnum",
    "StatusEnum",
    "VisibilityEnum",
    "AuditEvent",
    "EmailNotification",
    "EmailStatusEnum",
    "TenantProductMapping",
    "TestExecution",
    "EndpointHealthSnapshot",
    "AccessRequest",
    "AccessRequestStatus",
    "EmailHistory",
    "System",
    "Sandbox",
    "SandboxCredentialLink",
    "SandboxAuditLog",
    "RestrictedDomain",
    "TenantModuleVisibility",
    "AVAILABLE_MODULES",
    "DEFAULT_VISIBLE_MODULES",
    "SyncMetadata",
    "ChatConversation",
    "ChatMessage",
    "ChatFeedback",
]
