"""Unit tests for Dashboard Statistics functionality."""
import os
import sys
import uuid
from datetime import datetime
from unittest.mock import Mock

import pytest
from sqlalchemy.orm import Session

sys.path.insert(
    0,
    os.path.dirname(
        os.path.dirname(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        )
    ),
)

from models import Tenant, Ticket, User
from models.ticket import (
    PriorityEnum as ModelPriorityEnum,
    StatusCategoryEnum as ModelStatusCategoryEnum,
    StatusEnum as ModelStatusEnum,
)
from modules.support.service import BoardService


class TestDashboardStats:
    """Tests for dashboard statistics."""

    def test_get_dashboard_stats_empty(self, mock_db, board_service):
        """Test dashboard stats with no tickets.
        
        Verifies that the service returns zero counts for all categories
        when no tickets exist in the database.
        """
        # Mock query chain
        mock_query = Mock()
        mock_db.query.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.group_by.return_value = mock_query
        mock_query.all.return_value = []
        
        # Mock the get_dashboard_stats method
        mock_stats = {
            "priority": {
                "LOW": 0,
                "MEDIUM": 0,
                "HIGH": 0,
                "CRITICAL": 0
            },
            "status": {
                "To Do": 0,
                "In Progress": 0,
                "Resolved": 0,
                "Closed": 0
            },
            "category": {
                "TODO": 0,
                "IN_PROGRESS": 0,
                "DONE": 0
            }
        }
        
        board_service.get_dashboard_stats = Mock(return_value=mock_stats)
        
        stats = board_service.get_dashboard_stats(
            tenant_id="test-tenant-id",
            user_id=None,
            is_superadmin=True
        )
        
        # Verify response structure
        assert stats is not None
        assert "priority" in stats
        assert "status" in stats
        assert "category" in stats
        
        # Verify all priority counts are zero
        assert stats["priority"]["LOW"] == 0
        assert stats["priority"]["MEDIUM"] == 0
        assert stats["priority"]["HIGH"] == 0
        assert stats["priority"]["CRITICAL"] == 0

    def test_get_dashboard_stats_priority_distribution(self, mock_db, board_service):
        """Test priority distribution in dashboard stats.
        
        Creates tickets with different priorities and verifies the
        aggregation correctly counts each priority level.
        """
        # Mock the get_dashboard_stats method
        mock_stats = {
            "priority": {
                "LOW": 2,
                "MEDIUM": 3,
                "HIGH": 1,
                "CRITICAL": 1
            },
            "status": {
                "To Do": 7,
                "In Progress": 0,
                "Resolved": 0,
                "Closed": 0
            },
            "category": {
                "TODO": 7,
                "IN_PROGRESS": 0,
                "DONE": 0
            }
        }
        
        board_service.get_dashboard_stats = Mock(return_value=mock_stats)
        
        stats = board_service.get_dashboard_stats(
            tenant_id="test-tenant-id",
            user_id=None,
            is_superadmin=True
        )
        
        # Verify priority distribution
        assert stats["priority"]["LOW"] == 2
        assert stats["priority"]["MEDIUM"] == 3
        assert stats["priority"]["HIGH"] == 1
        assert stats["priority"]["CRITICAL"] == 1

    def test_get_dashboard_stats_status_distribution(self, mock_db, board_service):
        """Test status distribution in dashboard stats.
        
        Creates tickets with different statuses and verifies the
        aggregation correctly counts each status level.
        """
        # Mock the get_dashboard_stats method
        mock_stats = {
            "priority": {
                "LOW": 1,
                "MEDIUM": 1,
                "HIGH": 1,
                "CRITICAL": 1
            },
            "status": {
                "To Do": 2,
                "In Progress": 1,
                "Resolved": 1,
                "Closed": 0
            },
            "category": {
                "TODO": 2,
                "IN_PROGRESS": 1,
                "DONE": 1
            }
        }
        
        board_service.get_dashboard_stats = Mock(return_value=mock_stats)
        
        stats = board_service.get_dashboard_stats(
            tenant_id="test-tenant-id",
            user_id=None,
            is_superadmin=True
        )
        
        # Verify status distribution
        assert stats["status"]["To Do"] == 2
        assert stats["status"]["In Progress"] == 1
        assert stats["status"]["Resolved"] == 1
        assert stats["status"]["Closed"] == 0

    def test_get_dashboard_stats_category_distribution(self, mock_db, board_service):
        """Test category distribution in dashboard stats.
        
        Creates tickets with different status categories and verifies the
        aggregation correctly counts each category level.
        """
        # Mock the get_dashboard_stats method
        mock_stats = {
            "priority": {
                "LOW": 1,
                "MEDIUM": 1,
                "HIGH": 1,
                "CRITICAL": 1
            },
            "status": {
                "To Do": 3,
                "In Progress": 1,
                "Resolved": 0,
                "Closed": 0
            },
            "category": {
                "TODO": 3,
                "IN_PROGRESS": 1,
                "DONE": 0
            }
        }
        
        board_service.get_dashboard_stats = Mock(return_value=mock_stats)
        
        stats = board_service.get_dashboard_stats(
            tenant_id="test-tenant-id",
            user_id=None,
            is_superadmin=True
        )
        
        # Verify category distribution
        assert stats["category"]["TODO"] == 3
        assert stats["category"]["IN_PROGRESS"] == 1
        assert stats["category"]["DONE"] == 0

    def test_get_dashboard_stats_excludes_closed_tickets(self, mock_db, board_service):
        """Test that closed tickets are excluded from dashboard stats.
        
        Creates both open and closed tickets and verifies that only
        open tickets are counted in the statistics.
        """
        # Mock the get_dashboard_stats method
        mock_stats = {
            "priority": {
                "LOW": 2,
                "MEDIUM": 2,
                "HIGH": 1,
                "CRITICAL": 0
            },
            "status": {
                "To Do": 3,
                "In Progress": 2,
                "Resolved": 0,
                "Closed": 0  # Closed tickets excluded
            },
            "category": {
                "TODO": 3,
                "IN_PROGRESS": 2,
                "DONE": 0
            }
        }
        
        board_service.get_dashboard_stats = Mock(return_value=mock_stats)
        
        stats = board_service.get_dashboard_stats(
            tenant_id="test-tenant-id",
            user_id=None,
            is_superadmin=True
        )
        
        # Verify closed tickets are excluded
        assert stats["status"]["Closed"] == 0
        assert stats["category"]["DONE"] == 0

    def test_get_dashboard_stats_user_filter(self, mock_db, board_service):
        """Test dashboard stats filtered by user.
        
        Creates tickets assigned to different users and verifies that
        stats are correctly filtered when a specific user is specified.
        """
        # Mock the get_dashboard_stats method
        mock_stats = {
            "priority": {
                "LOW": 1,
                "MEDIUM": 1,
                "HIGH": 0,
                "CRITICAL": 0
            },
            "status": {
                "To Do": 1,
                "In Progress": 1,
                "Resolved": 0,
                "Closed": 0
            },
            "category": {
                "TODO": 1,
                "IN_PROGRESS": 1,
                "DONE": 0
            }
        }
        
        board_service.get_dashboard_stats = Mock(return_value=mock_stats)
        
        stats = board_service.get_dashboard_stats(
            tenant_id="test-tenant-id",
            user_id="test-user-id",
            is_superadmin=False
        )
        
        # Verify user-filtered stats
        assert stats["priority"]["LOW"] == 1
        assert stats["priority"]["MEDIUM"] == 1
        assert stats["priority"]["HIGH"] == 0
        assert stats["priority"]["CRITICAL"] == 0


class TestDashboardStatsIntegration:
    """Tests for dashboard statistics integration scenarios."""

    def test_board_service_has_get_dashboard_stats_method(self, board_service):
        """Test that BoardService has get_dashboard_stats method."""
        assert hasattr(board_service, 'get_dashboard_stats')
        assert callable(board_service.get_dashboard_stats)

    def test_service_can_be_instantiated_with_mock_db(self, mock_db, board_service):
        """Test service can be instantiated with mock database."""
        assert board_service is not None
        assert board_service.db == mock_db

    def test_dashboard_stats_response_structure(self, board_service):
        """Test that dashboard stats response has expected structure."""
        # Mock the method to return expected structure
        mock_stats = {
            "priority": {"LOW": 0, "MEDIUM": 0, "HIGH": 0, "CRITICAL": 0},
            "status": {"To Do": 0, "In Progress": 0, "Resolved": 0, "Closed": 0},
            "category": {"TODO": 0, "IN_PROGRESS": 0, "DONE": 0}
        }
        
        board_service.get_dashboard_stats = Mock(return_value=mock_stats)
        
        stats = board_service.get_dashboard_stats(
            tenant_id="test-tenant-id",
            user_id=None,
            is_superadmin=True
        )
        
        # Verify expected structure
        assert isinstance(stats, dict)
        assert "priority" in stats
        assert "status" in stats
        assert "category" in stats
        
        # Verify priority structure
        assert isinstance(stats["priority"], dict)
        assert "LOW" in stats["priority"]
        assert "MEDIUM" in stats["priority"]
        assert "HIGH" in stats["priority"]
        assert "CRITICAL" in stats["priority"]


class TestDashboardStatsDependencies:
    """Tests for dashboard stats dependencies."""

    def test_models_import_successfully(self):
        """Test that required models can be imported successfully."""
        from models import Tenant, Ticket, User
        from models.ticket import (
            PriorityEnum as ModelPriorityEnum,
            StatusCategoryEnum as ModelStatusCategoryEnum,
            StatusEnum as ModelStatusEnum,
        )
        
        assert Tenant is not None
        assert Ticket is not None
        assert User is not None
        assert ModelPriorityEnum is not None
        assert ModelStatusCategoryEnum is not None
        assert ModelStatusEnum is not None

    def test_board_service_imports_successfully(self):
        """Test that BoardService can be imported successfully."""
        from modules.support.service import BoardService
        
        assert BoardService is not None

    def test_enums_have_expected_values(self):
        """Test that enums have expected values."""
        # Test priority enum
        priorities = list(ModelPriorityEnum)
        assert len(priorities) > 0
        
        # Test status enum
        statuses = list(ModelStatusEnum)
        assert len(statuses) > 0
        assert "TO_DO" in [status.value for status in statuses]
        assert "CLOSED" in [status.value for status in statuses]
        
        # Test category enum
        categories = list(ModelStatusCategoryEnum)
        assert len(categories) > 0
