"""FastAPI router for authentication endpoints."""
import base64
import io
import logging

import pyotp
import qrcode
from fastapi import APIRouter, Depends, HTTPException, status, Response, Request
from sqlalchemy.orm import Session
import logging

from auth.dependencies import get_db, get_current_user, get_current_superadmin
from auth.rate_limiter import auth_rate_limit, public_rate_limit
from auth.forgot_password import ForgotPasswordService
from auth.google_oauth import GoogleOAuthService
from auth.jwt_handler import (
    set_auth_cookies,
    clear_auth_cookies,
    get_refresh_token_from_cookie,
    get_token_from_cookie,
    decode_token,
)
from auth.mfa_service import MFAService
from auth.multi_provider_service import MultiProviderAuthService
from auth.oauth_cache import is_code_processed, mark_code_processed, cleanup_old_codes
from auth.schemas import (
    LoginRequest,
    LoginResponse,
    TokenAuthRequest,
    TokenAuthResponse,
    RefreshResponse,
    LogoutResponse,
    UserCreateRequest,
    UserResponse,
    MFASetupResponse,
    MFAVerifyRequest,
    MFAVerifyResponse,
    ImpersonateRequest,
    ImpersonateResponse,
    GoogleAuthRequest,
    GoogleAuthResponse,
)
from auth.services import AuthService, UserService, TenantService
from config import settings
from models import User
from models.tenant import Membership
from models.user import User as UserModel
from schemas import ForgotPasswordRequest, VerifyCodeRequest, ResetPasswordRequest

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1", tags=["auth"])


from auth.jwt_handler import should_use_secure_cookies as _should_use_secure_cookies  # noqa: E402,F401


@router.post("/auth/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    http_request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Authenticate user and set httpOnly cookies with JWT tokens.
    
    Args:
        request: Login credentials (email, password, optional totp_token)
        response: FastAPI Response for setting cookies
        db: Database session
    
    Returns:
        LoginResponse with user info and MFA status
    
    Raises:
        HTTPException: 401 for invalid credentials, 401 for invalid MFA token
    """
    auth_rate_limit(http_request, "login", payload.email)
    user = AuthService.authenticate_user(db, payload.email, payload.password)
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    
    role = AuthService.get_user_role(user, db)
    
    # Check MFA status using the new multi-provider system
    mfa_enabled = False
    mfa_verified = False
    
    if user.auth_provider_enabled and not user.superadmin:
        # For company users, check their providers for MFA status
        manual_provider = MultiProviderAuthService.get_user_provider(db, user.id, "GOOGLE_AUTH_MANUAL")
        if manual_provider:
            mfa_enabled = manual_provider.mfa_enabled
            mfa_verified = manual_provider.totp_verified
    
    mfa_required = MFAService.is_mfa_required(db, user)
    
    # If MFA is enabled and verified, but no TOTP token provided, return 200 without cookies
    if mfa_required and not payload.totp_token:
        return LoginResponse(
            message="Login successful - MFA required",
            user_id=user.id,
            email=user.email,
            role=role,
            mfa_enabled=mfa_enabled,
            mfa_verified=mfa_verified,
        )
    
    # If MFA is required and TOTP token is provided, verify it
    if mfa_required and payload.totp_token:
        if not MFAService.verify_user_mfa(db, user, payload.totp_token):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid MFA token",
            )
    
    # Set cookies and return successful login
    access_token, refresh_token = AuthService.create_tokens(db, user)
    
    secure_cookies = _should_use_secure_cookies(http_request)
    set_auth_cookies(response, access_token, refresh_token, secure=secure_cookies)
    
    return LoginResponse(
        message="Login successful",
        user_id=user.id,
        email=user.email,
        role=role,
        mfa_enabled=mfa_enabled,
        mfa_verified=mfa_verified,
    )


@router.post("/auth/refresh", response_model=RefreshResponse)
def refresh_token(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Refresh access token using refresh token from cookie.
    Implements token rotation for security.
    
    Args:
        request: FastAPI Request to read cookies
        response: FastAPI Response to set new cookies
        db: Database session
    
    Returns:
        RefreshResponse on success
    
    Raises:
        HTTPException: 401 if refresh token is invalid or expired
    """
    raw_refresh_token = get_refresh_token_from_cookie(request)
    
    if not raw_refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token not found",
        )
    
    # Get current access token to check for impersonation context
    current_access_token = get_token_from_cookie(request)
    
    result = AuthService.refresh_tokens(db, raw_refresh_token, current_access_token)
    
    if not result:
        clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
        )
    
    new_access_token, new_refresh_token, user = result
    
    secure_cookies = _should_use_secure_cookies(request)
    set_auth_cookies(response, new_access_token, new_refresh_token, secure=secure_cookies)
    
    return RefreshResponse()



@router.get("/auth/validate-token")
def validate_token(
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Validate current access token and check expiration status.
    Used by frontend for proactive token refresh.
    
    Args:
        request: FastAPI Request to read cookies
        db: Database session
    
    Returns:
        Token validation status with expiration info
    
    Raises:
        HTTPException: 401 if no token found
    """
    access_token = get_token_from_cookie(request)
    
    if not access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No access token found",
        )
    
    try:
        payload = decode_token(access_token)
        if not payload:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token",
            )
        
        # Calculate time until expiration
        from datetime import datetime, timezone, timedelta
        exp_timestamp = payload.get("exp")
        if exp_timestamp:
            exp_datetime = datetime.fromtimestamp(exp_timestamp, tz=timezone.utc)
            now = datetime.now(timezone.utc)
            time_until_expiry = exp_datetime - now
            
            # Return validation status
            # Note: tenant_id removed from response to prevent information leak
            # Monitor and testing modules get tenant_id directly from JWT token (tid claim)
            return {
                "valid": True,
                "expires_at": exp_datetime.isoformat(),
                "expires_in_seconds": int(time_until_expiry.total_seconds()),
                "should_refresh": time_until_expiry.total_seconds() < 300,  # Refresh if < 5 minutes left
                "user_id": payload.get("sub"),
                "role": payload.get("role")
            }
        else:
            return {"valid": False, "error": "No expiration claim"}
            
    except Exception as e:
        return {"valid": False, "error": str(e)}


@router.post("/auth/login-with-totp", response_model=LoginResponse)
def login_with_totp(
    payload: LoginRequest,
    http_request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Authenticate user with MFA and set httpOnly cookies with JWT tokens.
    This endpoint is an alias for /auth/login for backward compatibility.
    
    Args:
        request: Login credentials (email, password, totp_token)
        response: FastAPI Response for setting cookies
        db: Database session
    
    Returns:
        LoginResponse with user info
    
    Raises:
        HTTPException: 401 for invalid credentials, 403 for MFA required
    """
    return login(payload, http_request, response, db)


@router.post("/auth/logout", response_model=LogoutResponse)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Logout user by revoking refresh token and clearing cookies.
    Enhanced to handle impersonation scenarios by clearing both impersonation and superadmin tokens.
    
    Args:
        request: FastAPI Request to read cookies
        response: FastAPI Response to clear cookies
        db: Database session
    
    Returns:
        LogoutResponse on success
    """
    # Get current access token to check for impersonation
    from auth.jwt_handler import get_token_from_cookie, decode_token
    
    access_token = get_token_from_cookie(request)
    raw_refresh_token = get_refresh_token_from_cookie(request)
    
    # Revoke current refresh token (impersonation token)
    if raw_refresh_token:
        AuthService.revoke_refresh_token(db, raw_refresh_token)
    
    # Check if user is impersonating and clear superadmin tokens too
    if access_token:
        try:
            payload = decode_token(access_token)
            
            if payload and payload.get("impersonated_by"):
                # User is impersonating - also revoke all superadmin tokens
                superadmin_id = payload.get("impersonated_by")
                
                # Revoke all tokens for the original superadmin (including any active sessions)
                revoked_count = AuthService.revoke_all_user_tokens(db, superadmin_id)
                
                logging.info(f"Logout during impersonation: revoked {revoked_count} superadmin tokens for user {superadmin_id}")
                
        except Exception as e:
            # Token decode failed, but continue with logout
            logging.warning(f"Warning: Could not decode token during logout: {e}")
    
    # Clear all auth cookies
    clear_auth_cookies(response)
    
    return LogoutResponse()


@router.post("/auth/token", response_model=TokenAuthResponse)
def authenticate_token(
    request: TokenAuthRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    """
    Simple token authentication - just check email/password and return tokens.
    No MFA checks, no cookies, just tokens in response body.
    
    Args:
        request: Token authentication request with email and password
        db: Database session
    
    Returns:
        TokenAuthResponse with access_token, refresh_token, and user info
    
    Raises:
        HTTPException: 401 for invalid credentials
    """
    auth_rate_limit(http_request, "token", request.email)
    # Authenticate user with email and password
    user = AuthService.authenticate_user(db, request.email, request.password)
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )
    
    # Create tokens with minimal JWT payload (user ID, role, tenant)
    access_token, refresh_token = AuthService.create_tokens(db, user)
    
    # Get user role and tenant info
    role = AuthService.get_user_role(user, db)
    tenant_id = AuthService.get_user_tenant_id(user, db)
    
    # Prepare user data for response
    user_data = {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": role,
        "tenant_id": tenant_id,
        "superadmin": user.superadmin,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }
    
    return TokenAuthResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=3600,  # 1 hour in seconds
        user=user_data
    )


@router.post("/users", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    request: UserCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Create a new user in the current user's tenant.
    Requires admin or super_admin role.
    
    Args:
        request: User creation data
        db: Database session
        current_user: Authenticated user making the request
    
    Returns:
        Created UserResponse
    
    Raises:
        HTTPException: 403 if not authorized, 400 if email exists or tenant invalid
    """
    role = AuthService.get_user_role(current_user, db)
    
    if role not in ["super_admin", "admin"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admins can create users",
        )
    
    # Determine which tenant_id to use
    current_user_tenant_id = AuthService.get_user_tenant_id(current_user, db)
    
    # If tenant_id is provided in request, validate it
    if request.tenant_id:
        # Check if the tenant exists
        from models import Tenant
        tenant = db.query(Tenant).filter(Tenant.id == request.tenant_id).first()
        if not tenant:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Tenant with id '{request.tenant_id}' does not exist",
            )
        
        # For regular admins, tenant_id must match their own tenant
        if role == "admin" and request.tenant_id != current_user_tenant_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admins can only create users in their own tenant",
            )
        
        tenant_id = request.tenant_id
    else:
        # If no tenant_id provided, use current user's tenant
        tenant_id = current_user_tenant_id
        
        if not tenant_id and not current_user.superadmin:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No tenant associated with user",
            )
        
        if current_user.superadmin and not tenant_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Super admin must specify tenant_id in request",
            )
    
    try:
        user = UserService.create_user(
            db=db,
            email=request.email,
            password=request.password,
            full_name=request.full_name,
            tenant_id=tenant_id,
            role=request.role,
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )
    
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=request.role,
        tenant_id=tenant_id,
        mfa_enabled=False,  # Seed users don't have MFA
        created_at=user.created_at,
    )


@router.get("/users/me", response_model=UserResponse)
def get_current_user_info(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Get current authenticated user's information.
    
    Args:
        db: Database session
        current_user: Authenticated user
    
    Returns:
        UserResponse with current user data
    """
    # Check if user is impersonating - find the actual tenant admin
    is_impersonating = getattr(current_user, 'is_impersonating', False)
    
    if is_impersonating:
        tenant_id = getattr(current_user, 'token_tenant_id', None)
        
        if tenant_id:
            # Find the actual admin user of this tenant
            admin_membership = db.query(Membership).filter(
                Membership.tenant_id == tenant_id,
                Membership.role == "admin",
            ).first()
            
            if admin_membership:
                tenant_admin = db.query(User).filter(User.id == admin_membership.user_id).first()
                if tenant_admin:
                    # Get MFA status from multi-provider system
                    mfa_enabled = False
                    if tenant_admin.auth_provider_enabled and not tenant_admin.superadmin:
                        manual_provider = MultiProviderAuthService.get_user_provider(db, tenant_admin.id, "GOOGLE_AUTH_MANUAL")
                        if manual_provider:
                            mfa_enabled = manual_provider.mfa_enabled
                    
                    return UserResponse(
                        id=tenant_admin.id,
                        email=tenant_admin.email,
                        full_name=tenant_admin.full_name,
                        role="admin",
                        tenant_id=tenant_id,
                        mfa_enabled=mfa_enabled,
                        superadmin=False,
                        created_at=tenant_admin.created_at,
                    )
        
        # Fallback: return current user with overridden role/tenant
        role = getattr(current_user, 'token_role', None) or AuthService.get_user_role(current_user, db)
        
        # Get MFA status from multi-provider system
        mfa_enabled = False
        if current_user.auth_provider_enabled and not current_user.superadmin:
            manual_provider = MultiProviderAuthService.get_user_provider(db, current_user.id, "GOOGLE_AUTH_MANUAL")
            if manual_provider:
                mfa_enabled = manual_provider.mfa_enabled
        
        return UserResponse(
            id=current_user.id,
            email=current_user.email,
            full_name=current_user.full_name,
            role=role,
            tenant_id=tenant_id,
            mfa_enabled=mfa_enabled,
            superadmin=False,
            created_at=current_user.created_at,
        )
    
    role = AuthService.get_user_role(current_user, db)
    tenant_id = AuthService.get_user_tenant_id(current_user, db)
    
    # Get Super Admin role if user is a superadmin
    super_admin_role_value = None
    if current_user.superadmin:
        from models.super_admin_role import SuperAdminRole
        super_admin_role = db.query(SuperAdminRole).filter(SuperAdminRole.user_id == current_user.id).first()
        if super_admin_role:
            super_admin_role_value = super_admin_role.role
    
    # Get MFA status from multi-provider system
    mfa_enabled = False
    if current_user.auth_provider_enabled and not current_user.superadmin:
        manual_provider = MultiProviderAuthService.get_user_provider(db, current_user.id, "GOOGLE_AUTH_MANUAL")
        if manual_provider:
            mfa_enabled = manual_provider.mfa_enabled
    
    user_response = UserResponse(
        id=current_user.id,
        email=current_user.email,
        full_name=current_user.full_name,
        role=role,
        tenant_id=tenant_id,
        mfa_enabled=mfa_enabled,
        superadmin=current_user.superadmin,
        super_admin_role=super_admin_role_value,
        created_at=current_user.created_at,
    )
    return user_response


@router.post("/auth/mfa/setup", response_model=MFASetupResponse)
def setup_mfa(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Setup MFA for current user by generating TOTP secret and QR code.
    
    Args:
        db: Database session
        current_user: Authenticated user
    
    Returns:
        MFASetupResponse with QR code and secret
    
    Raises:
        HTTPException: 400 if MFA already set up
    """
    try:
        secret, qr_code = MFAService.setup_mfa(db, current_user)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )
    
    return MFASetupResponse(
        qr_code=qr_code,
        secret=secret,
    )


@router.post("/auth/mfa/verify", response_model=MFAVerifyResponse)
def verify_mfa(
    request: MFAVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Verify MFA token to complete MFA setup.
    
    Args:
        request: MFA verification request with token
        db: Database session
        current_user: Authenticated user
    
    Returns:
        MFAVerifyResponse indicating success or failure
    
    Raises:
        HTTPException: 400 if MFA not set up
    """
    try:
        verified = MFAService.verify_and_enable_mfa(db, current_user, request.token)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )
    
    if verified:
        return MFAVerifyResponse(
            message="MFA enabled successfully",
            verified=True,
        )
    else:
        return MFAVerifyResponse(
            message="Invalid MFA token",
            verified=False,
        )


@router.post("/admin/impersonate", response_model=ImpersonateResponse)
def impersonate_user(
    request: ImpersonateRequest,
    http_request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin),
):
    """
    Super admin impersonation - generate JWT with impersonated_by field.
    Only accessible by super_admin users.
    
    Args:
        request: Impersonation request with target user_id
        response: FastAPI Response for setting cookies
        db: Database session
        current_user: Authenticated super_admin
    
    Returns:
        ImpersonateResponse with impersonated user info
    
    Raises:
        HTTPException: 403 if not super_admin, 404 if user not found
    """
    target_user = UserService.get_user_by_id(db, request.user_id)
    
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )
    
    if target_user.superadmin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot impersonate another super admin",
        )
    
    access_token, refresh_token = AuthService.create_tokens(
        db=db,
        user=target_user,
        impersonated_by=current_user.id,
    )
    
    secure_cookies = _should_use_secure_cookies(http_request)
    set_auth_cookies(response, access_token, refresh_token, secure=secure_cookies)
    
    return ImpersonateResponse(
        impersonated_user_id=target_user.id,
        impersonated_email=target_user.email,
    )


# Forgot Password Endpoints
@router.post("/auth/forgot-password")
def forgot_password(
    request: ForgotPasswordRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    """
    Initiate password reset process by sending verification code to user's email.
    
    Args:
        request: ForgotPasswordRequest with email
        db: Database session
    
    Returns:
        Success message
        
    Raises:
        HTTPException: 400 for invalid email format
    """
    auth_rate_limit(http_request, "forgot-password", request.email)
    try:
        result = ForgotPasswordService.initiate_password_reset(db, request.email)
        return result
    except HTTPException:
        # Re-raise HTTP exceptions as-is (preserves status code and detail)
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.post("/auth/verify-code")
def verify_code(
    request: VerifyCodeRequest,
    db: Session = Depends(get_db),
):
    """
    Verify the 6-digit code sent to user's email.
    
    Args:
        request: VerifyCodeRequest with email and code
        db: Database session
    
    Returns:
        Success message with reset token
        
    Raises:
        HTTPException: 404 if email not found, 400 for invalid/expired code
    """
    try:
        result = ForgotPasswordService.verify_code(db, request.email, request.code)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.post("/auth/reset-password")
def reset_password(
    request: ResetPasswordRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    """
    Reset password using verified token.
    
    Args:
        request: ResetPasswordRequest with token and new password
        db: Database session
    
    Returns:
        Success message
        
    Raises:
        HTTPException: 404 for invalid token, 400 for invalid password
    """
    auth_rate_limit(http_request, "reset-password")
    try:
        result = ForgotPasswordService.reset_password(db, request.token, request.new_password)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


# Google OAuth Endpoints
@router.get("/auth/google/url", response_model=dict)
def get_google_auth_url(
    redirect_uri: str = None,
    state: str = None,
):
    """
    Get Google OAuth authorization URL
    
    Args:
        redirect_uri: URL to redirect after authentication
        state: Optional state parameter for security
    
    Returns:
        Dictionary with authorization URL
    
    Raises:
        HTTPException: 500 if Google OAuth not configured
    """
    # Use standard OAuth callback path
    if not redirect_uri:
        redirect_uri = f"{settings.frontend_url}/auth/google/callback"
    
    auth_url = GoogleOAuthService.get_auth_url(redirect_uri, state)
    return {"auth_url": auth_url}


@router.post("/auth/google/request-info", response_model=dict)
async def get_google_info_for_request(
    request: GoogleAuthRequest,
    db: Session = Depends(get_db),
):
    """
    Get Google user information for pre-filling request form
    This does NOT authenticate - just gets user info for the form
    
    Args:
        request: Google authentication request with authorization code
    
    Returns:
        Google user information for form pre-filling
    
    Raises:
        HTTPException: If Google info retrieval fails
    """
    try:
        # Get Google info for request form
        result = await GoogleOAuthService.get_google_info_for_request(
            db, request.code, request.redirect_uri
        )
        
        return result
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to get Google information: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to get Google information. Please try again."
        )


@router.post("/auth/2fa/setup")
def setup_2fa(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Generate 2FA secret and QR code for user
    
    Args:
        current_user: Current authenticated user
        db: Database session
    
    Returns:
        2FA setup information with QR code and secret
    
    Raises:
        HTTPException: If user already has 2FA enabled
    """
    try:
        # Check if user already has 2FA enabled using multi-provider system
        if current_user.auth_provider_enabled and not current_user.superadmin:
            manual_provider = MultiProviderAuthService.get_user_provider(db, current_user.id, "GOOGLE_AUTH_MANUAL")
            if manual_provider and manual_provider.totp_verified:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="2FA is already enabled for this account"
                )
        
        # Generate TOTP secret
        secret = pyotp.random_base32()
        
        # Store secret in multi-provider system temporarily (not verified yet)
        if current_user.auth_provider_enabled and not current_user.superadmin:
            MultiProviderAuthService.setup_mfa_for_provider(
                db, current_user.id, "GOOGLE_AUTH_MANUAL", secret, verify=False
            )
        
        # Generate QR code
        totp_uri = pyotp.totp.TOTP(secret).provisioning_uri(
            name=current_user.email,
            issuer_name="ConnectX"
        )
        
        # Create QR code
        qr = qrcode.QRCode(version=1, box_size=10, border=5)
        qr.add_data(totp_uri)
        qr.make(fit=True)
        
        img = qr.make_image(fill_color="black", back_color="white")
        buffer = io.BytesIO()
        img.save(buffer, format='PNG')
        qr_code_data = base64.b64encode(buffer.getvalue()).decode()
        
        return {
            "secret": secret,
            "qr_code": f"data:image/png;base64,{qr_code_data}",
            "totp_uri": totp_uri
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to setup 2FA for user {current_user.id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to setup 2FA. Please try again."
        )


@router.post("/auth/2fa/verify")
def verify_2fa(
    token: str,
    secret: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Verify and enable 2FA for user
    
    Args:
        token: 6-digit TOTP token
        secret: TOTP secret to verify
        current_user: Current authenticated user
        db: Database session
    
    Returns:
        Verification result
    
    Raises:
        HTTPException: If token is invalid
    """
    try:
        # Verify token
        totp = pyotp.TOTP(secret)
        if not totp.verify(token):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid verification code"
            )
        
        # Enable 2FA for user using multi-provider system
        if current_user.auth_provider_enabled and not current_user.superadmin:
            MultiProviderAuthService.setup_mfa_for_provider(
                db, current_user.id, "GOOGLE_AUTH_MANUAL", secret, verify=True
            )
        
        return {
            "success": True,
            "message": "2FA has been successfully enabled"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to verify 2FA for user {current_user.id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to verify 2FA. Please try again."
        )


@router.post("/auth/google/callback", response_model=dict)
async def google_auth_callback(
    request: GoogleAuthRequest,
    http_request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Handle Google OAuth callback - Universal for both login and request access
    
    Args:
        request: Google authentication request with authorization code
        http_request: HTTP request object
        response: HTTP response object
        db: Database session
    
    Returns:
        Authentication response with user info or redirect to request access
    
    Raises:
        HTTPException: If authentication fails
    """
    # Check if this code has already been processed
    if is_code_processed(request.code):
        return {"status": "already_processed", "message": "Authentication already processed"}
    
    # Mark this code as processed IMMEDIATELY to prevent race conditions
    mark_code_processed(request.code)
    
    # Clean up old codes
    cleanup_old_codes()
    
    try:
        # Get Google info for both scenarios
        google_result = await GoogleOAuthService.get_google_info_for_request(
            db, request.code, request.redirect_uri
        )
        
        google_info = google_result.get("google_info", {})
        google_email = google_info.get("email")
        
        if not google_email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Could not retrieve email from Google"
            )
        
        # Check if user exists in ConnectX system
        user = db.query(UserModel).filter(UserModel.email == google_email).first()
        
        if not user:
            # User doesn't exist - redirect to request access with Google info
            return {
                "status": "redirect_to_request_access",
                "message": "No account found with this Google email. Please complete the request form.",
                "google_info": google_info,
                "redirect_url": "/request-access"
            }
        
        # User exists - proceed with authentication using already retrieved tokens
        # Extract tokens from the google_result (they were cached during get_google_info_for_request)
        tokens = google_result.get("tokens", {})
        if not tokens:
            # Fallback: this shouldn't happen with our new flow, but handle it gracefully
            auth_result = await GoogleOAuthService.authenticate_google_user(
                db, request.code, request.redirect_uri
            )
        else:
            auth_result = await GoogleOAuthService.authenticate_google_user_with_tokens(
                db, tokens, google_info
            )
        
        status = auth_result.get("status")
        message = auth_result.get("message")
        
        if status == "google_linked":
            # Google account newly linked - direct login (no 2FA)
            user = auth_result.get("user")
            role = AuthService.get_user_role(user, db)
            
            # Get MFA status from multi-provider system
            mfa_enabled = False
            mfa_verified = False
            if user.auth_provider_enabled and not user.superadmin:
                manual_provider = MultiProviderAuthService.get_user_provider(db, user.id, "GOOGLE_AUTH_MANUAL")
                if manual_provider:
                    mfa_enabled = manual_provider.mfa_enabled
                    mfa_verified = manual_provider.totp_verified
            
            access_token, refresh_token = AuthService.create_tokens(db, user)
            set_auth_cookies(response, access_token, refresh_token, secure=_should_use_secure_cookies(http_request))
            
            return {
                "status": "login_success",
                "message": "Google account linked and login successful! 2FA not required for Google login.",
                "user_id": user.id,
                "email": user.email,
                "role": role,
                "mfa_enabled": mfa_enabled,
                "mfa_verified": mfa_verified
            }
        
        elif status == "authenticated":
            # Existing Google user - direct login (no 2FA)
            user = auth_result.get("user")
            role = AuthService.get_user_role(user, db)
            
            # Get MFA status from multi-provider system
            mfa_enabled = False
            mfa_verified = False
            if user.auth_provider_enabled and not user.superadmin:
                manual_provider = MultiProviderAuthService.get_user_provider(db, user.id, "GOOGLE_AUTH_MANUAL")
                if manual_provider:
                    mfa_enabled = manual_provider.mfa_enabled
                    mfa_verified = manual_provider.totp_verified
            
            access_token, refresh_token = AuthService.create_tokens(db, user)
            set_auth_cookies(response, access_token, refresh_token, secure=_should_use_secure_cookies(http_request))
            
            return {
                "status": "login_success",
                "message": "Google authentication successful! 2FA not required for Google login.",
                "user_id": user.id,
                "email": user.email,
                "role": role,
                "mfa_enabled": mfa_enabled,
                "mfa_verified": mfa_verified
            }
        
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unexpected authentication status"
            )
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Google authentication failed: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Google authentication failed. Please try again."
        )
