# main.py - FastAPI app entry point
import logging
from fastapi import FastAPI, Depends, HTTPException, status, Request
from sqlalchemy import text
from sqlalchemy.orm import Session, defer
import uuid
from fastapi.middleware.cors import CORSMiddleware
import os
import smtplib
import time
from email.message import EmailMessage
from fastapi.responses import JSONResponse

from database import Base, engine, SessionLocal
import models
from auth import (
    get_db,
    get_current_user,
    get_current_admin,
    get_current_superadmin,
    create_access_token,
)
from auth.router import _should_use_secure_cookies
from models import (
    Tenant,
    User,
    Membership,
    RoleEnum,
    ConnectorCatalog,
    Connector,
    ConnectorCategory,
    System
)
from auth.multi_provider_service import MultiProviderAuthService
from auth.mfa_service import MFAService
from schemas import (
    Token,
    TenantConnectorCreate,
    ConnectorCatalogCreate,
    ConnectorCatalogUpdate,
    GoogleLogin,
    TOTPSetup,
    TOTPVerify,
)

from admin import router, superadmin_router
from admin.domain_router import router as domain_router
from modules.integration import router as integration_router
from modules.lab import router as lab_router
from modules.lab import admin_router as lab_admin_router
from modules.testing import router as testing_router
from modules.monitor import router as monitor_router
from modules.support import router as support_router
from modules.users import router as users_router
from modules.access_requests import router as access_requests_router
from modules.notifications import router as notifications_router
from modules.chat import router as chat_router
from auth import auth_router
from models.system import System
from modules.notifications.service import NotificationService

from utils.logger import setup_logging
setup_logging()

logger = logging.getLogger(__name__)

from config import Settings
settings = Settings()

# Database setup is now handled in separate K8s jobs before app startup



# we enforce single-admin-per-tenant both at the application level and
# with a database constraint/partial index.  During startup we check for
# any existing violations so that the index creation doesn't silently
# drop data or fail in a confusing way.
if engine.dialect.name == "postgresql":
    try:
        with engine.begin() as conn:
            # Drop the single admin constraint to allow multiple admins
            try:
                conn.execute(text("DROP INDEX IF EXISTS uq_tenant_single_admin"))
                logger.info("[constraint] Dropped uq_tenant_single_admin constraint to allow multiple admins")
            except Exception as e:
                logger.debug(f"[constraint] Could not drop uq_tenant_single_admin (may not exist): {e}")
                
            
    except Exception as exc:
        logger.warning(f"[constraint] Warning: Could not modify admin constraints: {exc}")


# Lab systems sync and notification cleanup are now handled in separate K8s jobs before app startup


# simple mail helper (must be defined prior to endpoints)
SMTP_HOST = os.getenv("SMTP_HOST")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASS = os.getenv("SMTP_PASS")
FROM_ADDR = os.getenv("FROM_ADDR", "no-reply@connectx.com")

def send_email(to: str, subject: str, body: str):
    if not SMTP_HOST:
        # fallback to console
        logger.info(f"[email disabled] to={to} subject={subject}")
        return
    msg = EmailMessage()
    msg["From"] = FROM_ADDR
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
        server.starttls()
        if SMTP_USER and SMTP_PASS:
            server.login(SMTP_USER, SMTP_PASS)
        server.send_message(msg)


debug_mode = os.getenv("DEBUG", "false").lower() == "true"
docs_url = "/docs" if debug_mode else None
app = FastAPI(
    title="ConnectX API (FastAPI)",
    docs_url=docs_url,
    redoc_url=docs_url and "/redoc",
    openapi_url=docs_url and "/openapi.json",
)

# Configure CORS from environment variable
# NOTE: Methods and headers are read from settings (configurable via CORS_METHODS and CORS_HEADERS env vars)
# Frontend apiClient.js only uses Authorization and Content-Type; no custom headers needed
allowed_origins = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=[method.strip() for method in settings.cors_methods.split(",") if method.strip()],
    allow_headers=[header.strip() for header in settings.cors_headers.split(",") if header.strip()],
)


@app.on_event("startup")
async def startup_event():
    """Startup event - pre-warm logo cache."""
    logger.info("[STARTUP] Application started")

    # Pre-warm logo cache to avoid individual database queries on page load
    try:
        from logo_cache import prewarm_logo_cache
        from auth import get_db

        # Get a database session
        db = next(get_db())

        try:
            stats = prewarm_logo_cache(db)
            logger.info(f"[STARTUP] Logo cache pre-warmed: {stats['total_loaded']} logos in {stats['time_taken']}s")
        finally:
            db.close()
    except Exception as e:
        logger.error(f"[STARTUP] Failed to pre-warm logo cache: {e}")
        # Don't fail startup if pre-warming fails

    # Start chat conversation cleanup scheduler
    try:
        from modules.chat.cleanup import start_cleanup_scheduler
        from auth import get_db
        start_cleanup_scheduler(get_db)
    except Exception as e:
        logger.error(f"[STARTUP] Failed to start chat cleanup scheduler: {e}")


@app.post("/api/v1/auth/google", response_model=Token)
def google_login(payload: GoogleLogin, db: Session = Depends(get_db)):
    """Simplified stub for OAuth login.  The frontend should obtain the
    provider's subject (unique ID) and user info and send it here.  We
    either find an existing user by `google_subject` or create one with
    auth_provider=GOOGLE.  No password is stored.
    """
    user = db.query(User).filter(User.google_subject == payload.google_subject).first()
    if not user:
        # create a new account; we don't assign any tenant or membership yet
        user = User(
            id=str(uuid.uuid4()),
            email=payload.email,
            full_name=payload.full_name or payload.email,
            password_hash="",  # unused
            auth_provider="GOOGLE",
            google_subject=payload.google_subject,
            mfa_enabled=True,  # Auto-enable MFA for new users
            totp_verified=False,
            totp_secret=None,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    # else update email/name in case they changed on provider side
    else:
        changed = False
        if payload.email and payload.email != user.email:
            user.email = payload.email
            changed = True
        if payload.full_name and payload.full_name != user.full_name:
            user.full_name = payload.full_name
            changed = True
        if changed:
            db.commit()
    # issue token; their role may be MEMBER by default
    membership: Membership | None = (
        db.query(Membership).filter(Membership.user_id == user.id).first()
    )
    tenant_id = membership.tenant_id if membership else None
    role = membership.role if membership else RoleEnum.USER
    if user.superadmin:
        role = RoleEnum.SUPER_ADMIN
    access_token = create_access_token(
        user_id=user.id,
        tenant_id=tenant_id,
        role=str(role.value) if hasattr(role, 'value') else str(role)
    )
    return Token(access_token=access_token)


# Logout endpoint moved to auth/router.py for proper cookie handling


@app.post("/api/v1/auth/mfa/enable", response_model=dict)
def enable_mfa(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Enable MFA for user (allows them to setup TOTP)"""
    try:
        # For company users, MFA is controlled by provider configuration
        if user.auth_provider_enabled and not user.superadmin:
            # Check if GOOGLE_AUTH_MANUAL provider exists and has MFA enabled
            manual_provider = MultiProviderAuthService.get_user_provider(db, user.id, "GOOGLE_AUTH_MANUAL")
            if manual_provider and manual_provider.mfa_enabled:
                return {"ok": True, "message": "MFA is already enabled"}
            
            # Enable MFA on the manual provider
            MultiProviderAuthService.enable_mfa_for_provider(db, user.id, "GOOGLE_AUTH_MANUAL")
        else:
            # For seed users (superadmin, demo users), MFA is handled differently
            return {"ok": True, "message": "MFA setup is available for seed users"}
        
        return {"ok": True, "message": "MFA enabled successfully. You can now setup Google Authenticator."}
    except Exception as e:
        logger.error(f"Failed to enable MFA for user {user.id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to enable MFA. Please try again later.")


@app.post("/api/v1/auth/mfa/disable", response_model=dict)
def disable_mfa(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Disable MFA for user (also disables TOTP)"""
    try:
        # For company users, disable MFA on GOOGLE_AUTH_MANUAL provider
        if user.auth_provider_enabled and not user.superadmin:
            manual_provider = MultiProviderAuthService.get_user_provider(db, user.id, "GOOGLE_AUTH_MANUAL")
            if not manual_provider or not manual_provider.mfa_enabled:
                return {"ok": True, "message": "MFA is already disabled"}
            
            # Disable MFA (which also disables TOTP)
            MultiProviderAuthService.disable_mfa_for_provider(db, user.id, "GOOGLE_AUTH_MANUAL")
        else:
            # For seed users (superadmin, demo users), use legacy MFA service
            MFAService.disable_mfa(db, user)
        
        return {"ok": True, "message": "MFA disabled successfully"}
    except Exception as e:
        logger.error(f"Failed to disable MFA for user {user.id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to disable MFA. Please try again later.")


# ---------- TOTP (Google Authenticator) endpoints ----------

@app.post("/api/v1/auth/totp/setup", response_model=TOTPSetup)
def setup_totp(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Setup TOTP for user - generates QR code and secret"""
    try:
        # For company users, setup TOTP on GOOGLE_AUTH_MANUAL provider
        if user.auth_provider_enabled and not user.superadmin:
            # Check if user already has TOTP setup
            manual_provider = MultiProviderAuthService.get_user_provider(db, user.id, "GOOGLE_AUTH_MANUAL")
            if manual_provider and manual_provider.totp_verified:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="TOTP is already setup and verified"
                )
            
            # Generate TOTP secret and QR code
            secret = MFAService.generate_secret()
            qr_code = MFAService.generate_qr_code(secret, user.email)
            
            # Store the secret in the provider (but don't verify yet)
            MultiProviderAuthService.setup_mfa_for_provider(db, user.id, "GOOGLE_AUTH_MANUAL", secret, verify=False)
        else:
            # For seed users (superadmin, demo users), use legacy MFA service
            secret, qr_code = MFAService.setup_mfa(db, user)
        
        return TOTPSetup(qr_code=qr_code, secret=secret)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to setup TOTP for user {user.id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to setup TOTP. Please try again later.")


@app.post("/api/v1/auth/totp/verify", response_model=dict)
def verify_totp(
    payload: TOTPVerify,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Verify TOTP token and enable TOTP for user"""
    try:
        # For company users, verify TOTP on GOOGLE_AUTH_MANUAL provider
        if user.auth_provider_enabled and not user.superadmin:
            # Verify MFA for the manual provider
            result = MultiProviderAuthService.verify_mfa_for_provider(db, user.id, "GOOGLE_AUTH_MANUAL", payload.token)
            
            if result["status"] == "verified":
                return {"ok": True, "message": "TOTP verification successful"}
            elif result["status"] == "invalid":
                raise HTTPException(status_code=400, detail="Invalid TOTP token")
            else:
                raise HTTPException(status_code=500, detail=result["message"])
        else:
            # For seed users (superadmin, demo users), use legacy MFA service
            success = MFAService.verify_and_enable_mfa(db, user, payload.token)
            
            if success:
                return {"ok": True, "message": "TOTP verification successful"}
            else:
                raise HTTPException(status_code=400, detail="Invalid TOTP token")
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to verify TOTP for user {user.id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to verify TOTP. Please try again later.")


@app.post("/api/v1/auth/totp/disable", response_model=dict)
def disable_totp(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Disable TOTP for user"""
    try:
        # For company users, disable TOTP on GOOGLE_AUTH_MANUAL provider
        if user.auth_provider_enabled and not user.superadmin:
            MultiProviderAuthService.disable_mfa_for_provider(db, user.id, "GOOGLE_AUTH_MANUAL")
        else:
            # For seed users (superadmin, demo users), use legacy MFA service
            MFAService.disable_mfa(db, user)
        
        return {"ok": True, "message": "TOTP disabled successfully"}
    except Exception as e:
        logger.error(f"Failed to disable TOTP for user {user.id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to disable TOTP. Please try again later.")

# Exit impersonation endpoint (legacy URL support)
from fastapi import Response
from auth.jwt_handler import set_auth_cookies, create_refresh_token
from auth.router import _should_use_secure_cookies

@app.post("/superadmin/impersonate/exit")
def exit_impersonation_legacy(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin),
):
    """
    Exit impersonation and return to super admin context.
    Legacy endpoint for frontend compatibility.
    """
    # Create original super admin token
    original_token = create_access_token(
        user_id=current_user.id,
        tenant_id=None,
        role="super_admin",
        impersonated_by=None,
    )
    
    # Create new refresh token
    raw_refresh_token, hashed_refresh_token = create_refresh_token()
    
    # Set cookies with original token
    secure_cookies = _should_use_secure_cookies(request)
    set_auth_cookies(response, original_token, raw_refresh_token, secure=secure_cookies)
    
    return {
        "message": "Returned to super admin context",
        "role": "super_admin",
        "is_impersonating": False,
        "access_token": original_token,
    }

app.include_router(auth_router)
app.include_router(router, prefix="/api/v1")
app.include_router(superadmin_router, prefix="/api/v1")
app.include_router(integration_router, prefix="/api/v1")
app.include_router(lab_router, prefix="/api/v1")
app.include_router(lab_admin_router, prefix="/api/v1")
app.include_router(testing_router, prefix="/api/v1")
app.include_router(monitor_router, prefix="/api/v1")
app.include_router(support_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")
app.include_router(access_requests_router, prefix="/api/v1")
app.include_router(domain_router, prefix="/api/v1")


@app.get("/api/v1/public/stats")
def get_public_stats(request: Request):
    """
    Get public statistics for the login page
    Returns counts for connectors and labs without requiring authentication
    """
    from auth.rate_limiter import public_rate_limit
    public_rate_limit(request, "public-stats")
    
    try:
        db = SessionLocal()
        try:
            # Count total connectors from connector_catalog table (actual count)
            total_connectors = db.query(ConnectorCatalog).count()
            
            # Count total labs (actual count from connectors table)
            total_labs = db.query(System).filter(
                System.is_active == True
            ).count()
            
            return {
                "connectors": total_connectors,
                "labs": total_labs,
                "support": "24/7"
            }
        finally:
            db.close()
    except Exception as e:
        # Return fallback values if there's any error
        return {
            "connectors": 0,
            "labs": 0,
            "support": "24/7"
        }
app.include_router(notifications_router, prefix="/api/v1")
app.include_router(chat_router, prefix="/api/v1")


# Cache variables for health check to reduce database load
db_health_cache = {"connected": False, "last_checked": 0}
HEALTH_CACHE_TTL = 10  # seconds


@app.get("/health/live", response_model=dict)
def liveness_check():
    """
    Liveness probe endpoint - checks if application process is running
    Does NOT check database connectivity (container-level health only)
    """
    return {"status": "alive", "message": "ConnectX API process is running"}


@app.get("/health/ready", response_model=dict)
def readiness_check(db: Session = Depends(get_db)):
    """
    Readiness probe endpoint - checks if application can serve traffic
    Includes database connectivity check with caching to reduce DB load
    Returns 200 if ready, 503 if database is unreachable
    """
    current_time = time.time()
    
    try:
        # Only check DB if cache expired (every 10 seconds)
        if current_time - db_health_cache["last_checked"] > HEALTH_CACHE_TTL:
            db.execute(text("SELECT 1"))
            db_health_cache["connected"] = True
            db_health_cache["last_checked"] = current_time
        
        # Return cached status if still valid
        if db_health_cache["connected"]:
            return {"status": "ready", "message": "ConnectX API is ready", "database": "connected"}
        else:
            raise HTTPException(
                status_code=503,
                detail={"status": "not_ready", "message": "Database connection failed (cached)"}
            )
    except Exception as e:
        # Database connection failed - update cache and return 503
        db_health_cache["connected"] = False
        db_health_cache["last_checked"] = current_time
        logger.error(f"Readiness check failed: Database connection error - {str(e)}")
        raise HTTPException(
            status_code=503,
            detail={"status": "not_ready", "message": "Database connection failed"}
        )


# Logo cache statistics endpoint
@app.get("/api/v1/admin/logo-cache/stats", response_model=dict)
def get_logo_cache_stats(user: User = Depends(get_current_superadmin)):
    """
    Get logo cache statistics (superadmin only).
    Returns cache hits, misses, hit rate, and current cache size.
    """
    from logo_cache import get_cache_stats
    stats = get_cache_stats()
    logger.info(f"[ADMIN] Cache stats requested by {user.email}: {stats}")
    return stats


@app.post("/api/v1/admin/logo-cache/clear", response_model=dict)
def clear_logo_cache(user: User = Depends(get_current_superadmin)):
    """
    Clear all logo cache entries (superadmin only).
    Useful for forcing cache refresh after bulk logo updates.
    """
    from logo_cache import clear_all_logo_cache
    clear_all_logo_cache()
    logger.info(f"[ADMIN] Cache cleared by {user.email}")
    return {"ok": True, "message": "Logo cache cleared successfully"}


@app.get("/health", response_model=dict)
def health_check():
    """
    Legacy health check endpoint - basic check only
    Kept for backward compatibility
    """
    return {"status": "healthy", "message": "ConnectX API is running"}
