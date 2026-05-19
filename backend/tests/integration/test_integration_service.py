"""
Unit tests for the backend integration module service helpers.
"""

from datetime import datetime, timedelta
import uuid

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from sqlalchemy.orm import sessionmaker

from models import (
    Connector,
    ConnectorCatalog,
    ConnectorRequest,
    ConnectorRequestStatus,
    Membership,
    RoleEnum,
    Tenant,
    User,
)
from modules.integration.schemas import ConnectorRequestOut
from modules.integration.service import (
    ConnectorService,
    IntegrationService,
    decode_request_metadata,
    encode_request_metadata,
    get_dummy_config_path,
    get_dummy_guide_path,
    parse_usecases,
    request_to_out,
    require_tenant_access,
    require_tenant_admin,
    resolve_guide_url,
    resolve_json_url,
    status_for_connector,
)


@pytest.fixture
def db() -> Session:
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


def _create_tenant(db: Session, name: str = "Test Tenant") -> Tenant:
    tenant = Tenant(id=str(uuid.uuid4()), name=f"{name}-{uuid.uuid4().hex[:6]}")
    db.add(tenant)
    db.commit()
    db.refresh(tenant)
    return tenant


def _create_user(db: Session, email_prefix: str, *, superadmin: bool = False) -> User:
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


def _create_catalog(
    db: Session,
    *,
    connector_id: str = "sentinelone",
    name: str = "SentinelOne",
    connector_type: str = "SIEM",
    usecase: str | None = None,
) -> ConnectorCatalog:
    row = ConnectorCatalog(
        id=str(uuid.uuid4()),
        connector_id=connector_id,
        name=name,
        type=connector_type,
        usecase=usecase,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _create_connector(
    db: Session,
    tenant_id: str,
    *,
    name: str = "sentinelone",
    category: str = "SIEM",
    connector_type: str = "API",
    external_url: str = "https://example.com/connector",
) -> Connector:
    row = Connector(
        id=str(uuid.uuid4()),
        tenant_id=tenant_id,
        name=name,
        category=category,
        type=connector_type,
        logo_url="https://example.com/logo.png",
        external_url=external_url,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _create_request(
    db: Session,
    tenant_id: str,
    *,
    connector_id: str = "sentinelone",
    connector_name: str = "SentinelOne",
    connector_type: str = "SIEM",
    requested_by_user_id: str | None = None,
    status: ConnectorRequestStatus = ConnectorRequestStatus.PENDING,
    created_at: datetime | None = None,
    attachment_url: str | None = None,
    decision_note: str | None = None,
    decided_at: datetime | None = None,
) -> ConnectorRequest:
    row = ConnectorRequest(
        id=str(uuid.uuid4()),
        tenant_id=tenant_id,
        connector_id=connector_id,
        connector_name=connector_name,
        connector_type=connector_type,
        requested_by_user_id=requested_by_user_id,
        status=status,
        attachment_url=attachment_url,
        decision_note=decision_note,
        created_at=created_at or datetime.utcnow(),
        decided_at=decided_at,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


class TestTenantAccessHelpers:
    def test_require_tenant_access_returns_none_for_superadmin(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "superadmin", superadmin=True)

        membership = require_tenant_access(db, tenant.id, user)

        assert membership is None

    def test_require_tenant_access_returns_membership_for_tenant_member(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "member")
        membership = _create_membership(db, tenant.id, user.id, RoleEnum.USER)

        result = require_tenant_access(db, tenant.id, user)

        assert result.id == membership.id
        assert result.tenant_id == tenant.id
        assert result.user_id == user.id

    def test_require_tenant_access_raises_for_user_without_membership(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "outsider")

        with pytest.raises(HTTPException) as exc:
            require_tenant_access(db, tenant.id, user)

        assert exc.value.status_code == 403
        assert exc.value.detail == "Tenant access required"

    def test_require_tenant_admin_allows_admin_membership(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "admin")
        membership = _create_membership(db, tenant.id, user.id, RoleEnum.ADMIN)

        result = require_tenant_admin(db, tenant.id, user)

        assert result.id == membership.id

    def test_require_tenant_admin_rejects_non_admin_membership(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "member")
        _create_membership(db, tenant.id, user.id, RoleEnum.USER)

        with pytest.raises(HTTPException) as exc:
            require_tenant_admin(db, tenant.id, user)

        assert exc.value.status_code == 403
        assert exc.value.detail == "Admin access required"

    def test_require_tenant_admin_returns_none_for_superadmin(self, db: Session):
        tenant = _create_tenant(db)
        user = _create_user(db, "superadmin", superadmin=True)

        assert require_tenant_admin(db, tenant.id, user) is None


class TestUsecaseAndMetadataHelpers:
    def test_parse_usecases_returns_empty_lists_for_blank_input(self):
        ingestion, action = parse_usecases(None)

        assert ingestion == []
        assert action == []

    def test_parse_usecases_separates_ingestion_and_action_lines(self):
        ingestion, action = parse_usecases(
            """
            Ingestion: Pull alerts

            Action: Disable account
            ingestion: Stream logs
            """
        )

        assert ingestion == ["Pull alerts", "Stream logs"]
        assert action == ["Disable account"]

    def test_parse_usecases_falls_back_to_ingestion_list_for_plain_text(self):
        ingestion, action = parse_usecases("Alert sync, Device isolation, Ticket creation, Case enrichment")

        assert ingestion == [
            "Alert sync",
            "Device isolation",
            "Ticket creation",
            "Case enrichment",
        ]
        assert action == []

    def test_decode_request_metadata_returns_empty_dict_for_invalid_json(self, db: Session):
        tenant = _create_tenant(db)
        row = _create_request(db, tenant.id, attachment_url="not-json")

        assert decode_request_metadata(row) == {}

    def test_decode_request_metadata_returns_empty_dict_for_non_object_json(self, db: Session):
        tenant = _create_tenant(db)
        row = _create_request(db, tenant.id, attachment_url='["not", "an", "object"]')

        assert decode_request_metadata(row) == {}

    def test_encode_and_decode_request_metadata_round_trip(self, db: Session):
        tenant = _create_tenant(db)
        row = _create_request(db, tenant.id)
        payload = {
            "selected_ingestion": ["Pull alerts"],
            "selected_action": ["Block IP"],
            "needs_guidance": True,
        }

        encode_request_metadata(row, payload)

        assert decode_request_metadata(row) == payload

    def test_parse_usecases_falls_back_to_original_text_when_split_parts_are_empty(self):
        ingestion, action = parse_usecases(",")

        assert ingestion == [","]
        assert action == []


class TestRequestMappingAndStatusHelpers:
    def test_request_to_out_applies_defaults_and_requester_details(self, db: Session):
        tenant = _create_tenant(db)
        requester = _create_user(db, "requester")
        row = _create_request(
            db,
            tenant.id,
            requested_by_user_id=requester.id,
            decision_note="Pending review",
        )
        encode_request_metadata(
            row,
            {
                "selected_ingestion": ["Alerts"],
                "selected_action": ["Contain host"],
                "custom_ingestion_text": "Custom alerts",
                "custom_action_text": "Quarantine device",
                "needs_guidance": True,
                "internal_notes": ["Needs vendor validation"],
            },
        )

        result = request_to_out(row, db)

        assert isinstance(result, ConnectorRequestOut)
        assert result.logo_url == "https://via.placeholder.com/28"
        assert result.guide_url == "Guide"
        assert result.json_url == "JSON"
        assert result.version_name == "v1.0.0"
        assert result.requested_by_email == requester.email
        assert result.requested_by_name == requester.full_name
        assert result.selected_ingestion == ["Alerts"]
        assert result.selected_action == ["Contain host"]
        assert result.custom_ingestion_text == "Custom alerts"
        assert result.custom_action_text == "Quarantine device"
        assert result.needs_guidance is True
        assert result.internal_notes == ["Needs vendor validation"]
        assert result.status == ConnectorRequestStatus.PENDING.value

    def test_request_to_out_marks_pending_request_with_question_as_clarification_required(self, db: Session):
        tenant = _create_tenant(db)
        row = _create_request(db, tenant.id, status=ConnectorRequestStatus.PENDING)
        encode_request_metadata(row, {"clarification_question": "Which alerts should be ingested?"})

        result = request_to_out(row, db)

        assert result.status == "CLARIFICATION_REQUIRED"
        assert result.clarification_question == "Which alerts should be ingested?"

    def test_status_for_connector_returns_deployed_when_no_request_exists(self):
        assert status_for_connector("sentinelone", []) == "DEPLOYED"

    def test_status_for_connector_prefers_latest_explicit_deployment_metadata(self, db: Session):
        tenant = _create_tenant(db)
        older = _create_request(
            db,
            tenant.id,
            connector_id="SentinelOne",
            status=ConnectorRequestStatus.GRANTED,
            created_at=datetime.utcnow() - timedelta(days=1),
        )
        newer = _create_request(
            db,
            tenant.id,
            connector_id=" sentinelone ",
            status=ConnectorRequestStatus.GRANTED,
            created_at=datetime.utcnow(),
        )
        encode_request_metadata(older, {"deployment_status": "DEPLOYED"})
        encode_request_metadata(newer, {"deployment_status": "IN_PROGRESS"})

        result = status_for_connector("SENTINELONE", [older, newer])

        assert result == "IN_PROGRESS"

    def test_status_for_connector_treats_granted_without_deployment_metadata_as_in_progress(self, db: Session):
        tenant = _create_tenant(db)
        row = _create_request(
            db,
            tenant.id,
            status=ConnectorRequestStatus.GRANTED,
        )

        assert status_for_connector("sentinelone", [row]) == "IN_PROGRESS"

    def test_status_for_connector_returns_deployed_for_non_granted_request_without_metadata(self, db: Session):
        tenant = _create_tenant(db)
        row = _create_request(
            db,
            tenant.id,
            status=ConnectorRequestStatus.PENDING,
        )

        assert status_for_connector("sentinelone", [row]) == "DEPLOYED"


class TestPathAndUrlHelpers:
    def test_dummy_asset_paths_point_to_existing_files(self):
        assert get_dummy_guide_path().exists()
        assert get_dummy_config_path().exists()

    def test_resolve_guide_url_returns_stored_path_or_generated_fallback(self):
        assert resolve_guide_url("/custom/guide.md", "sentinelone") == "/custom/guide.md"
        assert resolve_guide_url("https://docs.example.com/guide", "sentinelone") == "https://docs.example.com/guide"
        assert resolve_guide_url("guide.md", "sentinelone") == "/integration/connectors/sentinelone/guide"
        assert resolve_guide_url(None, "sentinelone") == "/integration/connectors/sentinelone/guide"

    def test_resolve_json_url_returns_stored_path_or_generated_fallback(self):
        assert resolve_json_url("/custom/config.json", "sentinelone") == "/custom/config.json"
        assert resolve_json_url("https://docs.example.com/config.json", "sentinelone") == "https://docs.example.com/config.json"
        assert resolve_json_url("config.json", "sentinelone") == "/integration/connectors/sentinelone/json"
        assert resolve_json_url(None, "sentinelone") == "/integration/connectors/sentinelone/json"


class TestConnectorService:
    def test_integration_service_is_backwards_compatible_alias(self, db: Session):
        service = IntegrationService(db)

        assert isinstance(service, ConnectorService)
        assert service.db == db

    def test_get_available_connectors_returns_catalog_rows(self, db: Session):
        _create_catalog(db, connector_id="okta", name="Okta", connector_type="IAM", usecase="Ingestion: Pull users")
        service = ConnectorService(db)

        result = service.get_available_connectors()

        assert len(result) == 1
        assert result[0]["connector_id"] == "okta"
        assert result[0]["name"] == "Okta"
        assert result[0]["type"] == "IAM"

    def test_get_tenant_connectors_filters_by_tenant(self, db: Session):
        tenant = _create_tenant(db, "Primary")
        other_tenant = _create_tenant(db, "Secondary")
        _create_connector(db, tenant.id, name="okta")
        _create_connector(db, other_tenant.id, name="crowdstrike")
        service = ConnectorService(db)

        result = service.get_tenant_connectors(tenant.id)

        assert [row["name"] for row in result] == ["okta"]

    def test_test_connector_connection_returns_success_for_existing_connector(self, db: Session):
        tenant = _create_tenant(db)
        connector = _create_connector(db, tenant.id, name="okta")
        service = ConnectorService(db)

        result = service.test_connector_connection(tenant.id, connector.name)

        assert result["ok"] is True
        assert result["connector_id"] == "okta"
        assert result["test_result"] == "success"

    def test_test_connector_connection_returns_not_found_for_missing_connector(self, db: Session):
        tenant = _create_tenant(db)
        service = ConnectorService(db)

        result = service.test_connector_connection(tenant.id, "missing")

        assert result == {"ok": False, "error": "Connector not found"}

    def test_get_connector_health_status_returns_healthy_for_existing_connector(self, db: Session):
        tenant = _create_tenant(db)
        connector = _create_connector(db, tenant.id, name="okta")
        service = ConnectorService(db)

        result = service.get_connector_health_status(tenant.id, connector.name)

        assert result["status"] == "healthy"
        assert result["response_time_ms"] == 120
        assert result["uptime_percentage"] == 99.9

    def test_get_connector_health_status_returns_not_found_for_missing_connector(self, db: Session):
        tenant = _create_tenant(db)
        service = ConnectorService(db)

        result = service.get_connector_health_status(tenant.id, "missing")

        assert result == {"status": "not_found", "message": "Connector not found"}
