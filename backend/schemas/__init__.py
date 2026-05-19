# schemas/__init__.py - Shared Pydantic schemas
from .user import (
    Token,
    TokenData,
    UserBase,
    UserCreate,
    UserUpdate,
    UserPasswordUpdate,
    AdminPasswordUpdate,
    UserCreateRequest,
    UserOut,
    GoogleLogin,
    ForgotPasswordRequest,
    VerifyCodeRequest,
    ResetPasswordRequest,
    TOTPSetup,
    TOTPVerify,
    TOTPLoginRequest,
    ResendInvitationResponse,
)
from .tenant import (
    TenantUpdate,
    CompanyCreate,
    CompanyAdminCreate,
    TenantConnectorCreate,
)
from .connector import (
    ConnectorCatalogCreate,
    ConnectorCatalogUpdate,
    ConnectorRequestCreate,
    ConnectorRequestDecision,
    NotificationOut,
)
from .access_request import (
    AccessRequestCreate,
    AccessRequestResponse,
    AccessRequestDecision,
    AccessRequestFilter,
    AccessRequestList
)
from .email_history import (
    EmailHistoryCreate,
    EmailHistoryResponse,
    EmailHistoryList
)

# Export all schemas for easy importing
__all__ = [
    "Token",
    "TokenData",
    "UserBase",
    "UserCreate",
    "UserUpdate",
    "UserPasswordUpdate",
    "AdminPasswordUpdate",
    "UserCreateRequest",
    "UserOut",
    "GoogleLogin",
    "ForgotPasswordRequest",
    "VerifyCodeRequest",
    "ResetPasswordRequest",
    "TOTPSetup",
    "TOTPVerify",
    "TOTPLoginRequest",
    "ResendInvitationResponse",
    "TenantUpdate",
    "CompanyCreate",
    "CompanyAdminCreate",
    "TenantConnectorCreate",
    "ConnectorCatalogCreate",
    "ConnectorCatalogUpdate",
    "ConnectorRequestCreate",
    "ConnectorRequestDecision",
    "NotificationOut",
    "AccessRequestCreate",
    "AccessRequestResponse",
    "AccessRequestDecision",
    "AccessRequestList",
    "AccessRequestFilter",
    "EmailHistoryCreate",
    "EmailHistoryResponse",
    "EmailHistoryList",
]
