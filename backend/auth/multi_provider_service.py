# auth/multi_provider_service.py - Multi-provider authentication service
import uuid
from datetime import datetime, timezone
from typing import Optional, Tuple, Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from models import User, UserAuthProvider


class MultiProviderAuthService:
    """
    Service for handling multi-provider authentication system.
    
    This service manages authentication across multiple providers while
    maintaining security through MFA enforcement for company users.
    """
    
    @staticmethod
    def create_user_auth_providers(
        db: Session,
        user_id: str,
        providers: List[str] = None,
        enable_mfa: bool = True
    ) -> List[UserAuthProvider]:
        """
        Create authentication provider records for a new user.
        
        Args:
            db: Database session
            user_id: User ID to create providers for
            providers: List of provider types to create (default: GOOGLE_AUTH_MANUAL only)
            enable_mfa: Whether to enable MFA by default
            
        Returns:
            List of created UserAuthProvider instances
        """
        if providers is None:
            # Default: Only GOOGLE_AUTH_MANUAL for company users (for TOTP/MFA)
            providers = ["GOOGLE_AUTH_MANUAL"]
        
        created_providers = []
        
        for provider in providers:
            auth_provider = UserAuthProvider(
                id=str(uuid.uuid4()),
                user_id=user_id,
                provider_type=provider,
                mfa_enabled=enable_mfa and provider.endswith("_MANUAL"),
                active=False,  # Will be activated during first login
                created_at=datetime.utcnow(),
                updated_at=datetime.utcnow()
            )
            
            db.add(auth_provider)
            created_providers.append(auth_provider)
        
        db.commit()
        
        for provider in created_providers:
            db.refresh(provider)
        
        return created_providers
    
    @staticmethod
    def get_user_active_providers(db: Session, user_id: str) -> List[UserAuthProvider]:
        """
        Get all active authentication providers for a user.
        
        Args:
            db: Database session
            user_id: User ID
            
        Returns:
            List of active UserAuthProvider instances
        """
        return db.query(UserAuthProvider).filter(
            UserAuthProvider.user_id == user_id,
            UserAuthProvider.active == True
        ).all()
    
    @staticmethod
    def get_user_provider(db: Session, user_id: str, provider: str) -> Optional[UserAuthProvider]:
        """
        Get a specific authentication provider for a user.
        
        Args:
            db: Database session
            user_id: User ID
            provider: Provider type
            
        Returns:
            UserAuthProvider instance or None
        """
        return db.query(UserAuthProvider).filter(
            UserAuthProvider.user_id == user_id,
            UserAuthProvider.provider_type == provider
        ).first()
    
    @staticmethod
    def activate_provider(db: Session, user_id: str, provider: str, **kwargs) -> UserAuthProvider:
        """
        Activate an authentication provider for a user.
        
        Args:
            db: Database session
            user_id: User ID
            provider: Provider type
            **kwargs: Additional provider-specific fields
            
        Returns:
            Updated UserAuthProvider instance
        """
        auth_provider = MultiProviderAuthService.get_user_provider(db, user_id, provider)
        
        if not auth_provider:
            raise ValueError(f"Provider {provider} not found for user {user_id}")
        
        auth_provider.active = True
        auth_provider.updated_at = datetime.utcnow()
        
        # Update provider-specific fields
        for key, value in kwargs.items():
            if hasattr(auth_provider, key):
                setattr(auth_provider, key, value)
        
        db.commit()
        db.refresh(auth_provider)
        
        return auth_provider
    
    @staticmethod
    def authenticate_with_provider(
        db: Session,
        user_id: str,
        provider: str,
        **kwargs
    ) -> Dict[str, Any]:
        """
        Authenticate a user using a specific provider.
        
        Args:
            db: Database session
            user_id: User ID
            provider: Provider type
            **kwargs: Provider-specific authentication data
            
        Returns:
            Authentication result dictionary
        """
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            return {"status": "error", "message": "User not found"}
        
        # Check if user has multi-provider auth enabled
        if user.auth_provider_enabled and not user.superadmin:
            auth_provider = MultiProviderAuthService.get_user_provider(db, user_id, provider)
            
            if not auth_provider or not auth_provider.active:
                return {"status": "error", "message": f"Provider {provider} not activated"}
            
            # Check MFA requirements
            if auth_provider.mfa_enabled and not auth_provider.totp_verified:
                return {
                    "status": "mfa_setup_required",
                    "message": "MFA setup required",
                    "provider": auth_provider
                }
            
            if auth_provider.mfa_enabled and auth_provider.totp_verified:
                return {
                    "status": "mfa_required",
                    "message": "MFA verification required",
                    "provider": auth_provider
                }
        
        return {"status": "authenticated", "user": user}
    
    @staticmethod
    def setup_mfa_for_provider(
        db: Session,
        user_id: str,
        provider: str,
        mfa_secret: str,
        verify: bool = False
    ) -> UserAuthProvider:
        """
        Set up MFA for a specific provider.
        
        Args:
            db: Database session
            user_id: User ID
            provider: Provider type
            mfa_secret: TOTP secret
            verify: Whether to mark TOTP as verified (default: False)
            
        Returns:
            Updated UserAuthProvider instance
        """
        auth_provider = MultiProviderAuthService.get_user_provider(db, user_id, provider)
        
        if not auth_provider:
            raise ValueError(f"Provider {provider} not found for user {user_id}")
        
        auth_provider.mfa_secret = mfa_secret
        auth_provider.totp_secret = mfa_secret
        auth_provider.totp_verified = verify
        auth_provider.mfa_enabled = True
        auth_provider.active = True
        auth_provider.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(auth_provider)
        
        return auth_provider
    
    @staticmethod
    def verify_mfa_for_provider(
        db: Session,
        user_id: str,
        provider: str,
        totp_code: str
    ) -> Dict[str, Any]:
        """
        Verify MFA code for a specific provider.
        
        Args:
            db: Database session
            user_id: User ID
            provider: Provider type
            totp_code: 6-digit TOTP code
            
        Returns:
            Verification result dictionary
        """
        auth_provider = MultiProviderAuthService.get_user_provider(db, user_id, provider)
        
        if not auth_provider or not auth_provider.mfa_enabled or not auth_provider.mfa_secret:
            return {"status": "error", "message": "MFA not set up for this provider"}
        
        # Import TOTP verification function
        import pyotp
        
        try:
            totp = pyotp.TOTP(auth_provider.mfa_secret)
            is_valid = totp.verify(totp_code, valid_window=1)
            
            if is_valid:
                # Mark TOTP as verified
                auth_provider.totp_verified = True
                auth_provider.updated_at = datetime.utcnow()
                db.commit()
                return {"status": "verified", "message": "MFA verification successful"}
            else:
                return {"status": "invalid", "message": "Invalid MFA code"}
                
        except Exception as e:
            return {"status": "error", "message": f"MFA verification failed: {str(e)}"}
    
    @staticmethod
    def get_available_login_methods(db: Session, user_id: str) -> List[Dict[str, Any]]:
        """
        Get all available login methods for a user.
        
        Args:
            db: Database session
            user_id: User ID
            
        Returns:
            List of available login methods with their status
        """
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            return []
        
        # For superadmin and seed users, return simple local auth
        if not user.auth_provider_enabled or user.superadmin:
            return [
                {
                    "provider": "LOCAL",
                    "active": True,
                    "mfa_required": False,
                    "display_name": "Email + Password"
                }
            ]
        
        providers = db.query(UserAuthProvider).filter(
            UserAuthProvider.user_id == user_id
        ).all()
        
        methods = []
        for provider in providers:
            display_name = {
                "LOCAL": "Email + Password",
                "GOOGLE_AUTH": "Continue with Google",
                "MICROSOFT_AUTH": "Continue with Microsoft",
                "GOOGLE_AUTH_MANUAL": "Google Authenticator",
                "OKTA_AUTH_MANUAL": "Okta Authenticator",
                "MICROSOFT_AUTH_MANUAL": "Microsoft Authenticator"
            }.get(provider.provider_type, provider.provider_type)
            
            methods.append({
                "provider": provider.provider_type,
                "active": provider.active,
                "mfa_required": provider.mfa_enabled and provider.totp_verified,
                "display_name": display_name,
                "setup_complete": provider.totp_verified if provider.mfa_enabled else True
            })
        
        return methods
    
    @staticmethod
    def enable_mfa_for_provider(
        db: Session,
        user_id: str,
        provider: str
    ) -> UserAuthProvider:
        """
        Enable MFA for a specific provider.
        
        Args:
            db: Database session
            user_id: User ID
            provider: Provider type
            
        Returns:
            Updated UserAuthProvider instance
        """
        auth_provider = MultiProviderAuthService.get_user_provider(db, user_id, provider)
        
        if not auth_provider:
            raise ValueError(f"Provider {provider} not found for user {user_id}")
        
        auth_provider.mfa_enabled = True
        auth_provider.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(auth_provider)
        
        return auth_provider
    
    @staticmethod
    def disable_mfa_for_provider(
        db: Session,
        user_id: str,
        provider: str
    ) -> UserAuthProvider:
        """
        Disable MFA for a specific provider.
        
        Args:
            db: Database session
            user_id: User ID
            provider: Provider type
            
        Returns:
            Updated UserAuthProvider instance
        """
        auth_provider = MultiProviderAuthService.get_user_provider(db, user_id, provider)
        
        if not auth_provider:
            raise ValueError(f"Provider {provider} not found for user {user_id}")
        
        auth_provider.mfa_enabled = False
        auth_provider.totp_verified = False
        auth_provider.mfa_secret = None
        auth_provider.totp_secret = None
        auth_provider.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(auth_provider)
        
        return auth_provider
