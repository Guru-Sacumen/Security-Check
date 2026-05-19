# auth/dependencies.py - FastAPI authentication dependencies
from typing import Optional
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from database import SessionLocal
from models import User, Membership, RoleEnum, SuperAdminRole, SuperAdminRoleEnum
from auth.jwt_handler import decode_token, get_token_from_cookie
from auth.rbac import check_permission


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


def get_db():
    """
    Database dependency that provides a SQLAlchemy session.
    
    Yields:
        Session: Database session
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_token(
    request: Request,
    bearer_token: Optional[str] = Depends(oauth2_scheme),
) -> str:
    """
    Extract JWT token from httpOnly cookie or Authorization header.
    Cookie ALWAYS takes precedence when present to prevent stale bearer tokens
    from overriding fresh cookie sessions (e.g., after impersonation exit).
    
    Args:
        request: FastAPI Request object
        bearer_token: Optional Bearer token from header
    
    Returns:
        JWT token string
    
    Raises:
        HTTPException: 401 if no token found
    """
    cookie_token = get_token_from_cookie(request)
    
    # CRITICAL: If cookie exists, ALWAYS use it and ignore bearer token
    # This prevents stale localStorage bearer tokens from overriding
    # fresh cookie sessions after impersonation exit
    if cookie_token:
        return cookie_token
    
    # Only use bearer token if no cookie is present
    if bearer_token:
        return bearer_token
    
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    token: str = Depends(get_token),
    db: Session = Depends(get_db),
) -> User:
    """
    Get current authenticated user from JWT token.
    
    Args:
        token: JWT token from cookie or header
        db: Database session
    
    Returns:
        Authenticated User instance
    
    Raises:
        HTTPException: 401 if token invalid or user not found
    """
    cred_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    payload = decode_token(token)
    if not payload:
        raise cred_exc
    
    user_id: str = payload.get("sub")
    if user_id is None:
        raise cred_exc

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise cred_exc
    return user


def get_current_user_with_context(
    token: str = Depends(get_token),
    db: Session = Depends(get_db),
):
    """Get current user with impersonation context from JWT token"""
    cred_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    payload = decode_token(token)
    if not payload:
        raise cred_exc
    
    user_id: str = payload.get("sub")
    if user_id is None:
        raise cred_exc

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise cred_exc
    
    # Add impersonation context from token to user object
    user.is_impersonating = payload.get("is_impersonating", False) or bool(payload.get("impersonated_by"))
    user.token_tenant_id = payload.get("tid")  # tenant_id from token
    user.token_role = payload.get("role")
    user.impersonated_by = payload.get("impersonated_by")
    
    return user


def get_current_admin(
    tenant_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get current admin user (company admin or superadmin)"""
    # company admin or superadmin may pass through
    if user.superadmin:
        return user
    membership = (
        db.query(Membership)
        .filter(Membership.tenant_id == tenant_id, Membership.user_id == user.id)
        .first()
    )
    if not membership or membership.role != RoleEnum.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


def get_current_tenant_member(
    tenant_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get current tenant member (any member or superadmin)"""
    # superadmin can inspect any tenant context
    if user.superadmin:
        return user
    membership = (
        db.query(Membership)
        .filter(Membership.tenant_id == tenant_id, Membership.user_id == user.id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=403, detail="Tenant access required")
    return user


def get_current_superadmin(user: User = Depends(get_current_user)):
    """Get current superadmin user"""
    if not user.superadmin:
        raise HTTPException(status_code=403, detail="Superadmin access required")
    return user


def get_current_superadmin_with_role(
    user: User = Depends(get_current_superadmin),
    db: Session = Depends(get_db),
):
    """
    Get current superadmin user with their role from Super Admin Role table.
    
    This dependency checks if the user has superadmin=True and also has 
    a corresponding role entry in the super_admin_roles table.
    
    Args:
        user: Current superadmin user (from get_current_superadmin)
        db: Database session
    
    Returns:
        User with super_admin_role attribute set
    
    Raises:
        HTTPException: 403 if user has no super admin role assigned
    """
    super_admin_role = db.query(SuperAdminRole).filter(SuperAdminRole.user_id == user.id).first()
    if not super_admin_role:
        raise HTTPException(
            status_code=403, 
            detail="Superadmin access required but no role assigned. Please contact a Super Admin."
        )
    
    # Attach role to user object for easy access
    user.super_admin_role = super_admin_role
    user.super_admin_role_name = super_admin_role.role
    
    return user


def require_super_admin_role_permission(required_role: str):
    """
    Dependency factory for requiring specific super admin role or higher.
    
    Args:
        required_role: Minimum role required ("USER", "ADMIN", "SUPER_ADMIN")
    
    Returns:
        Dependency function that checks user's role
    """
    def role_dependency(
        user: User = Depends(get_current_superadmin_with_role),
        db: Session = Depends(get_db),
    ):
        user_role = user.super_admin_role.role
        
        # Define role hierarchy
        role_hierarchy = {
            SuperAdminRoleEnum.USER: 1,
            SuperAdminRoleEnum.ADMIN: 2,
            SuperAdminRoleEnum.SUPER_ADMIN: 3,
        }
        
        user_level = role_hierarchy.get(user_role, 0)
        required_level = role_hierarchy.get(required_role, 0)
        
        if user_level < required_level:
            raise HTTPException(
                status_code=403, 
                detail=f"Insufficient permissions. Required role: {required_role}, Current role: {user_role}"
            )
        
        return user
    
    return role_dependency


def require_super_admin_or_admin():
    """
    Dependency for endpoints that require Super Admin or Admin role.
    Users with USER role cannot access these endpoints.
    """
    return require_super_admin_role_permission(SuperAdminRoleEnum.ADMIN)


def require_any_super_admin():
    """
    Dependency for endpoints that require any Super Admin role (including USER).
    All users with superadmin=True can access these endpoints.
    """
    return require_super_admin_role_permission(SuperAdminRoleEnum.USER)


def require_super_admin_only():
    """
    Dependency for endpoints that require Super Admin role only.
    Only users with SUPER_ADMIN role can access these endpoints.
    """
    return require_super_admin_role_permission(SuperAdminRoleEnum.SUPER_ADMIN)


def require_permission(permission: str):
    """Dependency factory for requiring specific permissions.

    Args:
        permission: Permission string to check (e.g. ``"manage_users"``).

    Returns:
        FastAPI dependency that validates the user holds the permission.
    """
    def permission_dependency(
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ):
        if not check_permission(user, permission, db=db):
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        return user
    return permission_dependency


def get_tenant_id_from_token(
    token: Optional[str] = Depends(oauth2_scheme),
) -> Optional[str]:
    """
    Extract tenant_id directly from JWT payload — never from URL or query params.
    
    Args:
        token: Optional JWT token from OAuth2 scheme
    
    Returns:
        Tenant ID string or None if token invalid
    
    CHANGE: Added null check to prevent AttributeError with None tokens
    """
    if not token:
        return None
        
    payload = decode_token(token)
    if not payload:
        return None
    return payload.get("tid")  # Changed from "tenant_id" to "tid" to match token payload


class UserWithTenant:
    """Container for user and resolved tenant_id."""
    def __init__(self, user: User, tenant_id: str | None, token: str | None = None):
        self.user = user
        self.tenant_id = tenant_id
        self.token = token


def get_current_user_with_tenant(
    request: Request,
    db: Session = Depends(get_db),
) -> UserWithTenant:
    """
    Returns current user together with tenant_id resolved from JWT.
    Tenant context is ALWAYS from the token — never from URL or body.
    
    Args:
        request: FastAPI Request to read cookies
        db: Database session
    
    Returns:
        UserWithTenant container with user and tenant_id
    
    Raises:
        HTTPException: 401 if token invalid or user not found
    
    CHANGE: Use get_token to read from cookies instead of oauth2_scheme
    """
    # Get token from cookie or header
    token = get_token_from_cookie(request)
    if not token:
        # Fallback to Authorization header
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            token = auth_header.replace("Bearer ", "")
    
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    cred_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    payload = decode_token(token)
    if not payload:
        raise cred_exc
    user_id: str = payload.get("sub")
    if user_id is None:
        raise cred_exc
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise cred_exc
    tenant_id: str | None = payload.get("tid")  # Changed from "tenant_id" to "tid"
    return UserWithTenant(user=user, tenant_id=tenant_id, token=token)
