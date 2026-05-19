"""
Shared fixtures for integration module router tests.
"""

from datetime import datetime
from pathlib import Path
import uuid

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from auth import get_current_admin, get_current_superadmin, get_current_user, get_db
from models import (
    Connector,
    ConnectorCatalog,
    ConnectorRequest,
    ConnectorRequestStatus,
    Membership,
    RoleEnum,
    Tenant,
    TenantConnectorAsset,
    User,
)


@pytest.fixture
def db_session() -> Session:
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
        ConnectorCatalog.__table__,
        Connector.__table__,
        ConnectorRequest.__table__,
        TenantConnectorAsset.__table__,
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
    def _make(name: str = "Tenant") -> Tenant:
        tenant = Tenant(id=str(uuid.uuid4()), name=f"{name}-{uuid.uuid4().hex[:6]}")
        db_session.add(tenant)
        db_session.commit()
        db_session.refresh(tenant)
        return tenant

    return _make


@pytest.fixture
def make_user(db_session: Session):
    def _make(email_prefix: str = "user", *, superadmin: bool = False) -> User:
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
        return user

    return _make


@pytest.fixture
def make_membership(db_session: Session):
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
def make_catalog(db_session: Session):
    def _make(
        *,
        connector_id: str,
        name: str,
        connector_type: str,
        usecase: str | None = None,
        logo_url: str | None = None,
        guide_url: str | None = None,
        json_url: str | None = None,
        version_name: str | None = None,
    ) -> ConnectorCatalog:
        row = ConnectorCatalog(
            id=str(uuid.uuid4()),
            connector_id=connector_id,
            name=name,
            type=connector_type,
            usecase=usecase,
            logo_url=logo_url,
            guide_url=guide_url,
            json_url=json_url,
            version_name=version_name,
        )
        db_session.add(row)
        db_session.commit()
        db_session.refresh(row)
        return row

    return _make


@pytest.fixture
def make_connector(db_session: Session):
    def _make(
        tenant_id: str,
        *,
        name: str,
        category: str = "SIEM",
        connector_type: str = "prebuilt",
        logo_url: str | None = "https://example.com/logo.png",
        guide_url: str | None = None,
        json_url: str | None = None,
        version_name: str | None = None,
        update_available: bool = False,
        external_url: str = "https://example.com/connector",
    ) -> Connector:
        row = Connector(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            name=name,
            category=category,
            type=connector_type,
            logo_url=logo_url,
            guide_url=guide_url,
            json_url=json_url,
            version_name=version_name,
            update_available=update_available,
            external_url=external_url,
            created_at=datetime.utcnow(),
        )
        db_session.add(row)
        db_session.commit()
        db_session.refresh(row)
        return row

    return _make


@pytest.fixture
def make_request(db_session: Session):
    def _make(
        tenant_id: str,
        *,
        connector_id: str,
        connector_name: str,
        connector_type: str = "SIEM",
        status: ConnectorRequestStatus = ConnectorRequestStatus.PENDING,
        requested_by_user_id: str | None = None,
        decided_by_user_id: str | None = None,
        decision_note: str | None = None,
        request_comment: str | None = None,
        attachment_url: str | None = None,
        logo_url: str | None = None,
        guide_url: str | None = None,
        json_url: str | None = None,
        version_name: str | None = None,
        created_at: datetime | None = None,
        decided_at: datetime | None = None,
    ) -> ConnectorRequest:
        row = ConnectorRequest(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            connector_id=connector_id,
            connector_name=connector_name,
            connector_type=connector_type,
            status=status,
            requested_by_user_id=requested_by_user_id,
            decided_by_user_id=decided_by_user_id,
            decision_note=decision_note,
            request_comment=request_comment,
            attachment_url=attachment_url,
            logo_url=logo_url,
            guide_url=guide_url,
            json_url=json_url,
            version_name=version_name,
            created_at=created_at or datetime.utcnow(),
            decided_at=decided_at,
        )
        db_session.add(row)
        db_session.commit()
        db_session.refresh(row)
        return row

    return _make
