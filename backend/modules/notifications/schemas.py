# modules/notifications/schemas.py - Notification module Pydantic schemas
"""
Pydantic schemas for the notification system.

This module defines request/response schemas for notification endpoints,
including notification types, severity levels, and module references.
"""
from pydantic import BaseModel, Field, field_serializer
from typing import Optional, List
from datetime import datetime, timezone
from enum import Enum


def serialize_datetime(dt: datetime) -> str:
    """
    Serialize datetime to ISO format with UTC timezone.
    
    Args:
        dt: datetime object (naive or aware)
        
    Returns:
        str: ISO format string with 'Z' suffix for UTC
    """
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat().replace('+00:00', 'Z')


class NotificationTypeEnum(str, Enum):
    """
    Notification type categories.
    
    Types:
        TICKET_STATUS_UPDATE: Ticket status changed
        TICKET_CREATED: New ticket created
        TICKET_ASSIGNED: Ticket assigned to user
        TICKET_COMMENT: New comment on ticket
        INCIDENT: System incident/alert
        VERSION_UPDATE: Software version update available
        SYSTEM_ALERT: General system alert
        SANDBOX_UPDATE: Lab sandbox status change
        CONNECTOR_REQUEST: Connector access request
    """
    TICKET_STATUS_UPDATE = "TICKET_STATUS_UPDATE"
    TICKET_CREATED = "TICKET_CREATED"
    TICKET_ASSIGNED = "TICKET_ASSIGNED"
    TICKET_COMMENT = "TICKET_COMMENT"
    INCIDENT = "INCIDENT"
    VERSION_UPDATE = "VERSION_UPDATE"
    SYSTEM_ALERT = "SYSTEM_ALERT"
    SANDBOX_UPDATE = "SANDBOX_UPDATE"
    CONNECTOR_REQUEST = "CONNECTOR_REQUEST"


class NotificationSeverityEnum(str, Enum):
    """
    Notification severity levels for UI display.
    
    Levels:
        CRITICAL: Red dot - urgent action required
        WARNING: Yellow dot - attention needed
        INFO: Blue dot - informational
    """
    CRITICAL = "CRITICAL"
    WARNING = "WARNING"
    INFO = "INFO"


class NotificationModuleEnum(str, Enum):
    """
    Source module for the notification.
    
    Modules:
        SUPPORT: Support ticket system
        LAB: Lab/Sandbox environment
        INTEGRATION: Pre-built connectors
        TESTING: Automated testing
        MONITOR: Agentic monitor
        SYSTEM: System-wide notifications
    """
    SUPPORT = "SUPPORT"
    LAB = "LAB"
    INTEGRATION = "PRE-BUILT CONNECTORS"
    TESTING = "AUTOMATED TESTING"
    MONITOR = "AGENTIC MONITOR"
    SYSTEM = "SYSTEM"


class NotificationResponse(BaseModel):
    """
    Response schema for a single notification.
    
    Attributes:
        id: Unique notification identifier
        title: Notification title (bold text)
        message: Notification message/description
        notification_type: Type of notification
        severity: Severity level for UI display
        module: Source module
        entity_type: Type of related entity (ticket, sandbox, etc.)
        entity_id: ID of related entity for navigation
        is_read: Whether notification has been read
        created_at: Timestamp when notification was created
        time_ago: Human-readable time difference (e.g., "2 hours ago")
    """
    id: str
    title: str
    message: str
    notification_type: str = Field(default="INFO")
    severity: str = Field(default="INFO")
    module: Optional[str] = None
    entity_type: Optional[str] = None
    entity_id: Optional[str] = None
    is_read: bool = False
    created_at: datetime
    time_ago: Optional[str] = None
    
    @field_serializer('created_at')
    def serialize_created_at(self, dt: datetime) -> str:
        return serialize_datetime(dt)
    
    class Config:
        from_attributes = True


class NotificationListResponse(BaseModel):
    """
    Response schema for notification list.
    
    Attributes:
        notifications: List of notification responses
        total: Total count of notifications
        unread_count: Count of unread notifications
    """
    notifications: List[NotificationResponse]
    total: int
    unread_count: int


class UnreadCountResponse(BaseModel):
    """
    Response schema for unread notification count.
    
    Attributes:
        unread_count: Number of unread notifications
        total: Total number of notifications
    """
    unread_count: int
    total: int


class MarkAsReadRequest(BaseModel):
    """
    Request schema for marking notifications as read.
    
    Attributes:
        notification_ids: Optional list of specific notification IDs to mark
    """
    notification_ids: Optional[List[str]] = None


class MarkAsReadResponse(BaseModel):
    """
    Response schema for mark as read operations.
    
    Attributes:
        success: Whether operation succeeded
        marked_count: Number of notifications marked as read
    """
    success: bool
    marked_count: int


class CreateNotificationRequest(BaseModel):
    """
    Request schema for creating a notification (internal use).
    
    Attributes:
        tenant_id: Target tenant ID
        user_id: Target user ID (None for broadcast)
        title: Notification title
        message: Notification message
        notification_type: Type of notification
        severity: Severity level
        module: Source module
        entity_type: Type of related entity
        entity_id: ID of related entity
        actor_id: User who triggered the notification
    """
    tenant_id: str
    user_id: Optional[str] = None
    title: str
    message: str
    notification_type: NotificationTypeEnum = NotificationTypeEnum.SYSTEM_ALERT
    severity: NotificationSeverityEnum = NotificationSeverityEnum.INFO
    module: NotificationModuleEnum = NotificationModuleEnum.SYSTEM
    entity_type: Optional[str] = None
    entity_id: Optional[str] = None
    actor_id: Optional[str] = None


class BroadcastNotificationRequest(BaseModel):
    """
    Request schema for broadcasting notifications (Super Admin only).
    
    Attributes:
        title: Notification title
        message: Notification message
        notification_type: Type of notification
        severity: Severity level
        module: Source module
        tenant_ids: List of tenant IDs (None for all tenants)
    """
    title: str
    message: str
    notification_type: NotificationTypeEnum = NotificationTypeEnum.VERSION_UPDATE
    severity: NotificationSeverityEnum = NotificationSeverityEnum.INFO
    module: NotificationModuleEnum = NotificationModuleEnum.SYSTEM
    tenant_ids: Optional[List[str]] = None

