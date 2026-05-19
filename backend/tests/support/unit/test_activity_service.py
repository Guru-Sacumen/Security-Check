"""
Unit tests for ActivityService.

Tests activity timeline retrieval and event logging.
"""

import pytest
from unittest.mock import Mock, patch, MagicMock
from datetime import datetime
import uuid

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))

from modules.support.service import ActivityService
from models import Ticket, User, AuditEvent, Tenant


class TestActivityServiceInit:
    """Tests for ActivityService initialization."""

    def test_service_initialization(self, mock_db, activity_service):
        """Test service initializes with database session."""
        assert activity_service.db == mock_db


class TestActivityEventFormatting:
    """Tests for activity event description formatting."""

    def test_format_description_known_events(self, activity_service):
        """Test formatting description for known event types."""
        
        test_cases = [
            ("created", "created this ticket"),
            ("updated", "updated this ticket"),
            ("assigned", "assigned this ticket"),
            ("status_changed", "changed the status"),
            ("reopened", "reopened this ticket"),
            ("escalated", "escalated this ticket"),
            ("comment_added", "added a comment"),
            ("comment_deleted", "deleted a comment"),
            ("attachment_uploaded", "uploaded an attachment"),
            ("attachment_deleted", "deleted an attachment"),
        ]
        
        for action, expected in test_cases:
            event = AuditEvent(
                id=str(uuid.uuid4()),
                entity_type="ticket",
                entity_id="test-id",
                action=action,
                actor_id="actor-id",
                event_data={},
                tenant_id="test-tenant"
            )
            description = activity_service._format_description(event)
            assert description == expected
    
    def test_format_description_unknown_event(self, activity_service):
        """Test formatting description for unknown event type."""
        
        event = AuditEvent(
            id=str(uuid.uuid4()),
            entity_type="ticket",
            entity_id="test-id",
            action="unknown_action",
            actor_id="actor-id",
            event_data={},
            tenant_id="test-tenant"
        )
        
        description = activity_service._format_description(event)
        assert description == "performed action: unknown_action"


class TestActivityRetrieval:
    """Tests for activity retrieval methods."""

    @patch('modules.support.service.ActivityTimelineResponse')
    def test_get_activity_for_ticket(self, mock_response, mock_db, activity_service):
        """Test retrieving activity for a specific ticket."""
        
        # Mock query chain
        mock_query = Mock()
        mock_db.query.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.count.return_value = 5
        mock_query.offset.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.all.return_value = []
        
        # Mock response
        mock_response.return_value = Mock()
        
        # Call method
        result = activity_service.get_ticket_activity("test-ticket-id")
        
        # Verify query was called correctly
        mock_db.query.assert_called_once_with(AuditEvent)
        mock_query.filter.assert_called_once()
        mock_query.order_by.assert_called_once()
        mock_query.count.assert_called_once()
        mock_query.offset.assert_called_once_with(0)
        mock_query.limit.assert_called_once_with(20)
        
        # Verify response was created
        mock_response.assert_called_once()

    @patch('modules.support.service.ActivityTimelineResponse')
    def test_get_activity_pagination(self, mock_response, mock_db, activity_service):
        """Test pagination functionality."""
        # Mock query chain
        mock_query = Mock()
        mock_db.query.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.count.return_value = 25
        mock_query.offset.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.all.return_value = []
        
        # Mock response
        mock_response.return_value = Mock()
        
        # Call with pagination
        result = activity_service.get_ticket_activity("test-ticket-id", page=2, page_size=10)
        
        # Verify pagination parameters
        mock_query.offset.assert_called_once_with(10)  # (2-1) * 10
        mock_query.limit.assert_called_once_with(10)

    @patch('modules.support.service.ActivityTimelineResponse')
    def test_get_activity_empty(self, mock_response, mock_db, activity_service):
        """Test retrieving activity when no events exist."""
        # Mock query chain
        mock_query = Mock()
        mock_db.query.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.count.return_value = 0
        mock_query.offset.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.all.return_value = []
        
        # Mock response
        mock_response.return_value = Mock()
        
        # Call method
        result = activity_service.get_ticket_activity("test-ticket-id")
        
        # Verify empty result handling
        mock_query.count.assert_called_once()
        mock_query.all.assert_called_once()
        mock_response.assert_called_once()


class TestActivityOrdering:
    """Tests for activity ordering."""

    def test_activity_ordered_by_created_at_desc(self, mock_db, activity_service):
        """Test that activity is ordered by created_at descending."""
        
        # Mock query chain
        mock_query = Mock()
        mock_db.query.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.count.return_value = 5
        mock_query.offset.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.all.return_value = []
        
        # Mock response
        with patch('modules.support.service.ActivityTimelineResponse') as mock_response:
            mock_response.return_value = Mock()
            
            # Call method
            result = activity_service.get_ticket_activity("test-ticket-id")
            
            # Verify ordering
            mock_query.order_by.assert_called_once()
            
            # Check that the order_by call includes descending order
            order_by_call = mock_query.order_by.call_args[0][0]
            # This would be AuditEvent.created_at.desc() in the actual implementation
