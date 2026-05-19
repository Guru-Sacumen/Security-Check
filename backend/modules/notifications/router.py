# modules/notifications/router.py - Notification API endpoints
"""
API endpoints for notification management.

Provides endpoints for fetching, reading, and managing notifications
for authenticated users.
"""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from auth import get_db, get_current_user, get_current_superadmin
from models import User, Membership
from modules.notifications.service import NotificationService
from modules.notifications.schemas import (
    NotificationResponse,
    NotificationListResponse,
    UnreadCountResponse,
    MarkAsReadResponse,
    BroadcastNotificationRequest,
)

router = APIRouter(prefix="/notifications", tags=["Notifications"])


def _get_user_tenant_id(db: Session, user: User) -> str:
    """
    Get the tenant ID for a user.
    
    Args:
        db: Database session
        user: Current user
        
    Returns:
        str: Tenant ID (empty string for super admins without tenant)
        
    Raises:
        HTTPException: If regular user has no tenant membership
    """
    # Super admins can have tenant_id or None - both are valid
    if user.superadmin:
        return user.tenant_id or ""
    
    # Regular users must have a membership
    membership = db.query(Membership).filter(
        Membership.user_id == user.id
    ).first()
    
    if not membership:
        raise HTTPException(
            status_code=400,
            detail="User has no tenant membership"
        )
    
    return membership.tenant_id


@router.get("", response_model=NotificationListResponse)
def get_notifications(
    unread_only: bool = Query(False, description="Only return unread"),
    search: Optional[str] = Query(None, description="Search query for title/message"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Get all notifications for the current user.
    
    Returns list of notifications sorted by created_at descending.
    """
    tenant_id = _get_user_tenant_id(db, current_user)
    
    service = NotificationService(db)
    
    notifications = service.get_notifications(
        tenant_id=tenant_id,
        user_id=current_user.id,
        unread_only=unread_only,
        search_query=search,
        is_superadmin=current_user.superadmin,
    )
    
    # Get unread count separately
    unread_count, total = service.get_unread_count(
        tenant_id=tenant_id,
        user_id=current_user.id,
        is_superadmin=current_user.superadmin,
    )
    
    return NotificationListResponse(
        notifications=[NotificationResponse(**n) for n in notifications],
        total=total,
        unread_count=unread_count,
    )


@router.get("/unread-count", response_model=UnreadCountResponse)
def get_unread_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Get count of unread notifications for the current user.
    
    Lightweight endpoint for polling notification badge count.
    """
    tenant_id = _get_user_tenant_id(db, current_user)
    
    service = NotificationService(db)
    unread_count, total = service.get_unread_count(
        tenant_id=tenant_id,
        user_id=current_user.id,
        is_superadmin=current_user.superadmin,
    )
    
    return UnreadCountResponse(
        unread_count=unread_count,
        total=total,
    )


@router.patch("/{notification_id}/read", response_model=MarkAsReadResponse)
def mark_notification_as_read(
    notification_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Mark a single notification as read.
    
    Args:
        notification_id: ID of the notification to mark as read
    """
    service = NotificationService(db)
    
    success = service.mark_as_read(
        notification_id=notification_id,
        user_id=current_user.id,
    )
    
    if not success:
        raise HTTPException(
            status_code=404,
            detail="Notification not found"
        )
    
    db.commit()
    
    return MarkAsReadResponse(
        success=True,
        marked_count=1,
    )


@router.patch("/mark-all-read", response_model=MarkAsReadResponse)
def mark_all_notifications_as_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Mark all notifications as read for the current user.
    """
    tenant_id = _get_user_tenant_id(db, current_user)
    
    service = NotificationService(db)
    marked_count = service.mark_all_as_read(
        tenant_id=tenant_id,
        user_id=current_user.id,
        is_superadmin=current_user.superadmin,
    )
    
    db.commit()
    
    return MarkAsReadResponse(
        success=True,
        marked_count=marked_count,
    )


@router.post("/broadcast", response_model=dict)
def broadcast_notification(
    payload: BroadcastNotificationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_superadmin),
):
    """
    Broadcast a notification to all users (Super Admin only).
    
    Used for system-wide announcements like version updates.
    """
    service = NotificationService(db)
    
    if payload.tenant_ids:
        total = 0
        for tenant_id in payload.tenant_ids:
            count = service.broadcast_to_tenant(
                tenant_id=tenant_id,
                title=payload.title,
                message=payload.message,
                notification_type=payload.notification_type.value,
                severity=payload.severity.value,
                module=payload.module.value,
                actor_user_id=current_user.id,
            )
            total += count
    else:
        total = service.broadcast_to_all_tenants(
            title=payload.title,
            message=payload.message,
            notification_type=payload.notification_type.value,
            severity=payload.severity.value,
            module=payload.module.value,
            actor_user_id=current_user.id,
        )
    
    db.commit()
    
    return {
        "success": True,
        "message": f"Broadcast sent to {total} users",
        "recipients_count": total,
    }


@router.delete("/{notification_id}")
def delete_notification(
    notification_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Delete a single notification.
    
    Args:
        notification_id: ID of the notification to delete
    """
    service = NotificationService(db)
    
    success = service.delete_notification(
        notification_id=notification_id,
        user_id=current_user.id,
    )
    
    if not success:
        raise HTTPException(
            status_code=404,
            detail="Notification not found"
        )
    
    db.commit()
    
    return {
        "success": True,
        "deleted_count": 1,
    }


