# auth/__init__.py - Authentication module exports and utilities
# 
# PURPOSE: Central authentication module with backward compatibility
# CHANGE: Added comprehensive comments and bcrypt compatibility fixes
# 
# Module Structure:
# - Dependencies: Authentication middleware and user extraction
# - JWT Handler: Token creation, validation, and management
# - RBAC: Role-based access control utilities
# - Services: Core authentication and user management
# - MFA: Multi-factor authentication support
# - Router: Authentication API endpoints
# 
# Security Notes:
# - Password functions include 72-byte truncation for bcrypt compatibility
# - All authentication uses JWT tokens with tenant context
# - MFA support for enhanced security
# - Role-based permissions enforced throughout

import secrets
import string
from .dependencies import (
    get_db,
    get_current_user,
    get_current_user_with_context,
    get_current_admin,
    get_current_tenant_member,
    get_current_superadmin,
    get_current_superadmin_with_role,
    require_super_admin_or_admin,
    require_super_admin_only,
    require_any_super_admin,
    get_token,
    get_tenant_id_from_token,
    get_current_user_with_tenant,
    UserWithTenant,
)
from .jwt_handler import (
    create_access_token,
    create_refresh_token,
    decode_token,
    verify_token,
    set_auth_cookies,
    clear_auth_cookies,
    get_token_from_cookie,
    get_refresh_token_from_cookie,
    hash_refresh_token,
    get_refresh_token_expiry,
)
from .rbac import check_permission
from .services import AuthService, UserService, TenantService
from .mfa_service import MFAService
from .router import router as auth_router

# Password handling functions - use AuthService for new code
# CHANGE: Added bcrypt compatibility with 72-byte limit handling
from passlib.context import CryptContext
import logging

# Suppress bcrypt version detection warning from passlib
# bcrypt 4.2.1 changed module structure (removed __about__), but passlib still works correctly
# This is a known compatibility issue that doesn't affect functionality
logging.getLogger("passlib").setLevel(logging.ERROR)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    """
    Hash a password using bcrypt with automatic length handling.
    
    PURPOSE: Legacy password hashing function with bcrypt compatibility
    CHANGE: Added 72-byte truncation to prevent bcrypt errors
    NOTE: Use AuthService.hash_password() for new code
    
    Security Features:
    - Uses bcrypt with automatic salt generation
    - Handles passwords longer than 72 bytes (bcrypt limit)
    - UTF-8 safe truncation with error handling
    - Maintains backward compatibility with existing code
    
    Args:
        password: Plain text password
    
    Returns:
        Bcrypt hashed password string
    """
    # Truncate password to 72 bytes if longer (bcrypt limitation)
    if len(password.encode('utf-8')) > 72:
        password = password.encode('utf-8')[:72].decode('utf-8', errors='ignore')
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    """
    Verify a password against its bcrypt hash with length handling.
    
    PURPOSE: Legacy password verification function with bcrypt compatibility
    CHANGE: Added 72-byte truncation to match hashing behavior
    NOTE: Use AuthService.verify_password() for new code
    
    Security Features:
    - Uses bcrypt's secure verification algorithm
    - Handles passwords longer than 72 bytes consistently with hashing
    - UTF-8 safe truncation with error handling
    - Timing attack resistant verification
    - Maintains backward compatibility with existing code
    
    Args:
        plain: Plain text password
        hashed: Bcrypt hashed password
    
    Returns:
        True if password matches
    """
    # Truncate password to 72 bytes if longer (bcrypt limitation)
    if len(plain.encode('utf-8')) > 72:
        plain = plain.encode('utf-8')[:72].decode('utf-8', errors='ignore')
    return pwd_context.verify(plain, hashed)


# User creation functions (moved from original auth.py)
import uuid
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from models import User, Membership, RoleEnum
from google_authenticator.totp_service import TOTPService


def create_user_with_membership(db: Session, email: str, full_name: str, password: str, tenant_id: str, role: RoleEnum, enable_multi_provider: bool = True):
    # Check for existing email which would violate the unique constraint.
    existing_user = db.query(User.id).filter(User.email == email).first()
    if existing_user:
        raise ValueError("Email already in use")

    # Use the new UserService for consistency with multi-provider auth
    from auth.services import UserService
    
    role_str = "admin" if role == RoleEnum.ADMIN else "user"
    
    user = UserService.create_user(
        db=db,
        email=email,
        password=password,
        full_name=full_name,
        tenant_id=tenant_id,
        role=role_str,
        enable_multi_provider=enable_multi_provider
    )
    
    # Get the membership that was created
    membership = db.query(Membership).filter(Membership.user_id == user.id).first()
    
    return user, membership


def create_superadmin(db: Session, email: str, full_name: str, password: str):
    # Use the new UserService for consistency
    from auth.services import UserService
    
    user = UserService.create_super_admin(
        db=db,
        email=email,
        password=password,
        full_name=full_name
    )
    
    return user


def generate_secure_password(length: int = 10) -> str:
    """
    Generate a secure random password.
    
    Args:
        length: Password length (default 10)
        
    Returns:
        Secure random password string
    """
    # Ensure at least one character from each required set
    lowercase = secrets.choice(string.ascii_lowercase)
    uppercase = secrets.choice(string.ascii_uppercase)
    digit = secrets.choice(string.digits)
    special = secrets.choice("!@#$%^&*")
    
    # Fill the rest with random characters from all sets
    all_chars = string.ascii_letters + string.digits + "!@#$%^&*"
    remaining_length = length - 4
    random_chars = ''.join(secrets.choice(all_chars) for _ in range(remaining_length))
    
    # Combine and shuffle
    password_chars = list(lowercase + uppercase + digit + special + random_chars)
    secrets.SystemRandom().shuffle(password_chars)
    
    return ''.join(password_chars)
