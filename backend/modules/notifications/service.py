# modules/notifications/service.py - Notification service layer
"""Notification service for creating, retrieving, and managing notifications."""
import uuid
from datetime import datetime, timedelta
from typing import Optional, List
from sqlalchemy.orm import Session
from sqlalchemy import and_, desc

from models import Notification, User, Membership, Tenant
from modules.notifications.schemas import (
    NotificationTypeEnum,
    NotificationSeverityEnum,
    NotificationModuleEnum,
)


class NotificationService:
    """Service for notification CRUD operations and broadcasting."""
    
    def __init__(self, db: Session):
        """
        Initialize NotificationService.
        
        Args:
            db: Database session
        """
        self.db = db
    
    def cleanup_expired_notifications(self) -> int:
        """
        Delete expired notifications.
        
        Cleanup strategy:
        - Deletes rows where is_read = True AND expires_at < NOW()
        - Unread notifications older than 30 days are also expired
        
        Returns:
            int: Number of deleted notifications
        """
        now = datetime.utcnow()
        
        # Delete read notifications that have expired
        deleted_count = self.db.query(Notification).filter(
            and_(
                Notification.is_read == True,
                Notification.created_at < (now - timedelta(days=30))
            )
        ).delete(synchronize_session=False)
        
        # Also delete unread notifications older than 30 days
        deleted_count += self.db.query(Notification).filter(
            Notification.created_at < (now - timedelta(days=30))
        ).delete(synchronize_session=False)
        
        self.db.commit()
        
        return deleted_count
    
    def _get_time_ago(self, dt: datetime) -> str:
        """
        Convert datetime to human-readable time difference.
        
        Args:
            dt: Datetime to convert
            
        Returns:
            str: Human-readable time difference (e.g., "2 hours ago")
        """
        now = datetime.utcnow()
        diff = now - dt
        
        if diff.days > 365:
            years = diff.days // 365
            return f"{years} year{'s' if years > 1 else ''} ago"
        elif diff.days > 30:
            months = diff.days // 30
            return f"{months} month{'s' if months > 1 else ''} ago"
        elif diff.days > 0:
            return f"{diff.days} day{'s' if diff.days > 1 else ''} ago"
        elif diff.seconds > 3600:
            hours = diff.seconds // 3600
            return f"{hours} hour{'s' if hours > 1 else ''} ago"
        elif diff.seconds > 60:
            minutes = diff.seconds // 60
            return f"{minutes} minute{'s' if minutes > 1 else ''} ago"
        else:
            return "Just now"
    
    def create_notification(
        self,
        tenant_id: str,
        recipient_user_id: str,
        title: str,
        message: str,
        notification_type: str = "SYSTEM_ALERT",
        severity: str = "INFO",
        module: str = NotificationModuleEnum.SYSTEM.value,
        entity_type: Optional[str] = None,
        entity_id: Optional[str] = None,
        actor_user_id: Optional[str] = None,
    ) -> Optional[Notification]:
        """
        Create a single notification for a user with deduplication.
        
        Deduplication Logic:
        - Prevents duplicate notifications within 10-second window
        - Unique key: (entity_type, entity_id, recipient_user_id, title)
        
        Args:
            tenant_id: Tenant ID
            recipient_user_id: User to receive notification
            title: Notification title
            message: Notification message
            notification_type: Type of notification
            severity: Severity level
            module: Source module
            entity_type: Related entity type
            entity_id: Related entity ID
            actor_user_id: User who triggered notification
            
        Returns:
            Notification: Created notification, or None if duplicate detected
        """
        if entity_type and entity_id:
            dedup_window = datetime.utcnow() - timedelta(seconds=10)
            existing = self.db.query(Notification).filter(
                and_(
                    Notification.entity_type == entity_type,
                    Notification.entity_id == entity_id,
                    Notification.recipient_user_id == recipient_user_id,
                    Notification.title == title,
                    Notification.created_at >= dedup_window
                )
            ).first()
            
            if existing:
                return None
        
        notification = Notification(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            recipient_user_id=recipient_user_id,
            actor_user_id=actor_user_id,
            title=title,
            message=message,
            entity_type=entity_type or notification_type,
            entity_id=entity_id,
            is_read=False,
        )
        
        self.db.add(notification)
        self.db.flush()
        
        return notification
    
    def broadcast_to_tenant(
        self,
        tenant_id: str,
        title: str,
        message: str,
        notification_type: str = "SYSTEM_ALERT",
        severity: str = "INFO",
        module: str = NotificationModuleEnum.SYSTEM.value,
        entity_type: Optional[str] = None,
        entity_id: Optional[str] = None,
        actor_user_id: Optional[str] = None,
        exclude_user_ids: Optional[List[str]] = None,
    ) -> int:
        """
        Broadcast notification to all users in a tenant.
        
        Args:
            tenant_id: Tenant ID
            title: Notification title
            message: Notification message
            notification_type: Type of notification
            severity: Severity level
            module: Source module
            entity_type: Related entity type
            entity_id: Related entity ID
            actor_user_id: User who triggered notification
            exclude_user_ids: Users to exclude
            
        Returns:
            int: Number of notifications created
        """
        memberships = self.db.query(Membership).filter(
            Membership.tenant_id == tenant_id
        ).all()
        
        exclude_set = set(exclude_user_ids or [])
        count = 0
        
        for membership in memberships:
            if membership.user_id in exclude_set:
                continue
            
            self.create_notification(
                tenant_id=tenant_id,
                recipient_user_id=membership.user_id,
                title=title,
                message=message,
                notification_type=notification_type,
                severity=severity,
                module=module,
                entity_type=entity_type,
                entity_id=entity_id,
                actor_user_id=actor_user_id,
            )
            count += 1
        
        return count
    
    def broadcast_to_all_tenants(
        self,
        title: str,
        message: str,
        notification_type: str = "VERSION_UPDATE",
        severity: str = "INFO",
        module: str = NotificationModuleEnum.SYSTEM.value,
        entity_type: Optional[str] = None,
        entity_id: Optional[str] = None,
        actor_user_id: Optional[str] = None,
    ) -> int:
        """
        Broadcast notification to all users across all tenants.
        
        Args:
            title: Notification title
            message: Notification message
            notification_type: Type of notification
            severity: Severity level
            module: Source module
            entity_type: Related entity type
            entity_id: Related entity ID
            actor_user_id: User who triggered notification
            
        Returns:
            int: Number of notifications created
        """
        tenants = self.db.query(Tenant).all()
        total = 0
        
        for tenant in tenants:
            count = self.broadcast_to_tenant(
                tenant_id=tenant.id,
                title=title,
                message=message,
                notification_type=notification_type,
                severity=severity,
                module=module,
                entity_type=entity_type,
                entity_id=entity_id,
                actor_user_id=actor_user_id,
            )
            total += count
        
        return total
    
    def get_notifications(
        self,
        tenant_id: str,
        user_id: str,
        unread_only: bool = False,
        search_query: Optional[str] = None,
        is_superadmin: bool = False,
    ) -> List[dict]:
        """
        Get all notifications for a user.
        
        Args:
            tenant_id: Tenant ID (ignored for super admins)
            user_id: User ID
            unread_only: Only return unread notifications
            search_query: Optional search query for title/message
            is_superadmin: Whether user is a super admin (sees all tenant notifications)
            
        Returns:
            List[dict]: List of notifications
        """
        # For super admins, don't filter by tenant_id - they see notifications from all tenants
        if is_superadmin:
            base_query = self.db.query(Notification).filter(
                Notification.recipient_user_id == user_id
            )
        else:
            base_query = self.db.query(Notification).filter(
                and_(
                    Notification.tenant_id == tenant_id,
                    Notification.recipient_user_id == user_id,
                )
            )
        
        if unread_only:
            query = base_query.filter(Notification.is_read == False)
        else:
            query = base_query
        
        # Apply search filter if provided
        if search_query:
            search_pattern = f"%{search_query}%"
            query = query.filter(
                (Notification.title.ilike(search_pattern)) |
                (Notification.message.ilike(search_pattern))
            )
        
        notifications = query.order_by(
            desc(Notification.created_at)
        ).all()
        
        result = []
        for n in notifications:
            result.append({
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "notification_type": n.entity_type or "SYSTEM_ALERT",
                "severity": self._get_severity(n.entity_type),
                "module": self._get_module(n.entity_type),
                "entity_type": n.entity_type,
                "entity_id": n.entity_id,
                "is_read": n.is_read,
                "created_at": n.created_at,
                "time_ago": self._get_time_ago(n.created_at),
            })
        
        return result
    
    def delete_notification(self, notification_id: str, user_id: str) -> bool:
        """
        Delete a single notification for the user.
        
        Args:
            notification_id: Notification ID to delete
            user_id: User ID (for ownership check)
            
        Returns:
            bool: True if deleted, False if not found
        """
        notification = self.db.query(Notification).filter(
            and_(
                Notification.id == notification_id,
                Notification.recipient_user_id == user_id,
            )
        ).first()
        
        if not notification:
            return False
        
        self.db.delete(notification)
        self.db.flush()
        
        return True
    
    def _get_severity(self, entity_type: Optional[str]) -> str:
        """Map entity type to severity level."""
        if not entity_type:
            return "INFO"
        
        critical_types = ["INCIDENT", "CRITICAL", "SANDBOX_TERMINATED"]
        warning_types = ["WARNING", "TICKET_STATUS_UPDATE", "EXPIRING"]
        
        upper_type = entity_type.upper()
        if any(t in upper_type for t in critical_types):
            return "CRITICAL"
        elif any(t in upper_type for t in warning_types):
            return "WARNING"
        return "INFO"
    
    def _get_module(self, entity_type: Optional[str]) -> str:
        """Map entity type to module using NotificationModuleEnum values."""
        if not entity_type:
            return NotificationModuleEnum.SYSTEM.value
        
        upper_type = entity_type.upper()
        if "TICKET" in upper_type:
            return NotificationModuleEnum.SUPPORT.value
        elif "SANDBOX" in upper_type:
            return NotificationModuleEnum.LAB.value
        elif "PRE-BUILT CONNECTORS" in upper_type or "CONNECTOR" in upper_type:
            return NotificationModuleEnum.INTEGRATION.value
        elif "AUTOMATED TESTING" in upper_type or "TEST" in upper_type:
            return NotificationModuleEnum.TESTING.value
        elif "AGENTIC MONITOR" in upper_type or "MONITOR" in upper_type:
            return NotificationModuleEnum.MONITOR.value
        return NotificationModuleEnum.SYSTEM.value
    
    def get_unread_count(self, tenant_id: str, user_id: str, is_superadmin: bool = False) -> tuple[int, int]:
        """
        Get unread notification count for a user.
        
        Args:
            tenant_id: Tenant ID (ignored for super admins)
            user_id: User ID
            is_superadmin: Whether user is a super admin (sees all tenant notifications)
            
        Returns:
            Tuple[int, int]: (unread_count, total)
        """
        # For super admins, don't filter by tenant_id - they see notifications from all tenants
        if is_superadmin:
            base_query = self.db.query(Notification).filter(
                Notification.recipient_user_id == user_id
            )
        else:
            base_query = self.db.query(Notification).filter(
                and_(
                    Notification.tenant_id == tenant_id,
                    Notification.recipient_user_id == user_id,
                )
            )
        
        total = base_query.count()
        unread_count = base_query.filter(Notification.is_read == False).count()
        
        return unread_count, total
    
    def mark_as_read(self, notification_id: str, user_id: str) -> bool:
        """
        Mark a single notification as read.
        
        Args:
            notification_id: Notification ID
            user_id: User ID (for ownership check)
            
        Returns:
            bool: True if marked, False if not found
        """
        notification = self.db.query(Notification).filter(
            and_(
                Notification.id == notification_id,
                Notification.recipient_user_id == user_id,
            )
        ).first()
        
        if not notification:
            return False
        
        notification.is_read = True
        self.db.flush()
        
        return True
    
    def mark_all_as_read(self, tenant_id: str, user_id: str, is_superadmin: bool = False) -> int:
        """
        Mark all notifications as read for a user.
        
        Args:
            tenant_id: Tenant ID (None for super admins)
            user_id: User ID
            is_superadmin: Whether user is a super admin
            
        Returns:
            int: Number of notifications marked as read
        """
        # Build query conditions
        conditions = [
            Notification.recipient_user_id == user_id,
            Notification.is_read == False,
        ]
        
        # Add tenant filter only for non-super admins
        if not is_superadmin and tenant_id:
            conditions.append(Notification.tenant_id == tenant_id)
        
        result = self.db.query(Notification).filter(
            and_(*conditions)
        ).update({"is_read": True})
        
        self.db.flush()
        
        return result
