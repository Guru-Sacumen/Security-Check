"""
Notification module test fixtures and configuration.

Provides common fixtures for notification tests including:
- Test notifications with various states
- NotificationService instances
- Mock database sessions
"""

import uuid
from datetime import datetime, timedelta
from typing import Generator
from unittest.mock import Mock, MagicMock

import pytest
from sqlalchemy.orm import Session

from models import Notification, User, Tenant, Membership, RoleEnum
from modules.notifications.service import NotificationService


@pytest.fixture
def mock_db() -> Mock:
    """
    Create a mock database session.
    
    Returns:
        Mock: Mock database session with common methods.
    """
    db = Mock(spec=Session)
    db.query = Mock()
    db.add = Mock()
    db.commit = Mock()
    db.flush = Mock()
    db.refresh = Mock()
    db.delete = Mock()
    return db


@pytest.fixture
def notification_service(mock_db: Mock) -> NotificationService:
    """
    Create NotificationService instance with mock database.
    
    Args:
        mock_db: Mock database session.
        
    Returns:
        NotificationService: Service instance for testing.
    """
    return NotificationService(mock_db)


@pytest.fixture
def test_tenant() -> Tenant:
    """
    Create a test tenant instance (mock, no database).
    
    Returns:
        Tenant: Test tenant instance.
    """
    tenant = Tenant(
        id=str(uuid.uuid4()),
        name="Test Company",
        domain="test.example.com",
        created_at=datetime.utcnow()
    )
    return tenant


@pytest.fixture
def test_member_user(test_tenant: Tenant) -> User:
    """
    Create a test member user instance (mock, no database).
    
    Args:
        test_tenant: Test tenant fixture.
        
    Returns:
        User: Test member user instance.
    """
    user = User(
        id=str(uuid.uuid4()),
        email="member@test.com",
        full_name="Test Member",
        password_hash="hashed_password",
        superadmin=False,
        tenant_id=test_tenant.id,
        auth_provider_enabled=False,
        created_at=datetime.utcnow()
    )
    return user


@pytest.fixture
def test_admin_user(test_tenant: Tenant) -> User:
    """
    Create a test admin user instance (mock, no database).
    
    Args:
        test_tenant: Test tenant fixture.
        
    Returns:
        User: Test admin user instance.
    """
    user = User(
        id=str(uuid.uuid4()),
        email="admin@test.com",
        full_name="Test Admin",
        password_hash="hashed_password",
        superadmin=False,
        tenant_id=test_tenant.id,
        auth_provider_enabled=False,
        created_at=datetime.utcnow()
    )
    return user


@pytest.fixture
def test_superadmin() -> User:
    """
    Create a test superadmin user instance (mock, no database).
    
    Returns:
        User: Test superadmin user instance.
    """
    user = User(
        id=str(uuid.uuid4()),
        email="superadmin@test.com",
        full_name="Test Superadmin",
        password_hash="hashed_password",
        superadmin=True,
        tenant_id=None,
        auth_provider_enabled=False,
        created_at=datetime.utcnow()
    )
    return user


@pytest.fixture
def test_notification(test_tenant: Tenant, test_member_user: User) -> Notification:
    """
    Create a test notification instance.
    
    Args:
        test_tenant: Test tenant fixture.
        test_member_user: Test member user fixture.
        
    Returns:
        Notification: Test notification instance.
    """
    return Notification(
        id=str(uuid.uuid4()),
        tenant_id=test_tenant.id,
        recipient_user_id=test_member_user.id,
        title="Test Notification",
        message="Test message",
        entity_type="SYSTEM_ALERT",
        is_read=False,
        created_at=datetime.utcnow()
    )


@pytest.fixture
def test_notification_read(test_tenant: Tenant, test_member_user: User) -> Notification:
    """
    Create a read test notification instance.
    
    Args:
        test_tenant: Test tenant fixture.
        test_member_user: Test member user fixture.
        
    Returns:
        Notification: Read test notification instance.
    """
    return Notification(
        id=str(uuid.uuid4()),
        tenant_id=test_tenant.id,
        recipient_user_id=test_member_user.id,
        title="Read Notification",
        message="This notification has been read",
        entity_type="SYSTEM_ALERT",
        is_read=True,
        created_at=datetime.utcnow() - timedelta(hours=1)
    )


@pytest.fixture
def test_notifications_batch(test_tenant: Tenant, test_member_user: User) -> list:
    """
    Create multiple test notifications.
    
    Args:
        test_tenant: Test tenant fixture.
        test_member_user: Test member user fixture.
        
    Returns:
        list: List of test notification instances.
    """
    notifications = []
    for i in range(10):
        notification = Notification(
            id=str(uuid.uuid4()),
            tenant_id=test_tenant.id,
            recipient_user_id=test_member_user.id,
            title=f"Notification {i}",
            message=f"Message {i}",
            entity_type="SYSTEM_ALERT",
            is_read=i % 2 == 0,  # Alternate read/unread
            created_at=datetime.utcnow() - timedelta(minutes=i)
        )
        notifications.append(notification)
    
    return notifications


@pytest.fixture
def test_tenant2() -> Tenant:
    """
    Create a second test tenant for isolation tests.
    
    Returns:
        Tenant: Second test tenant instance.
    """
    return Tenant(
        id=str(uuid.uuid4()),
        name="Test Tenant 2",
        domain="test2.example.com",
        created_at=datetime.utcnow()
    )


@pytest.fixture
def test_member_user2(test_tenant2: Tenant) -> User:
    """
    Create a second test user for tenant2.
    
    Args:
        test_tenant2: Second test tenant fixture.
        
    Returns:
        User: Second test user instance.
    """
    return User(
        id=str(uuid.uuid4()),
        email="member2@test2.com",
        full_name="Test Member 2",
        password_hash="hashed_password",
        superadmin=False,
        tenant_id=test_tenant2.id,
        auth_provider_enabled=False,
        created_at=datetime.utcnow()
    )


@pytest.fixture
def mock_query_result():
    """
    Create a mock query result that supports chaining.
    
    Returns:
        Mock: Mock query result with filter, order_by, all, first, count methods.
    """
    mock_result = MagicMock()
    mock_result.filter.return_value = mock_result
    mock_result.order_by.return_value = mock_result
    mock_result.all.return_value = []
    mock_result.first.return_value = None
    mock_result.count.return_value = 0
    mock_result.delete.return_value = 0
    return mock_result
