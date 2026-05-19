# modules/users/router.py - Users module router
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text

from auth import get_current_user, get_db, hash_password, verify_password
from models import Membership, RoleEnum, User, TenantModuleVisibility, DEFAULT_VISIBLE_MODULES, AVAILABLE_MODULES
from schemas import UserOut, UserPasswordUpdate, UserUpdate


router = APIRouter(tags=["users"])


def _resolve_role(user: User, db: Session) -> RoleEnum:
    if user.superadmin:
        # Look up Super Admin role from super_admin_roles table
        from models.super_admin_role import SuperAdminRole
        super_admin_role = db.query(SuperAdminRole).filter(SuperAdminRole.user_id == user.id).first()
        if super_admin_role:
            # Map Super Admin role enum to regular role enum for compatibility
            from models.super_admin_role import SuperAdminRoleEnum
            role_mapping = {
                SuperAdminRoleEnum.SUPER_ADMIN: RoleEnum.SUPER_ADMIN,
                SuperAdminRoleEnum.ADMIN: RoleEnum.ADMIN,
                SuperAdminRoleEnum.USER: RoleEnum.USER
            }
            return role_mapping.get(super_admin_role.role, RoleEnum.USER)
        else:
            return RoleEnum.SUPER_ADMIN  # Fallback for users without role assignment
    membership = db.query(Membership).filter(Membership.user_id == user.id).first()
    return membership.role if membership else RoleEnum.USER


@router.get("/me", response_model=UserOut)
def get_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    # # Refresh user object to ensure latest data
    # user = db.query(User).filter(User.id == user.id).first()
    role = _resolve_role(user, db)
    
    # Get Super Admin role if user is a superadmin
    super_admin_role_value = None
    if user.superadmin:
        from models.super_admin_role import SuperAdminRole
        super_admin_role = db.query(SuperAdminRole).filter(SuperAdminRole.user_id == user.id).first()
        if super_admin_role:
            super_admin_role_value = super_admin_role.role

    
    user_out = UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        created_at=user.created_at,
        role=role,
        superadmin=user.superadmin,
        super_admin_role=super_admin_role_value,
        auth_provider=user.auth_provider,
        tenant_id=user.tenant_id,
        google_subject=user.google_subject,
        mfa_enabled=user.mfa_enabled,
        totp_verified=user.totp_verified,
    )
    return user_out


@router.patch("/me", response_model=dict)
def update_me(
    payload: UserUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if payload.full_name is not None:
        user.full_name = payload.full_name
        db.commit()
    return {"ok": True}


@router.patch("/me/password", response_model=dict)
def change_own_password(
    payload: UserPasswordUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Change the current user's password."""
    # Check if user can change password
    if user.auth_provider_enabled:
        has_local_provider = any(ap.provider_type == "LOCAL" and ap.active for ap in user.auth_providers)
        if not has_local_provider and not user.password_hash:
            raise HTTPException(status_code=400, detail="Password not available for OAuth users")
    
    # Verify current password
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"ok": True}


@router.get("/modules/visible")
def get_visible_modules(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Get visible modules for the current user's tenant.
    
    This endpoint is only for regular users and org admins.
    Super admins should not call this endpoint as they see all modules.
    
    Args:
        db: Database session
        current_user: Current authenticated user (must not be superadmin)
    
    Returns:
        List of visible module identifiers
    """
    # Restrict access - only for regular users and org admins
    if current_user.superadmin:
        raise HTTPException(
            status_code=403, 
            detail="This endpoint is not accessible to super admins. Super admins see all modules by default."
        )
    
    try:
        # Get module visibility for user's tenant
        if not current_user.tenant_id:
            # No tenant assigned, return empty list
            return {
                "visible_modules": [],
                "is_superadmin": False
            }
        
        module_visibility = db.query(TenantModuleVisibility).filter(
            TenantModuleVisibility.tenant_id == current_user.tenant_id
        ).first()
        
        if module_visibility:
            # Filter out disabled modules from visible_modules
            enabled_visible_modules = [
                module for module in module_visibility.visible_modules 
                if not AVAILABLE_MODULES.get(module, {}).get("disabled", False)
            ]
            return {
                "visible_modules": enabled_visible_modules,
                "is_superadmin": False
            }
        else:
            # No visibility settings found, return default (filtered for disabled modules)
            enabled_default_modules = [
                module for module in DEFAULT_VISIBLE_MODULES 
                if not AVAILABLE_MODULES.get(module, {}).get("disabled", False)
            ]
            return {
                "visible_modules": enabled_default_modules,
                "is_superadmin": False
            }
            
    except Exception as e:
        # On error, return default modules (filtered for disabled modules)
        enabled_default_modules = [
            module for module in DEFAULT_VISIBLE_MODULES 
            if not AVAILABLE_MODULES.get(module, {}).get("disabled", False)
        ]
        return {
            "visible_modules": enabled_default_modules,
            "is_superadmin": False
        }
