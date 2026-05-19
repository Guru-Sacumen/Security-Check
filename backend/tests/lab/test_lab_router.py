"""
Unit tests for the lab module router endpoints.
"""

import sys
import uuid
from unittest.mock import patch, patch as _patch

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
from modules.lab.router import router as lab_router

# modules/lab/__init__.py re-exports `router`, so `modules.lab.router` resolves
# to the APIRouter object rather than the submodule. Grab the real module here.
_lab_router_mod = sys.modules["modules.lab.router"]


# ─────────────────────────────────────────
# DATABASE FIXTURE
# ─────────────────────────────────────────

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


# ─────────────────────────────────────────
# HELPER FUNCTIONS
# ─────────────────────────────────────────

def _create_tenant(db: Session, name: str = "Test Tenant") -> Tenant:
    tenant = Tenant(id=str(uuid.uuid4()), name=f"{name}-{uuid.uuid4().hex[:6]}")
    db.add(tenant)
    db.commit()
    db.refresh(tenant)
    return tenant


def _create_user(
    db: Session,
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
    db.add(user)
    db.commit()
    db.refresh(user)
    # Attach tenant_id as attribute for convenience
    user.tenant_id = tenant_id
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


def _make_client(
    db_session: Session,
    *,
    current_user: User | None = None,
    current_admin: User | None = None,
    current_superadmin: User | None = None,
) -> TestClient:
    """Create a test client with dependency overrides."""
    app = FastAPI()
    app.include_router(lab_router)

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


# ─────────────────────────────────────────
# SYSTEM ENDPOINTS TESTS
# ─────────────────────────────────────────

class TestListSystemCategories:
    """Tests for GET /lab/systems/categories endpoint."""

    def test_list_categories_returns_unique_categories(self, db_session: Session):
        _create_system(db_session, name="System1", category="SIEM")
        _create_system(db_session, name="System2", category="SOAR")
        _create_system(db_session, name="System3", category="SIEM")  # Duplicate

        user = _create_user(db_session, "user")
        client = _make_client(db_session, current_user=user)

        response = client.get("/lab/systems/categories")

        assert response.status_code == 200
        data = response.json()
        assert "categories" in data
        assert sorted(data["categories"]) == ["SIEM", "SOAR"]

    def test_list_categories_excludes_inactive_systems(self, db_session: Session):
        _create_system(db_session, name="Active", category="SIEM", is_active=True)
        _create_system(db_session, name="Inactive", category="EDR", is_active=False)

        user = _create_user(db_session, "user")
        client = _make_client(db_session, current_user=user)

        response = client.get("/lab/systems/categories")

        assert response.status_code == 200
        data = response.json()
        assert data["categories"] == ["SIEM"]


class TestListSystems:
    """Tests for GET /lab/systems endpoint."""

    def test_list_systems_returns_paginated_results(self, db_session: Session):
        for i in range(15):
            _create_system(db_session, name=f"System{i}", category="SIEM")

        tenant = _create_tenant(db_session)
        user = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)
        client = _make_client(db_session, current_user=user)

        response = client.get("/lab/systems?page=1&limit=10")

        assert response.status_code == 200
        data = response.json()
        assert len(data["data"]) == 10
        assert data["total"] == 15
        assert data["page"] == 1
        assert data["total_pages"] == 2

    def test_list_systems_filters_by_category(self, db_session: Session):
        _create_system(db_session, name="SIEMSystem", category="SIEM")
        _create_system(db_session, name="SOARSystem", category="SOAR")

        tenant = _create_tenant(db_session)
        user = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)
        client = _make_client(db_session, current_user=user)

        response = client.get("/lab/systems?category=SIEM")

        assert response.status_code == 200
        data = response.json()
        assert data["total"] == 1
        assert data["data"][0]["category"] == "SIEM"

    def test_list_systems_filters_by_name(self, db_session: Session):
        _create_system(db_session, name="Splunk")
        _create_system(db_session, name="Sentinel")

        tenant = _create_tenant(db_session)
        user = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)
        client = _make_client(db_session, current_user=user)

        response = client.get("/lab/systems?name=Spl")

        assert response.status_code == 200
        data = response.json()
        assert data["total"] == 1
        assert "Splunk" in data["data"][0]["name"]

    def test_list_systems_includes_all_fields(self, db_session: Session):
        _create_system(
            db_session,
            name="FullSystem",
            category="SIEM",
            logo_url="https://example.com/logo.png",
            api_link="https://api.example.com",
            url_endpoints='[{"name": "endpoint1"}]',
            supports_virtual=True,
            supports_live=False,
        )

        tenant = _create_tenant(db_session)
        user = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)
        client = _make_client(db_session, current_user=user)

        response = client.get("/lab/systems")

        assert response.status_code == 200
        data = response.json()
        system = data["data"][0]
        assert "id" in system
        assert "name" in system
        assert "category" in system
        assert "logo_url" in system
        assert "api_link" in system
        assert "url_endpoints" in system
        assert "supports_virtual" in system
        assert "supports_live" in system


# ─────────────────────────────────────────
# SANDBOX ENDPOINTS TESTS
# ─────────────────────────────────────────

class TestListSandboxes:
    """Tests for GET /lab/sandbox endpoint."""

    def test_list_sandboxes_returns_tenant_sandboxes(self, db_session: Session):
        tenant = _create_tenant(db_session)
        user = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)
        _create_sandbox(db_session, tenant.id, user.id, system_name="System1")
        _create_sandbox(db_session, tenant.id, user.id, system_name="System2")

        client = _make_client(db_session, current_user=user)

        response = client.get("/lab/sandbox")

        assert response.status_code == 200
        data = response.json()
        assert data["total"] == 2

    def test_list_sandboxes_filters_by_status(self, db_session: Session):
        tenant = _create_tenant(db_session)
        user = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)
        _create_sandbox(db_session, tenant.id, user.id, status="requested")
        _create_sandbox(db_session, tenant.id, user.id, status="running")

        client = _make_client(db_session, current_user=user)

        response = client.get("/lab/sandbox?status=running")

        assert response.status_code == 200
        data = response.json()
        assert data["total"] == 1

    def test_list_sandboxes_filters_by_type(self, db_session: Session):
        tenant = _create_tenant(db_session)
        user = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)
        _create_sandbox(db_session, tenant.id, user.id, sandbox_type="virtual")
        _create_sandbox(db_session, tenant.id, user.id, sandbox_type="live")

        client = _make_client(db_session, current_user=user)

        response = client.get("/lab/sandbox?sandbox_type=virtual")

        assert response.status_code == 200
        data = response.json()
        assert data["total"] == 1


class TestCreateSandbox:
    """Tests for POST /lab/sandbox endpoint."""

    def test_create_sandbox_requires_authentication(self, db_session: Session):
        """Test that sandbox creation requires authentication."""
        # Create client without user override - should fail
        app = FastAPI()
        app.include_router(lab_router)

        def override_get_db():
            yield db_session

        app.dependency_overrides[get_db] = override_get_db
        client = TestClient(app)

        payload = {
            "sandbox_type": "virtual",
            "system_name": "TestSystem",
            "connector_type": "SIEM",
            "description": "Test virtual sandbox",
        }

        # Without auth, should get 401 or similar
        response = client.post("/lab/sandbox", json=payload)
        # Endpoint requires authentication
        assert response.status_code in [401, 403, 422]


class TestGetSandboxById:
    """Tests for GET /lab/sandbox/{sandbox_id} endpoint."""

    def test_get_sandbox_by_id_returns_sandbox(self, db_session: Session):
        tenant = _create_tenant(db_session)
        user = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)
        sandbox = _create_sandbox(db_session, tenant.id, user.id)

        client = _make_client(db_session, current_user=user)

        response = client.get(f"/lab/sandbox/{sandbox.id}")

        assert response.status_code == 200
        data = response.json()
        assert data["id"] == sandbox.id

    def test_get_sandbox_by_id_returns_404_for_wrong_tenant(self, db_session: Session):
        tenant1 = _create_tenant(db_session, "Tenant1")
        tenant2 = _create_tenant(db_session, "Tenant2")
        user1 = _create_user(db_session, "user1", tenant_id=tenant1.id)
        user2 = _create_user(db_session, "user2", tenant_id=tenant2.id)
        _create_membership(db_session, tenant1.id, user1.id, RoleEnum.USER)
        _create_membership(db_session, tenant2.id, user2.id, RoleEnum.USER)
        sandbox = _create_sandbox(db_session, tenant1.id, user1.id)

        client = _make_client(db_session, current_user=user2)

        response = client.get(f"/lab/sandbox/{sandbox.id}")

        assert response.status_code == 404


class TestRequestTermination:
    """Tests for POST /lab/sandbox/{sandbox_id}/terminate endpoint."""

    def test_request_termination_returns_404_for_nonexistent(self, db_session: Session):
        tenant = _create_tenant(db_session)
        user = _create_user(db_session, "admin", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.ADMIN)

        client = _make_client(db_session, current_user=user)

        response = client.post(f"/lab/sandbox/{uuid.uuid4()}/terminate")

        assert response.status_code == 404

    def test_request_termination_rejects_already_terminated(self, db_session: Session):
        tenant = _create_tenant(db_session)
        user = _create_user(db_session, "admin", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.ADMIN)
        sandbox = _create_sandbox(db_session, tenant.id, user.id, status="terminated")

        client = _make_client(db_session, current_user=user)

        response = client.post(f"/lab/sandbox/{sandbox.id}/terminate")

        assert response.status_code == 400


# ─────────────────────────────────────────
# DATA GENERATION & ENDPOINTS TESTS
# ─────────────────────────────────────────
# Note: These endpoints require additional tables (ticket_sequences)
# that are not included in the test database setup.
# Full integration tests would need to include those tables.


# ─────────────────────────────────────────
# REQUEST CREDENTIALS TESTS
# ─────────────────────────────────────────

class TestRequestCredentials:
    """Tests for POST /lab/sandbox/{sandbox_id}/request-credentials."""

    ENCRYPTED_CREDS = "encrypted-blob"
    DECRYPTED_JSON  = '{"password": "secret123"}'

    def _sandbox_with_creds(self, db: Session, tenant_id: str, user_id: str) -> Sandbox:
        sandbox = _create_sandbox(db, tenant_id, user_id, status="running")
        sandbox.credentials_enc = self.ENCRYPTED_CREDS
        sandbox.access_username = "labuser"
        sandbox.access_url = "https://lab.example.com"
        db.commit()
        db.refresh(sandbox)
        return sandbox

    def test_returns_200_and_queues_email(self, db_session: Session):
        """Happy path: credentials decrypted and email dispatched via background task."""
        tenant = _create_tenant(db_session)
        user   = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)
        sandbox = self._sandbox_with_creds(db_session, tenant.id, user.id)

        client = _make_client(db_session, current_user=user)

        with (
            patch.object(_lab_router_mod, "decrypt_credentials", return_value=self.DECRYPTED_JSON),
            patch.object(_lab_router_mod.EmailService, "send_credentials_email", return_value=True) as mock_send,
        ):
            response = client.post(f"/lab/sandbox/{sandbox.id}/request-credentials")

        assert response.status_code == 200
        data = response.json()
        assert data["sent_to"] == user.email
        assert data["sandbox_id"] == sandbox.id
        assert "sent_from" not in data
        mock_send.assert_called_once()
        call_kwargs = mock_send.call_args.kwargs
        assert call_kwargs["to_email"] == user.email
        assert call_kwargs["password"] == "secret123"

    def test_blocks_user_with_no_membership(self, db_session: Session):
        """IDOR fix: user without a Membership row must get 403, not access other tenants."""
        tenant  = _create_tenant(db_session)
        owner   = _create_user(db_session, "owner", tenant_id=tenant.id)
        sandbox = self._sandbox_with_creds(db_session, tenant.id, owner.id)

        attacker = _create_user(db_session, "attacker")

        client = _make_client(db_session, current_user=attacker)

        response = client.post(f"/lab/sandbox/{sandbox.id}/request-credentials")

        assert response.status_code == 403
        assert response.json()["detail"]["error"] == "NO_MEMBERSHIP"

    def test_blocks_cross_tenant_access(self, db_session: Session):
        """IDOR fix: user with membership in tenant-B cannot get credentials for tenant-A sandbox."""
        tenant_a = _create_tenant(db_session, "TenantA")
        tenant_b = _create_tenant(db_session, "TenantB")
        owner    = _create_user(db_session, "owner", tenant_id=tenant_a.id)
        _create_membership(db_session, tenant_a.id, owner.id, RoleEnum.USER)
        sandbox  = self._sandbox_with_creds(db_session, tenant_a.id, owner.id)

        other_user = _create_user(db_session, "other", tenant_id=tenant_b.id)
        _create_membership(db_session, tenant_b.id, other_user.id, RoleEnum.USER)

        client = _make_client(db_session, current_user=other_user)

        response = client.post(f"/lab/sandbox/{sandbox.id}/request-credentials")

        assert response.status_code == 404

    def test_returns_409_when_no_credentials_stored(self, db_session: Session):
        """Sandbox exists but has no credentials_enc yet."""
        tenant  = _create_tenant(db_session)
        user    = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)
        sandbox = _create_sandbox(db_session, tenant.id, user.id, status="running")

        client = _make_client(db_session, current_user=user)

        response = client.post(f"/lab/sandbox/{sandbox.id}/request-credentials")

        assert response.status_code == 409
        assert response.json()["detail"]["error"] == "CREDENTIALS_NOT_READY"

    def test_returns_404_for_nonexistent_sandbox(self, db_session: Session):
        tenant = _create_tenant(db_session)
        user   = _create_user(db_session, "user", tenant_id=tenant.id)
        _create_membership(db_session, tenant.id, user.id, RoleEnum.USER)

        client = _make_client(db_session, current_user=user)

        response = client.post(f"/lab/sandbox/{uuid.uuid4()}/request-credentials")

        assert response.status_code == 404

    def test_superadmin_can_request_without_membership(self, db_session: Session):
        """Superadmin has no tenant membership but must not be blocked by the membership guard."""
        tenant  = _create_tenant(db_session)
        owner   = _create_user(db_session, "owner", tenant_id=tenant.id)
        sandbox = self._sandbox_with_creds(db_session, tenant.id, owner.id)

        superadmin = _create_user(db_session, "superadmin", superadmin=True)

        client = _make_client(db_session, current_user=superadmin)

        with (
            patch.object(_lab_router_mod, "decrypt_credentials", return_value=self.DECRYPTED_JSON),
            patch.object(_lab_router_mod.EmailService, "send_credentials_email", return_value=True),
        ):
            response = client.post(f"/lab/sandbox/{sandbox.id}/request-credentials")

        assert response.status_code == 200
