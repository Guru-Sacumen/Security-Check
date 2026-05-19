"""Google OAuth service implementation."""
import json
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, Optional

import httpx
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from admin.domain_service import DomainService
from auth.multi_provider_service import MultiProviderAuthService
from auth.oauth_cache import is_code_processed, mark_code_processed
from auth.services import AuthService
from config import settings
from models import User
from models.user import User as UserModel
from models.user_auth_provider import UserAuthProvider

logger = logging.getLogger(__name__)


class GoogleOAuthService:
    """Service for handling Google OAuth authentication"""
    
    GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
    GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
    GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
    
    @staticmethod
    def get_auth_url(redirect_uri: str = None, state: Optional[str] = None) -> str:
        """
        Generate Google OAuth authorization URL
        
        Args:
            redirect_uri: URL to redirect after authentication
            state: Optional state parameter for security
            
        Returns:
            Authorization URL
        """
        if not settings.google_client_id:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Google OAuth not configured"
            )
        
        # Default to standard OAuth callback path
        if not redirect_uri:
            redirect_uri = f"{settings.frontend_url}/auth/google/callback"
        
        params = {
            "client_id": settings.google_client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "access_type": "offline",
            "prompt": "select_account",  # Always show account selection, but skip consent after first time
        }
        
        if state:
            params["state"] = state
        
        query_string = "&".join([f"{k}={v}" for k, v in params.items()])
        return f"{GoogleOAuthService.GOOGLE_AUTH_URL}?{query_string}"
    
    @staticmethod
    async def exchange_code_for_tokens(code: str, redirect_uri: str) -> Dict[str, Any]:
        """
        Exchange authorization code for access and refresh tokens
        
        Args:
            code: Authorization code from Google
            redirect_uri: Same redirect URI used in authorization request
            
        Returns:
            Dictionary containing tokens and user info
            
        Raises:
            HTTPException: If token exchange fails
        """
        if not settings.google_client_id or not settings.google_client_secret:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Google OAuth not configured"
            )
        
        data = {
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "code": code,
            "grant_type": "authorization_code",
            "redirect_uri": redirect_uri,
        }
        
        async with httpx.AsyncClient() as client:
            try:
                response = await client.post(
                    GoogleOAuthService.GOOGLE_TOKEN_URL,
                    data=data,
                    headers={"Content-Type": "application/x-www-form-urlencoded"}
                )
                response.raise_for_status()
                return response.json()
            except httpx.HTTPError as e:
                logger.error(f"Failed to exchange Google OAuth code: {e}")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Failed to exchange authorization code. Please try again."
                )
    
    @staticmethod
    async def get_user_info(access_token: str) -> Dict[str, Any]:
        """
        Get user information from Google using access token
        
        Args:
            access_token: Google access token
            
        Returns:
            User information from Google
            
        Raises:
            HTTPException: If user info request fails
        """
        async with httpx.AsyncClient() as client:
            try:
                response = await client.get(
                    GoogleOAuthService.GOOGLE_USERINFO_URL,
                    headers={"Authorization": f"Bearer {access_token}"}
                )
                user_data = response.json()
                response.raise_for_status()

                return user_data
            except httpx.HTTPError as e:
                logger.error(f"Failed to get Google user info: {e}")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Failed to retrieve user information from Google."
                )
    
    @staticmethod
    async def get_google_info_for_request(db: Session, code: str, redirect_uri: str) -> dict:
        """
        Get Google user information for request form pre-filling
        This does NOT authenticate - just gets user info
        
        Args:
            db: Database session
            code: Authorization code from Google
            redirect_uri: Redirect URI used in the OAuth request
            
        Returns:
            Dictionary with Google user info
        Raises:
            HTTPException: If user info retrieval fails
        """
        try:
            # Exchange authorization code for tokens
            tokens = await GoogleOAuthService.exchange_code_for_tokens(code, redirect_uri)
            access_token = tokens.get("access_token")
            
            if not access_token:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No access token received from Google"
                )
            
            # Get user information from Google
            user_info = await GoogleOAuthService.get_user_info(access_token)
            google_email = user_info.get("email")
            
            if not google_email:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Could not retrieve email from Google"
                )
            
            # Check if email domain is restricted
            is_restricted, restricted_domain = DomainService.is_domain_restricted(db, google_email)
            if is_restricted:
                return {
                    "status": "domain_restricted",
                    "message": f"Email domain '{restricted_domain.domain}' is restricted. Please use your corporate email address.",
                    "google_info": {
                        "email": google_email,
                        "name": user_info.get("name"),
                        "picture": user_info.get("picture"),
                        "sub": user_info.get("sub"),  # Fixed: use "sub" instead of "id"
                        "verified_email": user_info.get("email_verified", False)  # Fixed: use "email_verified"
                    },
                    "tokens": tokens  # Include tokens for reuse
                }
            
            return {
                "status": "google_info_retrieved",
                "message": "Google information retrieved successfully",
                "google_info": {
                    "email": google_email,
                    "name": user_info.get("name"),
                    "picture": user_info.get("picture"),
                    "sub": user_info.get("sub"),  # Fixed: use "sub" instead of "id"
                    "verified_email": user_info.get("email_verified", False)  # Fixed: use "email_verified"
                },
                "tokens": tokens  # Include tokens for reuse
            }
            
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Failed to get Google information: {e}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve Google account information."
            )

    @staticmethod
    async def authenticate_google_user_with_tokens(db: Session, tokens: dict, google_info: dict) -> dict:
        """
        Complete Google OAuth authentication flow for ConnectX using existing tokens
        This is for AFTER user has been approved and has an account
        
        Args:
            db: Database session
            tokens: Already exchanged tokens from Google
            google_info: User information from Google
            
        Returns:
            Dictionary with authentication result and user info
            
        Raises:
            HTTPException: If authentication fails or user not found
        """
        try:
            access_token = tokens.get("access_token")
            google_email = google_info.get("email")
            google_sub = google_info.get("sub")  # Use "sub" instead of "id" for OpenID Connect
            google_name = google_info.get("name")
            google_picture = google_info.get("picture")
            
            if not access_token:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No access token received from Google"
                )
            
            if not google_email:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Could not retrieve email from Google"
                )
            
            # Check if email domain is restricted
            is_restricted, restricted_domain = DomainService.is_domain_restricted(db, google_email)
            if is_restricted:
                return {
                    "status": "domain_restricted",
                    "message": f"Email domain '{restricted_domain.domain}' is restricted. Please use your corporate email address.",
                    "google_info": {
                        "email": google_email,
                        "name": google_name,
                        "picture": google_picture,
                        "sub": google_sub
                    }
                }
            
            # Check if user exists in ConnectX system
            user = db.query(UserModel).filter(UserModel.email == google_email).first()
            
            if not user:
                # User doesn't exist - must go through request process first
                return {
                    "status": "user_not_found",
                    "message": "No account found with this Google email. Please submit a request form first.",
                    "google_info": {
                        "email": google_email,
                        "name": google_name,
                        "picture": google_picture,
                        "sub": google_sub
                    }
                }
            
            # Handle multi-provider authentication
            if user.auth_provider_enabled and not user.superadmin:
                # Check if Google Auth provider exists
                google_provider = MultiProviderAuthService.get_user_provider(db, user.id, "GOOGLE_AUTH")
                
                if not google_provider:
                    # Create Google Auth provider if it doesn't exist
                    google_provider = UserAuthProvider(
                        id=str(uuid.uuid4()),
                        user_id=user.id,
                        provider_type="GOOGLE_AUTH",
                        google_subject=google_sub,
                        google_picture=google_picture,
                        active=False,  # Will be activated on successful login
                        created_at=datetime.utcnow(),
                        updated_at=datetime.utcnow()
                    )
                    db.add(google_provider)
                    db.commit()
                    db.refresh(google_provider)
                
                activated_provider = MultiProviderAuthService.activate_provider(
                    db, user.id, "GOOGLE_AUTH",
                    google_subject=google_sub,
                    google_picture=google_picture
                )
                
                # Check authentication requirements
                auth_result = MultiProviderAuthService.authenticate_with_provider(
                    db, user.id, "GOOGLE_AUTH"
                )
                
                return {
                    "status": auth_result["status"],
                    "message": auth_result.get("message", "Google authentication successful"),
                    "user": user,
                    "provider": auth_result.get("provider")
                }
            
            # Legacy authentication flow for users without multi-provider auth
            if not user.auth_provider_enabled or user.superadmin:
                # For legacy users or superadmins, create a Google Auth provider
                google_provider = MultiProviderAuthService.get_user_provider(db, user.id, "GOOGLE_AUTH")
                
                if not google_provider:
                    # Create Google Auth provider if it doesn't exist
                    google_provider = UserAuthProvider(
                        id=str(uuid.uuid4()),
                        user_id=user.id,
                        provider_type="GOOGLE_AUTH",
                        google_subject=google_sub,
                        google_picture=google_picture,
                        active=True,  # Activate immediately for legacy users
                        created_at=datetime.utcnow(),
                        updated_at=datetime.utcnow()
                    )
                    db.add(google_provider)
                    db.commit()
                    db.refresh(google_provider)
                else:
                    updated_provider = MultiProviderAuthService.activate_provider(
                        db, user.id, "GOOGLE_AUTH",
                        google_subject=google_sub,
                        google_picture=google_picture
                    )
                
                return {
                    "status": "google_linked",
                    "message": "Google account successfully linked to your ConnectX account.",
                    "user": user
                }
            
            # For multi-provider users, check the provider record
            if user.auth_provider_enabled and not user.superadmin:
                google_provider = MultiProviderAuthService.get_user_provider(db, user.id, "GOOGLE_AUTH")
                if google_provider and google_provider.google_subject and google_provider.google_subject != google_sub:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="This Google account is linked to a different ConnectX account."
                    )
                
                # Update Google info in provider if needed
                if google_provider and google_provider.google_picture != google_picture:
                    MultiProviderAuthService.activate_provider(
                        db, user.id, "GOOGLE_AUTH",
                        google_picture=google_picture
                    )
            
            return {
                "status": "authenticated",
                "message": "Google authentication successful. Please complete 2FA verification.",
                "user": user
            }
            
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Google authentication failed: {e}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Google authentication failed. Please try again."
            )
