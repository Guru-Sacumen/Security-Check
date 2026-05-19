# auth/login_endpoints.py - Updated login endpoints for multi-provider authentication
import logging
from typing import Dict, Any

from fastapi import APIRouter, Depends, HTTPException, status, Body
from sqlalchemy.orm import Session
from pydantic import BaseModel

from database import get_db
from auth.services import AuthService
from auth.multi_provider_service import MultiProviderAuthService
from models import User, AuthProviderEnum

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["login"])


class LoginRequest(BaseModel):
    email: str
    password: str
    provider: str = "LOCAL"  # LOCAL, GOOGLE_AUTH, etc.


class LoginResponse(BaseModel):
    status: str
    message: str
    requires_mfa: bool = False
    requires_mfa_setup: bool = False
    available_providers: list = []
    user: Dict[str, Any] = None
    access_token: str = None
    refresh_token: str = None


class MFAVerificationRequest(BaseModel):
    user_id: str
    provider: str
    totp_code: str


@router.post("/login", response_model=LoginResponse)
async def login(
    login_data: LoginRequest,
    db: Session = Depends(get_db)
):
    """
    Multi-provider login endpoint.
    
    This endpoint handles login requests for different authentication providers
    and returns appropriate next steps (MFA setup, MFA verification, or success).
    """
    try:
        # Authenticate user based on provider
        if login_data.provider == AuthProviderEnum.LOCAL:
            # Traditional email/password login
            user = AuthService.authenticate_user(db, login_data.email, login_data.password)
            
            if not user:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid email or password"
                )
            
            # Check authentication requirements
            auth_result = MultiProviderAuthService.authenticate_with_provider(
                db, user.id, AuthProviderEnum.LOCAL
            )
            
            return _handle_auth_result(auth_result, user, db)
            
        elif login_data.provider == AuthProviderEnum.GOOGLE_AUTH:
            # Google OAuth login would be handled by Google OAuth endpoints
            # This is a placeholder for the OAuth flow completion
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Use Google OAuth endpoints for Google authentication"
            )
            
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Provider {login_data.provider} not supported for direct login"
            )
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Login failed for email {login_data.email}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Login failed. Please try again."
        )


@router.post("/verify-mfa")
async def verify_mfa_login(
    mfa_data: MFAVerificationRequest,
    db: Session = Depends(get_db)
):
    """
    Verify MFA code during login flow.
    
    This endpoint is used after initial authentication to verify MFA code.
    """
    try:
        # Verify MFA code
        result = MultiProviderAuthService.verify_mfa_for_provider(
            db, mfa_data.user_id, mfa_data.provider, mfa_data.totp_code
        )
        
        if result["status"] != "verified":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=result["message"]
            )
        
        # Get user and create tokens
        user = db.query(User).filter(User.id == mfa_data.user_id).first()
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        # Create tokens
        access_token, refresh_token = AuthService.create_tokens(db, user)
        
        return {
            "status": "success",
            "message": "Authentication successful",
            "user": {
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "tenant_id": user.tenant_id,
                "superadmin": user.superadmin
            },
            "access_token": access_token,
            "refresh_token": refresh_token
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"MFA verification failed for user {mfa_data.user_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="MFA verification failed. Please try again."
        )


@router.get("/login-methods/{user_id}")
async def get_login_methods(
    user_id: str,
    db: Session = Depends(get_db)
):
    """
    Get available login methods for a user.
    
    This endpoint is used by the frontend to show appropriate login options.
    """
    try:
        methods = MultiProviderAuthService.get_available_login_methods(db, user_id)
        
        return {
            "user_id": user_id,
            "login_methods": methods
        }
        
    except Exception as e:
        logger.error(f"Failed to get login methods for user {user_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to get login methods. Please try again."
        )


@router.post("/activate-provider")
async def activate_provider(
    user_id: str = Body(...),
    provider: str = Body(...),
    db: Session = Depends(get_db)
):
    """
    Activate an authentication provider for a user.
    
    This endpoint is used after successful OAuth login to activate the provider.
    """
    try:
        auth_provider = MultiProviderAuthService.activate_provider(db, user_id, provider)
        
        return {
            "status": "success",
            "message": f"Provider {provider} activated successfully",
            "provider": {
                "id": auth_provider.id,
                "auth_provider": auth_provider.auth_provider,
                "active": auth_provider.active,
                "mfa_enabled": auth_provider.mfa_enabled
            }
        }
        
    except Exception as e:
        logger.error(f"Failed to activate provider {provider} for user {user_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to activate provider. Please try again."
        )


def _handle_auth_result(auth_result: Dict[str, Any], user: User, db: Session) -> LoginResponse:
    """
    Handle authentication result and return appropriate response.
    """
    if auth_result["status"] == "authenticated":
        # Create tokens for successful authentication
        access_token, refresh_token = AuthService.create_tokens(db, user)
        
        return LoginResponse(
            status="success",
            message="Authentication successful",
            user={
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "tenant_id": user.tenant_id,
                "superadmin": user.superadmin
            },
            access_token=access_token,
            refresh_token=refresh_token
        )
        
    elif auth_result["status"] == "mfa_required":
        # MFA verification required
        return LoginResponse(
            status="mfa_required",
            message="MFA verification required",
            requires_mfa=True,
            user={
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name
            },
            available_providers=[auth_result["provider"].auth_provider]
        )
        
    elif auth_result["status"] == "mfa_setup_required":
        # MFA setup required
        return LoginResponse(
            status="mfa_setup_required",
            message="MFA setup required",
            requires_mfa_setup=True,
            user={
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name
            },
            available_providers=[auth_result["provider"].auth_provider]
        )
        
    else:
        # Error case
        return LoginResponse(
            status="error",
            message=auth_result.get("message", "Authentication failed")
        )
