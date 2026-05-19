import io
import json

import modules.integration.router_superadmin as integration_superadmin_router_module
from models import Connector, ConnectorCatalog, ConnectorRequestStatus


ROUTE_PREFIX = "/integration/superadmin"


def test_get_catalog_returns_resolved_urls(client_factory, make_user, make_catalog):
    superadmin = make_user("superadmin", superadmin=True)
    make_catalog(
        connector_id="okta",
        name="Okta",
        connector_type="IAM",
        guide_url="guide.md",
        json_url="config.json",
    )
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.get("/integration/superadmin/catalog")

    assert response.status_code == 200
    assert response.json()[0]["guide_url"] == "/integration/connectors/okta/guide"
    assert response.json()[0]["json_url"] == "/integration/connectors/okta/json"


def test_create_and_get_catalog_entry(client_factory, make_user, db_session):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    create_response = client.post(
        "/integration/superadmin/catalog",
        json={
            "connector_id": "okta",
            "name": "Okta",
            "type": "IAM",
            "usecase": "Ingestion: Users",
        },
    )
    get_response = client.get("/integration/superadmin/catalog/okta")

    assert create_response.status_code == 201
    assert get_response.status_code == 200
    assert get_response.json()["connector_id"] == "okta"
    assert db_session.query(ConnectorCatalog).filter(ConnectorCatalog.connector_id == "okta").count() == 1


def test_get_catalog_entry_returns_404_for_missing_row(client_factory, make_user):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.get("/integration/superadmin/catalog/missing")

    assert response.status_code == 404
    assert response.json()["detail"] == "Connector not found"


def test_create_catalog_entry_rejects_duplicate_connector_id(client_factory, make_user, make_catalog):
    superadmin = make_user("superadmin", superadmin=True)
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.post(
        "/integration/superadmin/catalog",
        json={"connector_id": "okta", "name": "Duplicate Okta", "type": "IAM"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Connector ID already exists"


def test_update_catalog_entry_propagates_fields_to_requests_and_connectors(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_catalog,
    make_connector,
    make_request,
):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    connector = make_connector(tenant.id, name="okta", category="Legacy", update_available=False)
    request = make_request(tenant.id, connector_id="okta", connector_name="Okta", connector_type="Legacy")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.put(
        "/integration/superadmin/catalog/okta",
        json={
            "name": "Okta Updated",
            "type": "IAM",
            "usecase": "Ingestion: Alerts",
            "logo_url": "https://example.com/new-logo.png",
            "guide_url": "/integration/superadmin/catalog/assets/guide-okta.md",
            "json_url": "/integration/superadmin/catalog/assets/json-okta.json",
            "version_name": "v2.1.0",
        },
    )

    assert response.status_code == 200
    db_session.refresh(connector)
    db_session.refresh(request)
    assert request.connector_type == "IAM"
    assert request.logo_url == "https://example.com/new-logo.png"
    assert request.version_name == "v2.1.0"
    assert connector.update_available is True
    assert response.json()["usecase"] == "Ingestion: Alerts"


def test_update_catalog_entry_returns_404_for_missing_row(client_factory, make_user):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.put("/integration/superadmin/catalog/missing", json={"usecase": "Ingestion: Alerts"})

    assert response.status_code == 404
    assert response.json()["detail"] == "Connector not found"


def test_patch_catalog_entry_updates_single_field(client_factory, make_user, make_catalog):
    superadmin = make_user("superadmin", superadmin=True)
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.patch("/integration/superadmin/catalog/okta", json={"type": "SSO"})

    assert response.status_code == 200
    assert response.json()["type"] == "SSO"


def test_delete_catalog_entry_removes_row(client_factory, make_user, make_catalog):
    superadmin = make_user("superadmin", superadmin=True)
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.delete("/integration/superadmin/catalog/okta")

    assert response.status_code == 200
    assert response.json()["message"] == "Connector 'Okta' deleted successfully"


def test_delete_catalog_entry_returns_404_for_missing_row(client_factory, make_user):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.delete("/integration/superadmin/catalog/missing")

    assert response.status_code == 404
    assert response.json()["detail"] == "Connector not found"


def test_upload_catalog_asset_returns_inline_value(client_factory, make_user):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    upload_response = client.post(
        "/integration/superadmin/catalog/assets?kind=guide",
        files={"asset": ("guide.md", io.BytesIO(b"# Guide\n"), "text/markdown")},
    )

    assert upload_response.status_code == 200
    assert upload_response.json()["url"] == "# Guide\n"


def test_upload_catalog_asset_rejects_invalid_kind_and_extensions(client_factory, make_user):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    bad_kind = client.post(
        "/integration/superadmin/catalog/assets?kind=bad",
        files={"asset": ("file.txt", io.BytesIO(b"x"), "text/plain")},
    )
    bad_logo = client.post(
        "/integration/superadmin/catalog/assets?kind=logo",
        files={"asset": ("logo.txt", io.BytesIO(b"x"), "text/plain")},
    )
    bad_guide = client.post(
        "/integration/superadmin/catalog/assets?kind=guide",
        files={"asset": ("guide.pdf", io.BytesIO(b"x"), "application/pdf")},
    )
    bad_json = client.post(
        "/integration/superadmin/catalog/assets?kind=json",
        files={"asset": ("config.txt", io.BytesIO(b"x"), "text/plain")},
    )

    assert bad_kind.status_code == 400
    assert bad_kind.json()["detail"] == "kind must be one of: logo, guide, json"
    assert bad_logo.status_code == 400
    assert bad_logo.json()["detail"] == "logo must be png/jpg/jpeg/gif/webp/svg"
    assert bad_guide.status_code == 400
    assert bad_guide.json()["detail"] == "guide must be .md or .txt"
    assert bad_json.status_code == 400
    assert bad_json.json()["detail"] == "json must be .json"


def test_get_catalog_asset_supports_logo_and_json_and_missing_default_branch(
    client_factory, make_user
):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    logo_response = client.get("/integration/superadmin/catalog/assets/logo-okta.png")
    json_response = client.get("/integration/superadmin/catalog/assets/json-okta.json")
    missing_response = client.get("/integration/superadmin/catalog/assets/other.bin")

    assert logo_response.status_code == 404
    assert logo_response.json()["detail"] == "Asset not found"
    assert json_response.status_code == 404
    assert json_response.json()["detail"] == "Asset not found"
    assert missing_response.status_code == 404
    assert missing_response.json()["detail"] == "Asset not found"


def test_import_catalog_excel_uses_sync_function(client_factory, make_user, monkeypatch):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )
    monkeypatch.setattr(
        integration_superadmin_router_module,
        "sync_connector_catalog",
        lambda workbook_path: {"created": 3, "updated": 1, "errors": []},
    )

    response = client.post(
        "/integration/superadmin/catalog/import-excel",
        files={"workbook": ("catalog.xlsx", io.BytesIO(b"fake"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )

    assert response.status_code == 200
    assert response.json() == {"created": 3, "updated": 1, "errors": []}


def test_import_catalog_excel_rejects_invalid_extension_and_handles_sync_failure(client_factory, make_user, monkeypatch):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )
    bad_ext = client.post(
        "/integration/superadmin/catalog/import-excel",
        files={"workbook": ("catalog.csv", io.BytesIO(b"fake"), "text/csv")},
    )
    monkeypatch.setattr(
        integration_superadmin_router_module,
        "sync_connector_catalog",
        lambda workbook_path: (_ for _ in ()).throw(RuntimeError("boom")),
    )
    failed = client.post(
        "/integration/superadmin/catalog/import-excel",
        files={"workbook": ("catalog.xlsx", io.BytesIO(b"fake"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )

    assert bad_ext.status_code == 400
    assert bad_ext.json()["detail"] == "Upload a valid Excel file (.xlsx/.xlsm/.xltx/.xltm)"
    assert failed.status_code == 500
    assert "Failed to import Excel: boom" in failed.json()["detail"]


def test_list_superadmin_requests_filters_clarification_required(
    client_factory,
    make_tenant,
    make_user,
    make_request,
):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    make_request(
        tenant.id,
        connector_id="okta",
        connector_name="Okta",
        status=ConnectorRequestStatus.PENDING,
        attachment_url=json.dumps({"clarification_question": "Which tenant?"}),
    )
    make_request(
        tenant.id,
        connector_id="wiz",
        connector_name="Wiz",
        status=ConnectorRequestStatus.PENDING,
    )
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.get(f"/integration/superadmin/requests?tenant_id={tenant.id}&status=CLARIFICATION_REQUIRED")

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["connector_id"] == "okta"
    assert response.json()[0]["status"] == "CLARIFICATION_REQUIRED"


def test_list_superadmin_requests_filters_by_granted_status(
    client_factory,
    make_tenant,
    make_user,
    make_request,
):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    make_request(tenant.id, connector_id="okta", connector_name="Okta", status=ConnectorRequestStatus.GRANTED)
    make_request(tenant.id, connector_id="wiz", connector_name="Wiz", status=ConnectorRequestStatus.PENDING)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.get("/integration/superadmin/requests?status=GRANTED")

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["connector_id"] == "okta"


def test_decide_request_approve_creates_connector_and_internal_note(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_request,
):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    request = make_request(
        tenant.id,
        connector_id="okta",
        connector_name="Okta",
        connector_type="IAM",
        status=ConnectorRequestStatus.PENDING,
    )
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.patch(
        f"/integration/superadmin/requests/{request.id}",
        json={"action": "approve", "reason": "Looks good", "internal_note": "Provisioning started"},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "GRANTED"
    db_session.refresh(request)
    metadata = json.loads(request.attachment_url)
    assert metadata["deployment_status"] == "IN_PROGRESS"
    assert "Provisioning started" in metadata["internal_notes"][0]
    created_connector = db_session.query(Connector).filter(Connector.tenant_id == tenant.id, Connector.name == "okta").first()
    assert created_connector is not None


def test_decide_request_returns_404_for_missing_request(client_factory, make_user):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.patch("/integration/superadmin/requests/missing", json={"action": "approve"})

    assert response.status_code == 404
    assert response.json()["detail"] == "Request not found"


def test_decide_request_decline_and_unsupported_action_paths(
    client_factory,
    make_tenant,
    make_user,
    make_request,
):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    decline_request = make_request(tenant.id, connector_id="okta", connector_name="Okta")
    invalid_request = make_request(tenant.id, connector_id="wiz", connector_name="Wiz")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    declined = client.patch(
        f"/integration/superadmin/requests/{decline_request.id}",
        json={"action": "decline"},
    )
    invalid = client.patch(
        f"/integration/superadmin/requests/{invalid_request.id}",
        json={"action": "ship-it"},
    )

    assert declined.status_code == 200
    assert declined.json()["status"] == "DECLINED"
    assert declined.json()["decision_note"] == "Declined"
    assert invalid.status_code == 400
    assert invalid.json()["detail"] == "Unsupported action"


def test_decide_request_clarify_requires_question_and_sets_status(
    client_factory,
    make_tenant,
    make_user,
    make_request,
):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    request = make_request(tenant.id, connector_id="okta", connector_name="Okta")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    bad_response = client.patch(
        f"/integration/superadmin/requests/{request.id}",
        json={"action": "clarify"},
    )
    ok_response = client.patch(
        f"/integration/superadmin/requests/{request.id}",
        json={"action": "clarify", "question": "Which ingest scope do you need?"},
    )

    assert bad_response.status_code == 400
    assert bad_response.json()["detail"] == "Clarification question required"
    assert ok_response.status_code == 200
    assert ok_response.json()["status"] == "CLARIFICATION_REQUIRED"
    assert ok_response.json()["clarification_question"] == "Which ingest scope do you need?"


def test_add_superadmin_note_appends_internal_note(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_request,
):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    request = make_request(tenant.id, connector_id="okta", connector_name="Okta")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.post(
        f"/integration/superadmin/requests/{request.id}/notes",
        json={"note": "Waiting on vendor approval"},
    )

    assert response.status_code == 200
    db_session.refresh(request)
    assert "Waiting on vendor approval" in json.loads(request.attachment_url)["internal_notes"][0]


def test_add_superadmin_note_validates_note_and_missing_request(client_factory, make_user):
    superadmin = make_user("superadmin", superadmin=True)
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    empty_response = client.post("/integration/superadmin/requests/missing/notes", json={"note": ""})
    missing_response = client.post("/integration/superadmin/requests/missing/notes", json={"note": "hello"})

    assert empty_response.status_code == 400
    assert empty_response.json()["detail"] == "note is required"
    assert missing_response.status_code == 404
    assert missing_response.json()["detail"] == "Request not found"


def test_approve_with_assets_allows_no_files(client_factory, make_tenant, make_user, make_request):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    request = make_request(tenant.id, connector_id="okta", connector_name="Okta")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.post(f"/integration/superadmin/requests/{request.id}/approve-with-assets")

    assert response.status_code == 200
    assert response.json()["status"] == "GRANTED"


def test_approve_with_assets_accepts_single_file(client_factory, make_tenant, make_user, make_request):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    request = make_request(tenant.id, connector_id="okta", connector_name="Okta")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    response = client.post(
        f"/integration/superadmin/requests/{request.id}/approve-with-assets",
        files={"guide_file": ("guide.md", io.BytesIO(b"# Guide\n"), "text/markdown")},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "GRANTED"


def test_update_tenant_connector_assets_upserts_and_is_visible_in_get(
    client_factory,
    make_tenant,
    make_connector,
    make_user,
):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    connector = make_connector(tenant.id, name="okta", category="IAM")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    patch_response = client.patch(
        f"/integration/superadmin/tenants/{tenant.id}/connectors/{connector.id}/assets",
        files={
            "guide_file": ("guide.md", io.BytesIO(b"# Guide\n"), "text/markdown"),
            "json_file": ("config.json", io.BytesIO(b"{\"ok\": true}"), "application/json"),
        },
    )
    get_response = client.get(
        f"/integration/superadmin/tenants/{tenant.id}/connectors/{connector.id}/assets"
    )
    get_by_name_response = client.get(
        f"/integration/superadmin/tenants/{tenant.id}/connectors/{connector.name}/assets"
    )

    assert patch_response.status_code == 200
    assert patch_response.json()["ok"] is True
    assert get_response.status_code == 200
    assert get_response.json()["guide"] is not None
    assert get_response.json()["json"] is not None
    assert get_by_name_response.status_code == 200
    assert get_by_name_response.json()["guide"] is not None


def test_update_request_assets_stores_by_connector_id(
    client_factory,
    make_tenant,
    make_user,
    make_request,
):
    superadmin = make_user("superadmin", superadmin=True)
    tenant = make_tenant()
    request = make_request(tenant.id, connector_id="okta", connector_name="Okta")
    client = client_factory(
        integration_superadmin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_superadmin=superadmin,
    )

    patch_response = client.patch(
        f"/integration/superadmin/requests/{request.id}/update-assets",
        files={"guide_file": ("guide.md", io.BytesIO(b"# Guide\n"), "text/markdown")},
    )
    get_response = client.get(
        f"/integration/superadmin/tenants/{tenant.id}/connectors/okta/assets"
    )

    assert patch_response.status_code == 200
    assert patch_response.json()["id"] == request.id
    assert get_response.status_code == 200
    assert get_response.json()["guide"] is not None
