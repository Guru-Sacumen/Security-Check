# auth/rbac.py - Role-based access control checks
import logging
from typing import Optional

from sqlalchemy.orm import Session

from models import User, Membership, RoleEnum

logger = logging.getLogger(__name__)

# Permission mappings per role — higher roles inherit lower-role permissions
ROLE_PERMISSIONS = {
    RoleEnum.ADMIN: [
        "manage_users",
        "manage_connectors",
        "view_analytics",
        "approve_requests",
        "manage_company",
        "view_connectors",
        "request_connectors",
        "view_own_profile",
    ],
    RoleEnum.USER: [
        "view_connectors",
        "request_connectors",
        "view_own_profile",
    ],
    RoleEnum.VIEWER: [
        "view_connectors",
        "view_own_profile",
    ],
}


def _get_user_role_for_tenant(
    db: Session, user: User, tenant_id: Optional[str] = None
) -> Optional[RoleEnum]:
    """Query the user's actual role from the Membership table.

    Args:
        db: Active SQLAlchemy session.
        user: Authenticated user instance.
        tenant_id: Tenant context. When ``None``, the highest role
            across all of the user's memberships is returned.

    Returns:
        The user's ``RoleEnum`` in the given tenant, or their highest
        role across all tenants when *tenant_id* is not supplied.
        Returns ``None`` if the user has no memberships.
    """
    role_hierarchy = {
        RoleEnum.SUPER_ADMIN: 4,
        RoleEnum.ADMIN: 3,
        RoleEnum.USER: 2,
        RoleEnum.VIEWER: 1,
    }

    if tenant_id:
        membership = (
            db.query(Membership)
            .filter(
                Membership.user_id == user.id,
                Membership.tenant_id == tenant_id,
            )
            .first()
        )
        if membership and membership.role:
            try:
                return RoleEnum(membership.role)
            except ValueError:
                logger.warning(
                    "Unknown role '%s' for user %s in tenant %s",
                    membership.role, user.id, tenant_id,
                )
        return None

    # No tenant_id — return the highest role across all memberships
    memberships = (
        db.query(Membership).filter(Membership.user_id == user.id).all()
    )
    if not memberships:
        return None

    best_role: Optional[RoleEnum] = None
    best_level = 0
    for m in memberships:
        try:
            role = RoleEnum(m.role)
        except ValueError:
            continue
        level = role_hierarchy.get(role, 0)
        if level > best_level:
            best_level = level
            best_role = role
    return best_role


def check_permission(
    user: User,
    permission: str,
    db: Optional[Session] = None,
    tenant_id: Optional[str] = None,
) -> bool:
    """Check if a user has a specific permission.

    Args:
        user: Authenticated user instance.
        permission: Permission string to check (e.g. ``"manage_users"``).
        db: SQLAlchemy session used to look up the user's membership role.
            When ``None``, the function falls back to the ``USER`` role for
            backward compatibility.
        tenant_id: Optional tenant context for the permission check.

    Returns:
        ``True`` if the user holds the requested permission.
    """
    if user.superadmin:
        return True

    if db is not None:
        user_role = _get_user_role_for_tenant(db, user, tenant_id)
    else:
        # Backward-compatible fallback when no db session is available
        user_role = RoleEnum.USER
        logger.warning(
            "check_permission called without db session for user %s; "
            "falling back to USER role",
            user.id,
        )

    if user_role is None:
        return False

    return permission in ROLE_PERMISSIONS.get(user_role, [])


def can_manage_tenant_users(
    user: User, tenant_id: str, db: Optional[Session] = None
) -> bool:
    """Check if user can manage users in a tenant.

    Args:
        user: Authenticated user instance.
        tenant_id: Target tenant UUID.
        db: SQLAlchemy session for membership lookup.

    Returns:
        ``True`` if the user is a superadmin or an admin of the tenant.
    """
    if user.superadmin:
        return True

    if db is None:
        return False

    membership = (
        db.query(Membership)
        .filter(
            Membership.user_id == user.id,
            Membership.tenant_id == tenant_id,
        )
        .first()
    )
    if not membership:
        return False

    try:
        return RoleEnum(membership.role) == RoleEnum.ADMIN
    except ValueError:
        return False


def can_approve_connector_requests(user: User) -> bool:
    """Check if user can approve connector requests.

    Args:
        user: Authenticated user instance.

    Returns:
        ``True`` if the user is a superadmin.
    """
    return user.superadmin


def can_access_tenant(
    user: User, tenant_id: str, db: Optional[Session] = None
) -> bool:
    """Check if user can access a specific tenant.

    Args:
        user: Authenticated user instance.
        tenant_id: Target tenant UUID.
        db: SQLAlchemy session for membership lookup.

    Returns:
        ``True`` if the user is a superadmin or a member of the tenant.
    """
    if user.superadmin:
        return True

    if db is None:
        return False

    membership = (
        db.query(Membership)
        .filter(
            Membership.user_id == user.id,
            Membership.tenant_id == tenant_id,
        )
        .first()
    )
    return membership is not None


def get_user_permissions(
    user: User, db: Optional[Session] = None, tenant_id: Optional[str] = None
) -> list:
    """Get all permissions for a user.

    Args:
        user: Authenticated user instance.
        db: SQLAlchemy session for membership lookup.
        tenant_id: Optional tenant context.

    Returns:
        List of permission strings the user holds.
    """
    if user.superadmin:
        return ["*"]

    if db is None:
        return []

    user_role = _get_user_role_for_tenant(db, user, tenant_id)
    if user_role is None:
        return []

    return list(ROLE_PERMISSIONS.get(user_role, []))
