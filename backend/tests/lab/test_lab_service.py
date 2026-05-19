"""
Unit tests for the lab module service layer.
"""

import uuid

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from models import (
    Membership,
    RoleEnum,
    Tenant,
    User,
    Notification,
)
from models.sandbox import Sandbox, SandboxCredentialLink, SandboxAuditLog
from models.system import System
from modules.lab.service import SandboxService, SystemService, CredentialLinkService


# ─────────────────────────────────────────
# DATABASE FIXTURE
# ─────────────────────────────────────────

@pytest.fixture
def db() -> Session:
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


# ─────────────────────────────────────────
# HELPER FUNCTIONS
# ─────────────────────────────────────────

def _create_tenant(db: Session, name: str = "Test Tenant") -> Tenant:
    tenant = Tenant(id=str(uuid.uuid4()), name=f"{name}-{uuid.uuid4().hex[:6]}")
    db.add(tenant)
    db.commit()
    db.refresh(tenant)
    return tenant


def _create_user(db: Session, email_prefix: str = "user", *, superadmin: bool = False) -> User:
    user = User(
        id=str(uuid.uuid4()),
        email=f"{email_prefix}-{uuid.uuid4().hex[:6]}@example.com",
        password_hash="hashed-password",
        full_name=f"{email_prefix.title()} User",
        superadmin=superadmin,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _create_membership(db: Session, tenant_id: str, user_id: str, role: RoleEnum | str) -> Membership:
    membership = Membership(
        id=str(uuid.uuid4()),
        tenant_id=tenant_id,
        user_id=user_id,
        role=role,
    )
    db.add(membership)
    db.commit()
    db.refresh(membership)
    return membership


def _create_system(
    db: Session,
    *,
    name: str = "TestSystem",
    category: str = "SIEM",
    tenant_id: str | None = None,
    logo_url: str | None = "https://example.com/logo.png",
    api_link: str | None = "https://api.example.com",
    url_endpoints: str | None = None,
    supports_virtual: bool = True,
    supports_live: bool = True,
    is_active: bool = True,
) -> System:
    system = System(
        id=str(uuid.uuid4()),
        tenant_id=tenant_id,
        name=name,
        category=category,
        logo_url=logo_url,
        api_link=api_link,
        url_endpoints=url_endpoints,
        supports_virtual=supports_virtual,
        supports_live=supports_live,
        is_active=is_active,
    )
    db.add(system)
    db.commit()
    db.refresh(system)
    return system


def _create_sandbox(
    db: Session,
    tenant_id: str,
    requested_by: str,
    *,
    system_name: str = "TestSystem",
    sandbox_type: str = "virtual",
    status: str = "requested",
    connector_type: str | None = "SIEM",
    description: str | None = "Test sandbox",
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
    )
    db.add(sandbox)
    db.commit()
    db.refresh(sandbox)
    return sandbox


# ─────────────────────────────────────────
# SANDBOX SERVICE TESTS
# ─────────────────────────────────────────

class TestSandboxServiceStatusNormalization:
    """Tests for status normalization/denormalization."""

    def test_normalize_status_returns_none_for_none(self):
        assert SandboxService._normalize_status(None) is None

    def test_normalize_status_maps_pending_to_syncing(self):
        assert SandboxService._normalize_status("pending") == "syncing"

    def test_normalize_status_maps_active_to_running(self):
        assert SandboxService._normalize_status("active") == "running"

    def test_normalize_status_returns_unchanged_for_unknown(self):
        assert SandboxService._normalize_status("terminated") == "terminated"
        assert SandboxService._normalize_status("requested") == "requested"

    def test_denormalize_status_returns_none_for_none(self):
        assert SandboxService._denormalize_status(None) is None

    def test_denormalize_status_maps_pending_to_syncing(self):
        assert SandboxService._denormalize_status("pending") == "syncing"

    def test_denormalize_status_maps_active_to_running(self):
        assert SandboxService._denormalize_status("active") == "running"


class TestSandboxServiceCreateSandbox:
    """Tests for sandbox creation."""

    def test_create_virtual_sandbox_requires_connector_type(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "admin")
        _create_membership(db, tenant.id, user.id, RoleEnum.ADMIN)

        class MockPayload:
            sandbox_type = "virtual"
            system_name = "TestSystem"
            connector_type = None  # Missing required field
            description = "Test"
            selected_endpoints = None
            custom_data_volume = None
            priority = "high"
            due_date = None
            number_of_pages = None
            data_volume = None
            environment_type = None

        with pytest.raises(HTTPException) as exc:
            SandboxService.create_sandbox(db, MockPayload(), tenant.id, user.id)

        assert exc.value.status_code == 400
        assert exc.value.detail["error"] == "CONNECTOR_TYPE_REQUIRED"

    def test_create_sandbox_requires_tenant_id(self, db: Session):
        user = _create_user(db, "user")

        class MockPayload:
            sandbox_type = "virtual"
            system_name = "TestSystem"
            connector_type = "SIEM"
            description = "Test"
            selected_endpoints = None
            custom_data_volume = None
            priority = "high"
            due_date = None
            number_of_pages = None
            data_volume = None
            environment_type = None

        with pytest.raises(HTTPException) as exc:
            SandboxService.create_sandbox(db, MockPayload(), None, user.id)

        assert exc.value.status_code == 400
        assert exc.value.detail["error"] == "TENANT_REQUIRED"

    def test_create_virtual_sandbox_success(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "admin")
        _create_membership(db, tenant.id, user.id, RoleEnum.ADMIN)

        class MockPayload:
            sandbox_type = "virtual"
            system_name = "TestSystem"
            connector_type = "SIEM"
            description = "Test virtual sandbox"
            selected_endpoints = ["endpoint1", "endpoint2"]
            custom_data_volume = 100
            priority = "high"
            due_date = "2026-12-31"
            number_of_pages = 10
            data_volume = "medium"
            environment_type = None

        sandbox = SandboxService.create_sandbox(db, MockPayload(), tenant.id, user.id)

        assert sandbox.id is not None
        assert sandbox.tenant_id == tenant.id
        assert sandbox.system_name == "TestSystem"
        assert sandbox.sandbox_type == "virtual"
        assert sandbox.connector_type == "SIEM"
        assert sandbox.requested_by == user.id

    def test_create_live_sandbox_success(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "admin")
        _create_membership(db, tenant.id, user.id, RoleEnum.ADMIN)

        class MockPayload:
            sandbox_type = "live"
            system_name = "LiveSystem"
            connector_type = None
            description = "Test live sandbox"
            selected_endpoints = None
            custom_data_volume = None
            priority = "medium"
            due_date = None
            number_of_pages = None
            data_volume = None
            environment_type = "production"

        sandbox = SandboxService.create_sandbox(db, MockPayload(), tenant.id, user.id)

        assert sandbox.id is not None
        assert sandbox.sandbox_type == "live"
        assert sandbox.system_name == "LiveSystem"

    def test_create_sandbox_invalid_type_raises_error(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "admin")

        class MockPayload:
            sandbox_type = "invalid"
            system_name = "TestSystem"
            connector_type = "SIEM"
            description = "Test"
            selected_endpoints = None
            custom_data_volume = None
            priority = "high"
            due_date = None
            number_of_pages = None
            data_volume = None
            environment_type = None

        with pytest.raises(HTTPException) as exc:
            SandboxService.create_sandbox(db, MockPayload(), tenant.id, user.id)

        assert exc.value.status_code == 400
        assert exc.value.detail["error"] == "INVALID_SANDBOX_TYPE"


class TestSandboxServiceGetSandboxes:
    """Tests for getting sandboxes."""

    def test_get_sandboxes_returns_empty_list_when_none_exist(self, db: Session):
        tenant = _create_tenant(db)

        result = SandboxService.get_sandboxes(db, tenant.id)

        assert result["data"] == []
        assert result["total"] == 0

    def test_get_sandboxes_filters_by_tenant(self, db: Session):
        tenant1 = _create_tenant(db, "Tenant1")
        tenant2 = _create_tenant(db, "Tenant2")
        user1 = _create_user(db, "user1")
        user2 = _create_user(db, "user2")

        _create_sandbox(db, tenant1.id, user1.id, system_name="System1")
        _create_sandbox(db, tenant2.id, user2.id, system_name="System2")

        result = SandboxService.get_sandboxes(db, tenant1.id)

        assert result["total"] == 1
        assert result["data"][0].system_name == "System1"

    def test_get_sandboxes_filters_by_status(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "user")

        _create_sandbox(db, tenant.id, user.id, status="requested")
        _create_sandbox(db, tenant.id, user.id, status="running")
        _create_sandbox(db, tenant.id, user.id, status="terminated")

        result = SandboxService.get_sandboxes(db, tenant.id, status="running")

        assert result["total"] == 1
        assert result["data"][0].status == "running"

    def test_get_sandboxes_filters_by_sandbox_type(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "user")

        _create_sandbox(db, tenant.id, user.id, sandbox_type="virtual")
        _create_sandbox(db, tenant.id, user.id, sandbox_type="live")

        result = SandboxService.get_sandboxes(db, tenant.id, sandbox_type="virtual")

        assert result["total"] == 1
        assert result["data"][0].sandbox_type == "virtual"

    def test_get_sandboxes_pagination(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "user")

        for i in range(15):
            _create_sandbox(db, tenant.id, user.id, system_name=f"System{i}")

        result = SandboxService.get_sandboxes(db, tenant.id, page=1, limit=5)

        assert result["total"] == 15
        assert len(result["data"]) == 5
        assert result["page"] == 1
        assert result["limit"] == 5
        assert result["total_pages"] == 3

    def test_get_sandboxes_enriches_with_system_data(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "user")
        system = _create_system(
            db,
            name="EnrichedSystem",
            logo_url="https://example.com/logo.png",
            api_link="https://api.example.com",
            url_endpoints='[{"name": "endpoint1"}]',
        )
        _create_sandbox(db, tenant.id, user.id, system_name="EnrichedSystem")

        result = SandboxService.get_sandboxes(db, tenant.id)

        assert result["total"] == 1
        sandbox = result["data"][0]
        assert sandbox.logo_url == "https://example.com/logo.png"
        assert sandbox.api_link == "https://api.example.com"
        assert sandbox.url_endpoints == '[{"name": "endpoint1"}]'


class TestSandboxServiceGetSandboxById:
    """Tests for getting a single sandbox."""

    def test_get_sandbox_by_id_returns_sandbox(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "user")
        sandbox = _create_sandbox(db, tenant.id, user.id)

        result = SandboxService.get_sandbox_by_id(db, sandbox.id, tenant.id)

        assert result.id == sandbox.id

    def test_get_sandbox_by_id_raises_for_wrong_tenant(self, db: Session):
        tenant1 = _create_tenant(db, "Tenant1")
        tenant2 = _create_tenant(db, "Tenant2")
        user = _create_user(db, "user")
        sandbox = _create_sandbox(db, tenant1.id, user.id)

        with pytest.raises(HTTPException) as exc:
            SandboxService.get_sandbox_by_id(db, sandbox.id, tenant2.id)

        assert exc.value.status_code == 404
        assert exc.value.detail["error"] == "SANDBOX_NOT_FOUND"

    def test_get_sandbox_by_id_raises_for_nonexistent(self, db: Session):
        tenant = _create_tenant(db)

        with pytest.raises(HTTPException) as exc:
            SandboxService.get_sandbox_by_id(db, str(uuid.uuid4()), tenant.id)

        assert exc.value.status_code == 404


class TestSandboxServiceRequestTermination:
    """Tests for sandbox termination requests."""

    def test_request_termination_sets_pending_status(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "user")
        sandbox = _create_sandbox(db, tenant.id, user.id, status="running")

        result = SandboxService.request_termination(db, sandbox.id, tenant.id, user.id)

        assert result.status == "pending_termination"

    def test_request_termination_creates_audit_log(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "user")
        sandbox = _create_sandbox(db, tenant.id, user.id, status="running")

        SandboxService.request_termination(db, sandbox.id, tenant.id, user.id)

        logs = db.query(SandboxAuditLog).filter(
            SandboxAuditLog.sandbox_id == sandbox.id
        ).all()
        assert len(logs) == 1
        assert logs[0].action == "termination_requested"


# ─────────────────────────────────────────
# SYSTEM SERVICE TESTS
# ─────────────────────────────────────────

class TestSystemServiceGetSystems:
    """Tests for getting systems."""

    def test_get_systems_returns_active_systems(self, db: Session):
        _create_system(db, name="ActiveSystem", is_active=True)
        _create_system(db, name="InactiveSystem", is_active=False)

        result = SystemService.get_systems(db)

        assert result["total"] == 1
        assert result["data"][0]["name"] == "ActiveSystem"

    def test_get_systems_filters_by_category(self, db: Session):
        _create_system(db, name="SIEMSystem", category="SIEM")
        _create_system(db, name="SOARSystem", category="SOAR")

        result = SystemService.get_systems(db, category="SIEM")

        assert result["total"] == 1
        assert result["data"][0]["category"] == "SIEM"

    def test_get_systems_filters_by_name(self, db: Session):
        _create_system(db, name="Splunk")
        _create_system(db, name="Sentinel")
        _create_system(db, name="CrowdStrike")

        result = SystemService.get_systems(db, name="Spl")

        assert result["total"] == 1
        assert "Splunk" in result["data"][0]["name"]

    def test_get_systems_pagination(self, db: Session):
        for i in range(25):
            _create_system(db, name=f"System{i}")

        result = SystemService.get_systems(db, page=2, limit=10)

        assert result["total"] == 25
        assert len(result["data"]) == 10
        assert result["page"] == 2
        assert result["total_pages"] == 3


class TestSystemServiceCreateSystem:
    """Tests for creating systems."""

    def test_create_system_success(self, db: Session):
        tenant = _create_tenant(db)

        class MockPayload:
            tenant_id = tenant.id
            name = "NewSystem"
            category = "SIEM"
            logo_url = "https://example.com/logo.png"
            description = "A new system"
            supports_virtual = True
            supports_live = True

        system = SystemService.create_system(db, MockPayload())

        assert system["id"] is not None
        assert system["name"] == "NewSystem"
        assert system["category"] == "SIEM"
        assert "logo_url" in system


class TestSystemServiceUpdateSystem:
    """Tests for updating systems."""

    def test_update_system_success(self, db: Session):
        from pydantic import BaseModel
        from typing import Optional

        class UpdatePayload(BaseModel):
            name: Optional[str] = None
            category: Optional[str] = None
            logo_url: Optional[str] = None
            description: Optional[str] = None
            supports_virtual: Optional[bool] = None
            supports_live: Optional[bool] = None

        system = _create_system(db, name="OldName", category="SIEM")

        payload = UpdatePayload(name="NewName", category="SOAR")
        result = SystemService.update_system(db, system.id, payload)

        assert result["name"] == "NewName"
        assert result["category"] == "SOAR"

    def test_update_system_raises_for_nonexistent(self, db: Session):
        from pydantic import BaseModel
        from typing import Optional

        class UpdatePayload(BaseModel):
            name: Optional[str] = None
            category: Optional[str] = None
            logo_url: Optional[str] = None
            description: Optional[str] = None
            supports_virtual: Optional[bool] = None
            supports_live: Optional[bool] = None

        payload = UpdatePayload(name="NewName")

        with pytest.raises(HTTPException) as exc:
            SystemService.update_system(db, str(uuid.uuid4()), payload)

        assert exc.value.status_code == 404


class TestSystemServiceDeleteSystem:
    """Tests for deleting systems."""

    def test_delete_system_removes_system(self, db: Session):
        system = _create_system(db, name="ToDelete")
        system_id = system.id

        SystemService.delete_system(db, system_id)

        # Verify hard delete - system should be gone
        deleted = db.query(System).filter(System.id == system_id).first()
        assert deleted is None

    def test_delete_system_raises_for_nonexistent(self, db: Session):
        with pytest.raises(HTTPException) as exc:
            SystemService.delete_system(db, str(uuid.uuid4()))

        assert exc.value.status_code == 404


# ─────────────────────────────────────────
# CREDENTIAL LINK SERVICE TESTS
# ─────────────────────────────────────────

class TestCredentialLinkService:
    """Tests for credential link service."""

    def test_generate_link_creates_link(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "user")
        sandbox = _create_sandbox(db, tenant.id, user.id)

        link = CredentialLinkService.generate_link(db, sandbox, user.id)
        db.commit()

        assert link.id is not None
        assert link.sandbox_id == sandbox.id
        assert link.token is not None
        assert link.is_revoked is False

    def test_generate_link_revokes_old_links(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "user")
        sandbox = _create_sandbox(db, tenant.id, user.id)

        # Create first link
        link1 = CredentialLinkService.generate_link(db, sandbox, user.id)
        db.commit()
        link1_id = link1.id

        # Create second link - should revoke first
        link2 = CredentialLinkService.generate_link(db, sandbox, user.id)
        db.commit()

        # Check first link is revoked
        old_link = db.query(SandboxCredentialLink).filter(
            SandboxCredentialLink.id == link1_id
        ).first()
        assert old_link.is_revoked is True
        assert link2.is_revoked is False

    def test_get_credentials_by_token_raises_for_invalid(self, db: Session):
        with pytest.raises(HTTPException) as exc:
            CredentialLinkService.get_credentials_by_token(db, "invalid-token")

        assert exc.value.status_code == 404

    def test_revoke_all_links(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "user")
        sandbox = _create_sandbox(db, tenant.id, user.id)
        link = CredentialLinkService.generate_link(db, sandbox, user.id)
        db.commit()

        CredentialLinkService.revoke_all_links(db, sandbox.id)
        db.commit()

        updated = db.query(SandboxCredentialLink).filter(
            SandboxCredentialLink.id == link.id
        ).first()
        assert updated.is_revoked is True
