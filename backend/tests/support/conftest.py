"""
Support module unit test fixtures and configuration.

Provides mock-based fixtures for support module unit tests including:
- Mock database sessions
- Service instances with mocked dependencies
- Autouse fixtures to disable external integrations
"""

import os
import sys
from unittest.mock import patch, Mock

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))


@pytest.fixture(autouse=True)
def mock_email_notifications():
    """
    Automatically mock all email/notification services to prevent actual sending.

    Yields:
        Mock: Mocked notification service instance.
    """
    with patch('modules.support.service.NotificationService') as mock_service:
        mock_instance = Mock()
        mock_service.return_value = mock_instance
        mock_instance.send_ticket_created_email = Mock()
        mock_instance.send_ticket_updated_email = Mock()
        mock_instance.send_ticket_closed_email = Mock()
        mock_instance.send_status_changed_email = Mock()
        mock_instance.send_assignment_email = Mock()
        mock_instance.send_comment_added_email = Mock()
        mock_instance.send_escalation_email = Mock()
        mock_instance.send_reopened_email = Mock()
        yield mock_instance


@pytest.fixture(autouse=True)
def mock_background_tasks():
    """
    Automatically mock BackgroundTasks to prevent actual async task execution.

    Yields:
        Mock: Mocked BackgroundTasks instance.
    """
    with patch('fastapi.BackgroundTasks') as mock_tasks:
        mock_instance = Mock()
        mock_instance.add_task = Mock()
        mock_tasks.return_value = mock_instance
        yield mock_instance


@pytest.fixture(autouse=True)
def mock_audit_logging():
    """
    Mock audit service to reduce database operations during tests.

    Yields:
        Mock: Mocked audit service instance.
    """
    with patch('modules.support.service.AuditService') as mock_service:
        mock_instance = Mock()
        mock_service.return_value = mock_instance
        mock_instance.log_event = Mock()
        yield mock_instance


@pytest.fixture
def mock_db():
    """
    Provide a mock database session for unit tests.

    Returns:
        Mock: Mocked database session.
    """
    return Mock()


@pytest.fixture
def activity_service(mock_db):
    """
    Provide an ActivityService instance with mocked database.

    Args:
        mock_db: Mock database session fixture.

    Returns:
        ActivityService: Service instance for testing.
    """
    from modules.support.service import ActivityService
    return ActivityService(mock_db)


@pytest.fixture
def attachment_service(mock_db):
    """
    Provide an AttachmentService instance with mocked database.

    Args:
        mock_db: Mock database session fixture.

    Returns:
        AttachmentService: Service instance for testing.
    """
    from modules.support.service import AttachmentService
    return AttachmentService(mock_db)


@pytest.fixture
def ticket_service(mock_db):
    """
    Provide a TicketService instance with mocked database.

    Args:
        mock_db: Mock database session fixture.

    Returns:
        TicketService: Service instance for testing.
    """
    from modules.support.service import TicketService
    return TicketService(mock_db)


@pytest.fixture
def board_service(mock_db):
    """
    Provide a BoardService instance with mocked database.

    Args:
        mock_db: Mock database session fixture.

    Returns:
        BoardService: Service instance for testing.
    """
    from modules.support.service import BoardService
    return BoardService(mock_db)


@pytest.fixture
def comment_service(mock_db):
    """
    Provide a CommentService instance with mocked database.

    Args:
        mock_db: Mock database session fixture.

    Returns:
        CommentService: Service instance for testing.
    """
    from modules.support.service import CommentService
    return CommentService(mock_db)


@pytest.fixture
def deduplication_service(mock_db):
    """
    Provide a DeduplicationService instance with mocked database.

    Args:
        mock_db: Mock database session fixture.

    Returns:
        DeduplicationService: Service instance for testing.
    """
    from modules.support.service import DeduplicationService
    return DeduplicationService(mock_db)


@pytest.fixture(autouse=True)
def fast_test_environment(monkeypatch):
    """
    Configure environment for fast unit test execution.

    Args:
        monkeypatch: Pytest monkeypatch fixture.
    """
    monkeypatch.setenv("TEST_MODE", "true")
    monkeypatch.setenv("DISABLE_EMAIL", "true")
    monkeypatch.setenv("DISABLE_NOTIFICATIONS", "true")
    monkeypatch.setenv("DATABASE_TIMEOUT", "1")
    monkeypatch.setenv("API_TIMEOUT", "1")
