"""
Unit tests for Notification Schemas.

Tests Pydantic schemas for validation, enums, and serialization.
"""

from datetime import datetime
from unittest.mock import Mock

import pytest

from modules.notifications.schemas import (
    NotificationTypeEnum,
    NotificationSeverityEnum,
    NotificationModuleEnum,
    NotificationResponse,
    NotificationListResponse,
    UnreadCountResponse,
    MarkAsReadResponse,
    BroadcastNotificationRequest,
)


class TestNotificationEnums:
    """Test notification enum values."""
    
    def test_notification_type_enum_values(self):
        """Test NotificationTypeEnum has correct values."""
        assert NotificationTypeEnum.SYSTEM_ALERT.value == "SYSTEM_ALERT"
        assert NotificationTypeEnum.TICKET_STATUS_UPDATE.value == "TICKET_STATUS_UPDATE"
        assert NotificationTypeEnum.TICKET_CREATED.value == "TICKET_CREATED"
        assert NotificationTypeEnum.TICKET_COMMENT.value == "TICKET_COMMENT"
        assert NotificationTypeEnum.VERSION_UPDATE.value == "VERSION_UPDATE"
        assert NotificationTypeEnum.INCIDENT.value == "INCIDENT"
    
    def test_notification_severity_enum_values(self):
        """Test NotificationSeverityEnum has correct values."""
        assert NotificationSeverityEnum.INFO.value == "INFO"
        assert NotificationSeverityEnum.WARNING.value == "WARNING"
        assert NotificationSeverityEnum.CRITICAL.value == "CRITICAL"
    
    def test_notification_module_enum_values(self):
        """Test NotificationModuleEnum has correct values."""
        assert NotificationModuleEnum.SUPPORT.value == "SUPPORT"
        assert NotificationModuleEnum.LAB.value == "LAB"
        assert NotificationModuleEnum.INTEGRATION.value == "PRE-BUILT CONNECTORS"
        assert NotificationModuleEnum.TESTING.value == "AUTOMATED TESTING"
        assert NotificationModuleEnum.MONITOR.value == "AGENTIC MONITOR"
        assert NotificationModuleEnum.SYSTEM.value == "SYSTEM"


class TestNotificationResponse:
    """Test NotificationResponse schema."""
    
    def test_notification_response_valid(self):
        """Test valid NotificationResponse creation."""
        data = {
            "id": "notif-123",
            "title": "Test Notification",
            "message": "Test message",
            "notification_type": "SYSTEM_ALERT",
            "severity": "INFO",
            "module": "SYSTEM",
            "entity_type": "SYSTEM_ALERT",
            "entity_id": None,
            "is_read": False,
            "created_at": datetime.utcnow().isoformat(),
            "time_ago": "Just now"
        }
        
        response = NotificationResponse(**data)
        
        assert response.id == "notif-123"
        assert response.title == "Test Notification"
        assert response.message == "Test message"
        assert response.is_read == False
    
    def test_notification_response_with_entity(self):
        """Test NotificationResponse with entity_type and entity_id."""
        data = {
            "id": "notif-123",
            "title": "Ticket Created",
            "message": "New ticket",
            "notification_type": "TICKET_UPDATE",
            "severity": "INFO",
            "module": "SUPPORT",
            "entity_type": "TICKET",
            "entity_id": "ticket-456",
            "is_read": False,
            "created_at": datetime.utcnow().isoformat(),
            "time_ago": "5 minutes ago"
        }
        
        response = NotificationResponse(**data)
        
        assert response.entity_type == "TICKET"
        assert response.entity_id == "ticket-456"
    
    def test_notification_response_optional_fields(self):
        """Test NotificationResponse with optional fields as None."""
        data = {
            "id": "notif-123",
            "title": "Test",
            "message": "Message",
            "notification_type": "SYSTEM_ALERT",
            "severity": "INFO",
            "module": "SYSTEM",
            "entity_type": None,
            "entity_id": None,
            "is_read": False,
            "created_at": datetime.utcnow().isoformat(),
            "time_ago": "Just now"
        }
        
        response = NotificationResponse(**data)
        
        assert response.entity_type is None
        assert response.entity_id is None


class TestNotificationListResponse:
    """Test NotificationListResponse schema."""
    
    def test_notification_list_response_valid(self):
        """Test valid NotificationListResponse creation."""
        notifications = [
            {
                "id": "notif-1",
                "title": "Test 1",
                "message": "Message 1",
                "notification_type": "SYSTEM_ALERT",
                "severity": "INFO",
                "module": "SYSTEM",
                "entity_type": None,
                "entity_id": None,
                "is_read": False,
                "created_at": datetime.utcnow().isoformat(),
                "time_ago": "Just now"
            }
        ]
        
        data = {
            "notifications": notifications,
            "total": 1,
            "unread_count": 1
        }
        
        response = NotificationListResponse(**data)
        
        assert len(response.notifications) == 1
        assert response.total == 1
        assert response.unread_count == 1
    
    def test_notification_list_response_empty(self):
        """Test NotificationListResponse with empty list."""
        data = {
            "notifications": [],
            "total": 0,
            "unread_count": 0
        }
        
        response = NotificationListResponse(**data)
        
        assert len(response.notifications) == 0
        assert response.total == 0
        assert response.unread_count == 0


class TestUnreadCountResponse:
    """Test UnreadCountResponse schema."""
    
    def test_unread_count_response_valid(self):
        """Test valid UnreadCountResponse creation."""
        data = {
            "unread_count": 5,
            "total": 10
        }
        
        response = UnreadCountResponse(**data)
        
        assert response.unread_count == 5
        assert response.total == 10
    
    def test_unread_count_response_zero(self):
        """Test UnreadCountResponse with zero counts."""
        data = {
            "unread_count": 0,
            "total": 0
        }
        
        response = UnreadCountResponse(**data)
        
        assert response.unread_count == 0
        assert response.total == 0


class TestMarkAsReadResponse:
    """Test MarkAsReadResponse schema."""
    
    def test_mark_as_read_response_success(self):
        """Test successful MarkAsReadResponse."""
        data = {
            "success": True,
            "marked_count": 1
        }
        
        response = MarkAsReadResponse(**data)
        
        assert response.success == True
        assert response.marked_count == 1
    
    def test_mark_as_read_response_bulk(self):
        """Test MarkAsReadResponse for bulk operation."""
        data = {
            "success": True,
            "marked_count": 10
        }
        
        response = MarkAsReadResponse(**data)
        
        assert response.marked_count == 10


class TestBroadcastNotificationRequest:
    """Test BroadcastNotificationRequest schema."""
    
    def test_broadcast_request_minimal(self):
        """Test minimal BroadcastNotificationRequest."""
        data = {
            "title": "System Announcement",
            "message": "Maintenance scheduled"
        }
        
        request = BroadcastNotificationRequest(**data)
        
        assert request.title == "System Announcement"
        assert request.message == "Maintenance scheduled"
        assert request.notification_type == NotificationTypeEnum.VERSION_UPDATE
        assert request.severity == NotificationSeverityEnum.INFO
        assert request.module == NotificationModuleEnum.SYSTEM
    
    def test_broadcast_request_with_all_fields(self):
        """Test BroadcastNotificationRequest with all fields."""
        data = {
            "title": "Broadcast Test",
            "message": "Broadcast message",
            "notification_type": NotificationTypeEnum.SYSTEM_ALERT,
            "severity": NotificationSeverityEnum.CRITICAL,
            "module": NotificationModuleEnum.SYSTEM,
            "tenant_ids": ["tenant-1", "tenant-2"]
        }
        
        request = BroadcastNotificationRequest(**data)
        
        assert request.title == "Broadcast Test"
        assert request.severity == NotificationSeverityEnum.CRITICAL
        assert request.tenant_ids == ["tenant-1", "tenant-2"]
    
    def test_broadcast_request_validation(self):
        """Test BroadcastNotificationRequest field validation."""
        # Title is required
        with pytest.raises(Exception):  # Pydantic ValidationError
            BroadcastNotificationRequest(message="Message only")
        
        # Message is required
        with pytest.raises(Exception):  # Pydantic ValidationError
            BroadcastNotificationRequest(title="Title only")


class TestSchemaDefaults:
    """Test schema default values."""
    
    def test_broadcast_request_defaults(self):
        """Test BroadcastNotificationRequest default values."""
        request = BroadcastNotificationRequest(
            title="Test",
            message="Message"
        )
        
        assert request.notification_type == NotificationTypeEnum.VERSION_UPDATE
        assert request.severity == NotificationSeverityEnum.INFO
        assert request.module == NotificationModuleEnum.SYSTEM
        assert request.tenant_ids is None


class TestSchemaSerialization:
    """Test schema serialization."""
    
    def test_notification_response_serialization(self):
        """Test NotificationResponse can be serialized to dict."""
        data = {
            "id": "notif-123",
            "title": "Test",
            "message": "Message",
            "notification_type": "SYSTEM_ALERT",
            "severity": "INFO",
            "module": "SYSTEM",
            "entity_type": None,
            "entity_id": None,
            "is_read": False,
            "created_at": datetime.utcnow().isoformat(),
            "time_ago": "Just now"
        }
        
        response = NotificationResponse(**data)
        serialized = response.dict()
        
        assert isinstance(serialized, dict)
        assert serialized["id"] == "notif-123"
        assert serialized["title"] == "Test"
    
    def test_notification_list_response_serialization(self):
        """Test NotificationListResponse can be serialized to dict."""
        data = {
            "notifications": [],
            "total": 0,
            "unread_count": 0
        }
        
        response = NotificationListResponse(**data)
        serialized = response.dict()
        
        assert isinstance(serialized, dict)
        assert "notifications" in serialized
        assert "total" in serialized
        assert "unread_count" in serialized
