"""
Shared fixtures for lab module tests.
"""

from datetime import datetime
import uuid

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from auth import get_current_admin, get_current_superadmin, get_current_user, get_db
from models import (
    Membership,
    RoleEnum,
    Tenant,
    User,
    Notification,
)
from models.sandbox import Sandbox, SandboxCredentialLink, SandboxAuditLog
from models.system import System


@pytest.fixture
def db_session() -> Session:
    """Create an in-memory SQLite database session for testing."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    tables = [
        Tenant.__table__,
        User.__table__,
        Membership.__table__,
        System.__table__,
        Sandbox.__table__,
        SandboxCredentialLink.__table__,
        SandboxAuditLog.__table__,
        Notification.__table__,
    ]
    for table in tables:
        table.create(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        for table in reversed(tables):
            table.drop(bind=engine, checkfirst=True)
        engine.dispose()


@pytest.fixture
def client_factory(db_session: Session):
    """Factory to create test clients with dependency overrides."""
    def _make(
        router_obj,
        *,
        prefix: str = "",
        current_user: User | None = None,
        current_admin: User | None = None,
        current_superadmin: User | None = None,
    ) -> TestClient:
        app = FastAPI()
        app.include_router(router_obj, prefix=prefix)

        def override_get_db():
            yield db_session

        app.dependency_overrides[get_db] = override_get_db
        if current_user is not None:
            app.dependency_overrides[get_current_user] = lambda: current_user
        if current_admin is not None:
            app.dependency_overrides[get_current_admin] = lambda: current_admin
        if current_superadmin is not None:
            app.dependency_overrides[get_current_superadmin] = lambda: current_superadmin
        return TestClient(app)

    return _make


@pytest.fixture
def make_tenant(db_session: Session):
    """Factory to create test tenants."""
    def _make(name: str = "TestTenant") -> Tenant:
        tenant = Tenant(id=str(uuid.uuid4()), name=f"{name}-{uuid.uuid4().hex[:6]}")
        db_session.add(tenant)
        db_session.commit()
        db_session.refresh(tenant)
        return tenant

    return _make


@pytest.fixture
def make_user(db_session: Session):
    """Factory to create test users."""
    def _make(
        email_prefix: str = "user",
        *,
        superadmin: bool = False,
        tenant_id: str | None = None,
    ) -> User:
        user = User(
            id=str(uuid.uuid4()),
            email=f"{email_prefix}-{uuid.uuid4().hex[:6]}@example.com",
            password_hash="hashed-password",
            full_name=f"{email_prefix.title()} User",
            superadmin=superadmin,
        )
        db_session.add(user)
        db_session.commit()
        db_session.refresh(user)
        # Attach tenant_id as attribute for convenience in tests
        user.tenant_id = tenant_id
        return user

    return _make


@pytest.fixture
def make_membership(db_session: Session):
    """Factory to create test memberships."""
    def _make(tenant_id: str, user_id: str, role: RoleEnum | str) -> Membership:
        membership = Membership(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            user_id=user_id,
            role=role,
        )
        db_session.add(membership)
        db_session.commit()
        db_session.refresh(membership)
        return membership

    return _make


@pytest.fixture
def make_system(db_session: Session):
    """Factory to create test systems."""
    def _make(
        *,
        name: str = "TestSystem",
        category: str = "SIEM",
        tenant_id: str | None = None,
        logo_url: str | None = "https://example.com/logo.png",
        description: str | None = "Test system description",
        api_link: str | None = "https://api.example.com",
        url_endpoints: str | None = None,
        supports_virtual: bool = True,
        supports_live: bool = True,
        is_active: bool = True,
    ) -> System:
        system = System(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            name=f"{name}-{uuid.uuid4().hex[:6]}",
            category=category,
            logo_url=logo_url,
            description=description,
            api_link=api_link,
            url_endpoints=url_endpoints,
            supports_virtual=supports_virtual,
            supports_live=supports_live,
            is_active=is_active,
        )
        db_session.add(system)
        db_session.commit()
        db_session.refresh(system)
        return system

    return _make


@pytest.fixture
def make_sandbox(db_session: Session):
    """Factory to create test sandboxes."""
    def _make(
        tenant_id: str,
        requested_by: str,
        *,
        system_name: str = "TestSystem",
        sandbox_type: str = "virtual",
        status: str = "requested",
        connector_type: str | None = "SIEM",
        description: str | None = "Test sandbox",
        priority: str | None = "high",
        due_date: str | None = None,
        environment_url: str | None = None,
        dataset_size: str | None = None,
        environment_type: str | None = None,
        custom_endpoints: str | None = None,
        selected_endpoints: str | None = None,
        data_gen_requested: bool = False,
        endpoints_change_requested: bool = False,
    ) -> Sandbox:
        sandbox = Sandbox(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            system_name=system_name,
            sandbox_type=sandbox_type,
            status=status,
            requested_by=requested_by,
            connector_type=connector_type,
            description=description,
            priority=priority,
            due_date=due_date,
            environment_url=environment_url,
            dataset_size=dataset_size,
            environment_type=environment_type,
            custom_endpoints=custom_endpoints,
            selected_endpoints=selected_endpoints,
            data_gen_requested=data_gen_requested,
            endpoints_change_requested=endpoints_change_requested,
        )
        db_session.add(sandbox)
        db_session.commit()
        db_session.refresh(sandbox)
        return sandbox

    return _make


@pytest.fixture
def make_credential_link(db_session: Session):
    """Factory to create test credential links."""
    def _make(
        sandbox_id: str,
        tenant_id: str,
        *,
        token: str | None = None,
        expires_at: datetime | None = None,
        is_revoked: bool = False,
    ) -> SandboxCredentialLink:
        link = SandboxCredentialLink(
            id=str(uuid.uuid4()),
            sandbox_id=sandbox_id,
            tenant_id=tenant_id,
            token=token or str(uuid.uuid4()),
            expires_at=expires_at or datetime.utcnow(),
            is_revoked=is_revoked,
        )
        db_session.add(link)
        db_session.commit()
        db_session.refresh(link)
        return link

    return _make


@pytest.fixture
def make_audit_log(db_session: Session):
    """Factory to create test audit logs."""
    def _make(
        sandbox_id: str,
        tenant_id: str,
        actor_id: str,
        *,
        action: str = "requested",
        from_status: str | None = None,
        to_status: str | None = None,
        notes: str | None = None,
    ) -> SandboxAuditLog:
        log = SandboxAuditLog(
            id=str(uuid.uuid4()),
            sandbox_id=sandbox_id,
            tenant_id=tenant_id,
            actor_id=actor_id,
            action=action,
            from_status=from_status,
            to_status=to_status,
            notes=notes,
        )
        db_session.add(log)
        db_session.commit()
        db_session.refresh(log)
        return log

    return _make
