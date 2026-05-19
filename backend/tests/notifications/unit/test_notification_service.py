"""
Unit tests for NotificationService.

Tests notification CRUD operations, deduplication, broadcasting,
search, and cleanup functionality with fully mocked dependencies.
"""

import uuid
from datetime import datetime, timedelta
from unittest.mock import Mock, MagicMock, patch

import pytest
from sqlalchemy import and_, desc

from models import Notification, User, Tenant, Membership, RoleEnum
from modules.notifications.service import NotificationService
from modules.notifications.schemas import NotificationModuleEnum


class TestNotificationServiceCreate:
    """Test notification creation functionality."""
    
    def test_create_notification_basic(self, mock_db, test_tenant, test_member_user):
        """Test basic notification creation."""
        service = NotificationService(mock_db)
        
        # Mock query to return None (no duplicate)
        mock_query = MagicMock()
        mock_query.filter.return_value.first.return_value = None
        mock_db.query.return_value = mock_query
        
        notification = service.create_notification(
            tenant_id=test_tenant.id,
            recipient_user_id=test_member_user.id,
            title="Test Notification",
            message="Test message",
            notification_type="SYSTEM_ALERT",
            severity="INFO",
            module="SYSTEM"
        )
        
        assert notification is not None
        assert notification.title == "Test Notification"
        assert notification.message == "Test message"
        assert notification.is_read == False
        assert notification.tenant_id == test_tenant.id
        assert notification.recipient_user_id == test_member_user.id
        mock_db.add.assert_called_once()
        mock_db.flush.assert_called_once()
    
    def test_create_notification_with_entity(self, mock_db, test_tenant, test_member_user):
        """Test notification creation with entity type and ID."""
        service = NotificationService(mock_db)
        
        # Mock query to return None (no duplicate)
        mock_query = MagicMock()
        mock_query.filter.return_value.first.return_value = None
        mock_db.query.return_value = mock_query
        
        notification = service.create_notification(
            tenant_id=test_tenant.id,
            recipient_user_id=test_member_user.id,
            title="Ticket Created",
            message="New ticket",
            entity_type="TICKET",
            entity_id="ticket-123"
        )
        
        assert notification is not None
        assert notification.entity_type == "TICKET"
        assert notification.entity_id == "ticket-123"
    
    def test_create_notification_with_deduplication(self, mock_db, test_tenant, test_member_user):
        """Test duplicate prevention within 10-second window."""
        service = NotificationService(mock_db)
        
        # Mock existing notification (duplicate)
        existing_notification = Notification(
            id=str(uuid.uuid4()),
            tenant_id=test_tenant.id,
            recipient_user_id=test_member_user.id,
            title="Duplicate Test",
            message="Message",
            entity_type="TICKET",
            entity_id="ticket-123",
            is_read=False,
            created_at=datetime.utcnow()
        )
        
        mock_query = MagicMock()
        mock_query.filter.return_value.first.return_value = existing_notification
        mock_db.query.return_value = mock_query
        
        # Attempt duplicate within 10 seconds
        notification = service.create_notification(
            tenant_id=test_tenant.id,
            recipient_user_id=test_member_user.id,
            title="Duplicate Test",
            message="Message",
            entity_type="TICKET",
            entity_id="ticket-123"
        )
        
        assert notification is None  # Should be blocked by deduplication
        mock_db.add.assert_not_called()
    
    def test_create_notification_without_entity_no_dedup(self, mock_db, test_tenant, test_member_user):
        """Test notification without entity_type/entity_id skips deduplication."""
        service = NotificationService(mock_db)
        
        notification = service.create_notification(
            tenant_id=test_tenant.id,
            recipient_user_id=test_member_user.id,
            title="No Entity",
            message="Message"
        )
        
        assert notification is not None
        # Query should not be called for deduplication
        mock_db.query.assert_not_called()
        mock_db.add.assert_called_once()
    
    def test_create_notification_with_actor(self, mock_db, test_tenant, test_member_user, test_admin_user):
        """Test notification creation with actor_user_id."""
        service = NotificationService(mock_db)
        
        mock_query = MagicMock()
        mock_query.filter.return_value.first.return_value = None
        mock_db.query.return_value = mock_query
        
        notification = service.create_notification(
            tenant_id=test_tenant.id,
            recipient_user_id=test_member_user.id,
            title="Test",
            message="Message",
            actor_user_id=test_admin_user.id
        )
        
        assert notification is not None
        assert notification.actor_user_id == test_admin_user.id


class TestNotificationServiceBroadcast:
    """Test notification broadcasting functionality."""
    
    def test_broadcast_to_tenant(self, mock_db, test_tenant, test_member_user, test_admin_user):
        """Test broadcasting to all tenant users."""
        service = NotificationService(mock_db)
        
        # Mock memberships query
        mock_membership1 = Mock()
        mock_membership1.user_id = test_member_user.id
        mock_membership2 = Mock()
        mock_membership2.user_id = test_admin_user.id
        
        mock_query = MagicMock()
        mock_query.filter.return_value.all.return_value = [mock_membership1, mock_membership2]
        mock_db.query.return_value = mock_query
        
        count = service.broadcast_to_tenant(
            tenant_id=test_tenant.id,
            title="Broadcast Test",
            message="Broadcast message"
        )
        
        assert count == 2
        assert mock_db.add.call_count == 2
    
    def test_broadcast_with_exclusions(self, mock_db, test_tenant, test_member_user, test_admin_user):
        """Test broadcasting with user exclusions."""
        service = NotificationService(mock_db)
        
        # Mock memberships query
        mock_membership1 = Mock()
        mock_membership1.user_id = test_member_user.id
        mock_membership2 = Mock()
        mock_membership2.user_id = test_admin_user.id
        
        mock_query = MagicMock()
        mock_query.filter.return_value.all.return_value = [mock_membership1, mock_membership2]
        mock_db.query.return_value = mock_query
        
        count = service.broadcast_to_tenant(
            tenant_id=test_tenant.id,
            title="Broadcast Test",
            message="Broadcast message",
            exclude_user_ids=[test_member_user.id]
        )
        
        assert count == 1  # Should only notify admin
        assert mock_db.add.call_count == 1
    
    def test_broadcast_to_all_tenants(self, mock_db, test_tenant, test_tenant2):
        """Test broadcasting to all tenants."""
        service = NotificationService(mock_db)
        
        # Mock tenants query
        mock_query = MagicMock()
        mock_query.all.return_value = [test_tenant, test_tenant2]
        mock_db.query.return_value = mock_query
        
        # Mock memberships for each tenant
        with patch.object(service, 'broadcast_to_tenant', return_value=2) as mock_broadcast:
            total = service.broadcast_to_all_tenants(
                title="System Announcement",
                message="Maintenance scheduled"
            )
            
            assert total == 4  # 2 users per tenant * 2 tenants
            assert mock_broadcast.call_count == 2


class TestNotificationServiceRetrieve:
    """Test notification retrieval functionality."""
    
    def test_get_notifications_basic(self, mock_db, test_tenant, test_member_user, test_notifications_batch):
        """Test basic notification retrieval."""
        service = NotificationService(mock_db)
        
        # Mock query
        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.all.return_value = test_notifications_batch
        mock_db.query.return_value = mock_query
        
        notifications = service.get_notifications(
            tenant_id=test_tenant.id,
            user_id=test_member_user.id
        )
        
        assert len(notifications) == 10
        assert all(isinstance(n, dict) for n in notifications)
        assert all('id' in n for n in notifications)
        assert all('title' in n for n in notifications)
    
    def test_get_notifications_with_search(self, mock_db, test_tenant, test_member_user):
        """Test search functionality in get_notifications."""
        service = NotificationService(mock_db)
        
        # Create test notifications with different titles
        notification1 = Notification(
            id=str(uuid.uuid4()),
            tenant_id=test_tenant.id,
            recipient_user_id=test_member_user.id,
            title="Ticket Created",
            message="New ticket",
            entity_type="TICKET",
            is_read=False,
            created_at=datetime.utcnow()
        )
        
        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.all.return_value = [notification1]
        mock_db.query.return_value = mock_query
        
        results = service.get_notifications(
            tenant_id=test_tenant.id,
            user_id=test_member_user.id,
            search_query="ticket"
        )
        
        assert len(results) == 1
        assert "Ticket" in results[0]["title"]
    
    def test_get_notifications_unread_filter(self, mock_db, test_tenant, test_member_user):
        """Test unread_only parameter."""
        service = NotificationService(mock_db)
        
        unread_notification = Notification(
            id=str(uuid.uuid4()),
            tenant_id=test_tenant.id,
            recipient_user_id=test_member_user.id,
            title="Unread",
            message="Message",
            entity_type="SYSTEM_ALERT",
            is_read=False,
            created_at=datetime.utcnow()
        )
        
        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.all.return_value = [unread_notification]
        mock_db.query.return_value = mock_query
        
        unread = service.get_notifications(
            tenant_id=test_tenant.id,
            user_id=test_member_user.id,
            unread_only=True
        )
        
        assert len(unread) == 1
        assert unread[0]["is_read"] == False
    
    def test_get_notifications_superadmin(self, mock_db, test_superadmin, test_notifications_batch):
        """Test superadmin sees notifications from all tenants."""
        service = NotificationService(mock_db)
        
        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.all.return_value = test_notifications_batch
        mock_db.query.return_value = mock_query
        
        notifications = service.get_notifications(
            tenant_id="",  # Ignored for superadmin
            user_id=test_superadmin.id,
            is_superadmin=True
        )
        
        assert len(notifications) >= 1
    
    def test_get_unread_count(self, mock_db, test_tenant, test_member_user):
        """Test getting unread count."""
        service = NotificationService(mock_db)
        
        # Mock base query that will be used for both total and unread counts
        mock_base_query = MagicMock()
        mock_base_query.filter.return_value = mock_base_query
        mock_base_query.count.side_effect = [10, 5]  # First call for total, second for unread
        
        mock_db.query.return_value = mock_base_query
        
        unread_count, total = service.get_unread_count(
            tenant_id=test_tenant.id,
            user_id=test_member_user.id
        )
        
        assert unread_count == 5
        assert total == 10


class TestNotificationServiceMarkRead:
    """Test mark as read functionality."""
    
    def test_mark_as_read_single(self, mock_db, test_member_user, test_notification):
        """Test marking individual notification as read."""
        service = NotificationService(mock_db)
        
        # Mock query to return notification
        mock_query = MagicMock()
        mock_query.filter.return_value.first.return_value = test_notification
        mock_db.query.return_value = mock_query
        
        success = service.mark_as_read(test_notification.id, test_member_user.id)
        
        assert success == True
        assert test_notification.is_read == True
        mock_db.flush.assert_called_once()
    
    def test_mark_as_read_not_found(self, mock_db, test_member_user):
        """Test marking non-existent notification returns False."""
        service = NotificationService(mock_db)
        
        # Mock query to return None
        mock_query = MagicMock()
        mock_query.filter.return_value.first.return_value = None
        mock_db.query.return_value = mock_query
        
        success = service.mark_as_read("non-existent-id", test_member_user.id)
        
        assert success == False
        mock_db.commit.assert_not_called()
    
    def test_mark_all_as_read(self, mock_db, test_tenant, test_member_user):
        """Test bulk mark as read."""
        service = NotificationService(mock_db)
        
        # Mock update query
        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.update.return_value = 5
        mock_db.query.return_value = mock_query
        
        count = service.mark_all_as_read(test_tenant.id, test_member_user.id)
        
        assert count == 5
        mock_db.flush.assert_called_once()


class TestNotificationServiceDelete:
    """Test notification deletion functionality."""
    
    def test_delete_notification(self, mock_db, test_member_user, test_notification):
        """Test deleting a notification."""
        service = NotificationService(mock_db)
        
        # Mock query to return notification
        mock_query = MagicMock()
        mock_query.filter.return_value.first.return_value = test_notification
        mock_db.query.return_value = mock_query
        
        success = service.delete_notification(test_notification.id, test_member_user.id)
        
        assert success == True
        mock_db.delete.assert_called_once_with(test_notification)
        mock_db.flush.assert_called_once()
    
    def test_delete_notification_not_found(self, mock_db, test_member_user):
        """Test deleting non-existent notification returns False."""
        service = NotificationService(mock_db)
        
        # Mock query to return None
        mock_query = MagicMock()
        mock_query.filter.return_value.first.return_value = None
        mock_db.query.return_value = mock_query
        
        success = service.delete_notification("non-existent-id", test_member_user.id)
        
        assert success == False
        mock_db.delete.assert_not_called()
    
    def test_delete_notification_wrong_user(self, mock_db, test_member_user, test_admin_user, test_notification):
        """Test user can only delete their own notifications."""
        service = NotificationService(mock_db)
        
        # Mock query to return None (not found for different user)
        mock_query = MagicMock()
        mock_query.filter.return_value.first.return_value = None
        mock_db.query.return_value = mock_query
        
        success = service.delete_notification(test_notification.id, test_admin_user.id)
        
        assert success == False


class TestNotificationServiceCleanup:
    """Test notification cleanup functionality."""
    
    def test_cleanup_expired_notifications(self, mock_db):
        """Test cleanup of old notifications."""
        service = NotificationService(mock_db)
        
        # Mock delete query - service does two delete operations
        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.delete.side_effect = [10, 5]  # First delete returns 10, second returns 5
        mock_db.query.return_value = mock_query
        
        deleted_count = service.cleanup_expired_notifications()
        
        assert deleted_count == 15  # 10 + 5 from both delete operations
        mock_db.commit.assert_called_once()  # Called once at the end


class TestNotificationServiceHelpers:
    """Test helper methods."""
    
    def test_get_time_ago_just_now(self, mock_db):
        """Test time formatting for recent notifications."""
        service = NotificationService(mock_db)
        
        now = datetime.utcnow()
        assert service._get_time_ago(now) == "Just now"
    
    def test_get_time_ago_minutes(self, mock_db):
        """Test time formatting for minutes."""
        service = NotificationService(mock_db)
        
        time = datetime.utcnow() - timedelta(minutes=5)
        result = service._get_time_ago(time)
        assert "minute" in result
    
    def test_get_time_ago_hours(self, mock_db):
        """Test time formatting for hours."""
        service = NotificationService(mock_db)
        
        time = datetime.utcnow() - timedelta(hours=2)
        result = service._get_time_ago(time)
        assert "hour" in result
    
    def test_get_time_ago_days(self, mock_db):
        """Test time formatting for days."""
        service = NotificationService(mock_db)
        
        time = datetime.utcnow() - timedelta(days=3)
        result = service._get_time_ago(time)
        assert "day" in result
    
    def test_get_severity_mapping(self, mock_db):
        """Test severity mapping from entity_type."""
        service = NotificationService(mock_db)
        
        assert service._get_severity("TICKET") == "INFO"
        assert service._get_severity("SANDBOX") == "INFO"
        assert service._get_severity(None) == "INFO"
    
    def test_get_module_mapping(self, mock_db):
        """Test module mapping from entity_type."""
        service = NotificationService(mock_db)
        
        assert service._get_module("TICKET") == "SUPPORT"
        assert service._get_module("SANDBOX") == "LAB"
        assert service._get_module("CONNECTOR") == "PRE-BUILT CONNECTORS"
        assert service._get_module("TEST") == "AUTOMATED TESTING"
        assert service._get_module("MONITOR") == "AGENTIC MONITOR"
        assert service._get_module(None) == "SYSTEM"
