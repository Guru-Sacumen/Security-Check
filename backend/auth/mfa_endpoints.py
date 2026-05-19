# auth/mfa_endpoints.py - MFA setup and verification endpoints
import base64
import logging
import pyotp
import qrcode
from datetime import datetime
from io import BytesIO
from typing import Dict, Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel

from database import get_db
from auth.dependencies import get_current_user
from auth.multi_provider_service import MultiProviderAuthService
from models import User, UserAuthProvider, AuthProviderEnum

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth/mfa", tags=["mfa"])


class MFASetupRequest(BaseModel):
    provider: str  # GOOGLE_AUTH_MANUAL, OKTA_AUTH_MANUAL, etc.


class MFAVerifyRequest(BaseModel):
    provider: str
    totp_code: str


class MFASetupResponse(BaseModel):
    qr_code: str
    secret: str
    backup_codes: list[str]
    instructions: str


@router.post("/setup", response_model=MFASetupResponse)
async def setup_mfa(
    request: MFASetupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Set up MFA for a specific authentication provider.
    
    This endpoint generates a TOTP secret and QR code for MFA setup.
    """
    try:
        # Validate provider
        if request.provider not in [AuthProviderEnum.GOOGLE_AUTH_MANUAL, 
                                   AuthProviderEnum.OKTA_AUTH_MANUAL,
                                   AuthProviderEnum.MICROSOFT_AUTH_MANUAL]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid MFA provider"
            )
        
        # Check if user has this provider
        auth_provider = MultiProviderAuthService.get_user_provider(db, current_user.id, request.provider)
        if not auth_provider:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Provider {request.provider} not found for user"
            )
        
        # Generate TOTP secret
        totp_secret = pyotp.random_base32()
        
        # Create provisioning URI for QR code
        totp_uri = pyotp.totp.TOTP(totp_secret).provisioning_uri(
            name=current_user.email,
            issuer_name="ConnectX"
        )
        
        # Generate QR code
        qr = qrcode.QRCode(version=1, box_size=10, border=5)
        qr.add_data(totp_uri)
        qr.make(fit=True)
        
        img = qr.make_image(fill_color="black", back_color="white")
        buffer = BytesIO()
        img.save(buffer, format='PNG')
        qr_code_base64 = base64.b64encode(buffer.getvalue()).decode()
        
        # Generate backup codes (simplified version)
        backup_codes = [pyotp.random_base32()[:8] for _ in range(10)]
        
        # Store the secret temporarily (will be activated on verification)
        auth_provider.mfa_secret = totp_secret
        auth_provider.totp_secret = totp_secret
        db.commit()
        
        return MFASetupResponse(
            qr_code=f"data:image/png;base64,{qr_code_base64}",
            secret=totp_secret,
            backup_codes=backup_codes,
            instructions=f"""
            1. Scan the QR code with your authenticator app
            2. Enter the 6-digit code to verify setup
            3. Save the backup codes in a secure location
            4. Provider: {request.provider.replace('_', ' ').title()}
            """
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"MFA setup failed for user {current_user.id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="MFA setup failed. Please try again."
        )


@router.post("/verify")
async def verify_mfa(
    request: MFAVerifyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Verify MFA setup and activate the provider.
    
    This endpoint verifies the TOTP code and activates MFA for the provider.
    """
    try:
        # Verify MFA code
        result = MultiProviderAuthService.verify_mfa_for_provider(
            db, current_user.id, request.provider, request.totp_code
        )
        
        if result["status"] == "verified":
            # Activate the provider
            auth_provider = MultiProviderAuthService.activate_provider(
                db, current_user.id, request.provider
            )
            
            return {
                "status": "success",
                "message": "MFA setup completed successfully",
                "provider": auth_provider.auth_provider,
                "mfa_enabled": auth_provider.mfa_enabled
            }
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=result["message"]
            )
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"MFA verification failed for user {current_user.id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="MFA verification failed. Please try again."
        )


@router.post("/authenticate")
async def authenticate_with_mfa(
    request: MFAVerifyRequest,
    db: Session = Depends(get_db)
):
    """
    Authenticate using MFA code (for login flow).
    
    This endpoint is used during login to verify MFA code.
    """
    try:
        result = MultiProviderAuthService.verify_mfa_for_provider(
            db, request.user_id, request.provider, request.totp_code
        )
        
        return result
        
    except Exception as e:
        logger.error(f"MFA authentication failed: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="MFA authentication failed. Please try again."
        )


@router.get("/providers")
async def get_mfa_providers(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Get all MFA-enabled providers for the current user.
    """
    try:
        providers = db.query(UserAuthProvider).filter(
            UserAuthProvider.user_id == current_user.id,
            UserAuthProvider.mfa_enabled == True
        ).all()
        
        return {
            "providers": [
                {
                    "provider": provider.auth_provider,
                    "active": provider.active,
                    "totp_verified": provider.totp_verified,
                    "setup_complete": provider.totp_verified
                }
                for provider in providers
            ]
        }
        
    except Exception as e:
        logger.error(f"Failed to get MFA providers for user {current_user.id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to get MFA providers. Please try again."
        )


@router.delete("/providers/{provider}")
async def disable_mfa(
    provider: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Disable MFA for a specific provider.
    """
    try:
        auth_provider = MultiProviderAuthService.get_user_provider(db, current_user.id, provider)
        if not auth_provider:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Provider {provider} not found"
            )
        
        auth_provider.mfa_enabled = False
        auth_provider.totp_verified = False
        auth_provider.mfa_secret = None
        auth_provider.totp_secret = None
        auth_provider.updated_at = datetime.utcnow()
        
        db.commit()
        
        return {
            "status": "success",
            "message": f"MFA disabled for {provider}"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to disable MFA for user {current_user.id}, provider {provider}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to disable MFA. Please try again."
        )
