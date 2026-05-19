import json
from datetime import datetime, timedelta

import modules.integration.router_user as integration_user_router_module
from models import ConnectorRequest, ConnectorRequestStatus


ROUTE_PREFIX = "/integration/tenant/{tenant_id}"


def test_get_purchased_connectors_returns_status_and_defaults(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_membership,
    make_connector,
    make_request,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    make_connector(tenant.id, name="okta", category="IAM", logo_url=None, guide_url=None, json_url=None, version_name=None)
    request = make_request(
        tenant.id,
        connector_id="okta",
        connector_name="Okta",
        connector_type="IAM",
        status=ConnectorRequestStatus.GRANTED,
    )
    request.attachment_url = json.dumps({"deployment_status": "IN_PROGRESS"})
    db_session.commit()

    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )
    response = client.get(f"/integration/tenant/{tenant.id}/purchased")

    assert response.status_code == 200
    assert response.json() == [
        {
            "connector_id": "okta",
            "name": "okta",
            "type": "IAM",
            "status": "IN_PROGRESS",
            "logo_url": "https://via.placeholder.com/28",
            "guide_url": "Guide",
            "json_url": "JSON",
            "version_name": "v1.0.0",
            "update_available": False,
            "external_url": "https://example.com/connector",
            "created_at": response.json()[0]["created_at"],
        }
    ]


def test_get_marketplace_connectors_excludes_purchased_and_pending_requests(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
    make_catalog,
    make_connector,
    make_request,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    make_catalog(connector_id="crowdstrike", name="CrowdStrike", connector_type="EDR")
    make_catalog(connector_id="wiz", name="Wiz", connector_type="CSPM")
    make_connector(tenant.id, name="okta", category="IAM")
    make_request(
        tenant.id,
        connector_id="crowdstrike",
        connector_name="CrowdStrike",
        connector_type="EDR",
        status=ConnectorRequestStatus.PENDING,
    )
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.get(f"/integration/tenant/{tenant.id}/marketplace")

    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert [item["connector_id"] for item in response.json()["items"]] == ["wiz"]


def test_get_marketplace_connectors_applies_search_and_category_filters(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
    make_catalog,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM", usecase="Ingestion: Users")
    make_catalog(connector_id="crowdstrike", name="CrowdStrike", connector_type="EDR", usecase="Ingestion: Alerts")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.get(f"/integration/tenant/{tenant.id}/marketplace?search=crowd&category=EDR")

    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["connector_id"] == "crowdstrike"


def test_get_tenant_stats_counts_deployed_and_in_progress(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_membership,
    make_catalog,
    make_connector,
    make_request,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    make_catalog(connector_id="crowdstrike", name="CrowdStrike", connector_type="EDR")
    make_connector(tenant.id, name="okta", category="IAM")
    make_connector(tenant.id, name="crowdstrike", category="EDR")
    request = make_request(
        tenant.id,
        connector_id="okta",
        connector_name="Okta",
        connector_type="IAM",
        status=ConnectorRequestStatus.GRANTED,
    )
    request.attachment_url = json.dumps({"deployment_status": "IN_PROGRESS"})
    db_session.commit()
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.get(f"/integration/tenant/{tenant.id}/stats")

    assert response.status_code == 200
    assert response.json() == {
        "total_purchased": 2,
        "deployed": 1,
        "in_progress": 1,
        "marketplace_total": 2,
    }


def test_submit_connector_request_creates_pending_request_with_metadata(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_membership,
    make_catalog,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.post(
        f"/integration/tenant/{tenant.id}/requests",
        json={
            "connector_id": "okta",
            "selected_ingestion": ["Users"],
            "selected_action": ["Disable account"],
            "custom_ingestion_text": "Audit logs",
            "custom_action_text": "Suspend account",
            "needs_guidance": True,
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["connector_id"] == "okta"
    assert body["status"] == "PENDING"
    assert body["selected_ingestion"] == ["Users"]
    assert body["selected_action"] == ["Disable account"]
    stored = db_session.query(ConnectorRequest).filter(ConnectorRequest.id == body["id"]).first()
    assert json.loads(stored.attachment_url)["needs_guidance"] is True
    assert stored.request_comment == "Ingestion: Audit logs; Action: Suspend account; Needs guidance"


def test_submit_connector_request_rejects_already_purchased_connector(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
    make_catalog,
    make_connector,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    make_connector(tenant.id, name="okta", category="IAM")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.post(f"/integration/tenant/{tenant.id}/requests", json={"connector_id": "okta"})

    assert response.status_code == 400
    assert response.json()["detail"] == "Connector already purchased"


def test_submit_connector_request_returns_404_when_catalog_entry_missing(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.post(f"/integration/tenant/{tenant.id}/requests", json={"connector_id": "missing"})

    assert response.status_code == 404
    assert response.json()["detail"] == "Connector not found in catalog"


def test_list_tenant_requests_returns_descending_created_order(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
    make_request,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    older = make_request(
        tenant.id,
        connector_id="old",
        connector_name="Old",
        created_at=datetime.utcnow() - timedelta(days=1),
        requested_by_user_id=user.id,
    )
    newer = make_request(
        tenant.id,
        connector_id="new",
        connector_name="New",
        created_at=datetime.utcnow(),
        requested_by_user_id=user.id,
    )
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.get(f"/integration/tenant/{tenant.id}/requests")

    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [newer.id, older.id]


def test_respond_to_clarification_updates_metadata_and_decision_note(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_membership,
    make_request,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    request = make_request(
        tenant.id,
        connector_id="okta",
        connector_name="Okta",
        attachment_url=json.dumps({"clarification_question": "Which data set?"}),
    )
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.post(
        f"/integration/tenant/{tenant.id}/requests/{request.id}/respond",
        json={"clarification_response": "Only audit logs"},
    )

    assert response.status_code == 200
    assert response.json()["clarification_response"] == "Only audit logs"
    db_session.refresh(request)
    assert json.loads(request.attachment_url)["clarification_response"] == "Only audit logs"
    assert "Clarification response: Only audit logs" in request.decision_note


def test_respond_to_clarification_returns_404_for_unknown_request(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.post(
        f"/integration/tenant/{tenant.id}/requests/missing/respond",
        json={"clarification_response": "Only audit logs"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Request not found"


def test_update_deployment_status_backfills_request_when_missing_granted_row(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_membership,
    make_catalog,
    make_connector,
):
    tenant = make_tenant()
    admin = make_user("admin")
    make_membership(tenant.id, admin.id, "admin")
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    make_connector(tenant.id, name="okta", category="IAM")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=admin,
    )

    response = client.patch(
        f"/integration/tenant/{tenant.id}/connectors/okta/deployment-status",
        json={"status": "DEPLOYED"},
    )

    assert response.status_code == 200
    assert response.json() == {"ok": True, "connector_id": "okta", "status": "DEPLOYED"}
    stored = db_session.query(ConnectorRequest).filter(ConnectorRequest.tenant_id == tenant.id).one()
    assert stored.status == ConnectorRequestStatus.GRANTED
    assert json.loads(stored.attachment_url)["deployment_status"] == "DEPLOYED"


def test_update_deployment_status_rejects_invalid_status(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
):
    tenant = make_tenant()
    admin = make_user("admin")
    make_membership(tenant.id, admin.id, "admin")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=admin,
    )

    response = client.patch(
        f"/integration/tenant/{tenant.id}/connectors/okta/deployment-status",
        json={"status": "BROKEN"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "status must be IN_PROGRESS or DEPLOYED"


def test_update_deployment_status_returns_404_when_connector_missing(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
):
    tenant = make_tenant()
    admin = make_user("admin")
    make_membership(tenant.id, admin.id, "admin")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=admin,
    )

    response = client.patch(
        f"/integration/tenant/{tenant.id}/connectors/okta/deployment-status",
        json={"status": "DEPLOYED"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Connector not found"


def test_update_deployment_status_supports_connector_name_with_spaces(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_membership,
    make_catalog,
    make_connector,
):
    tenant = make_tenant()
    admin = make_user("admin")
    make_membership(tenant.id, admin.id, "admin")

    make_catalog(connector_id="ably-realtime", name="Ably Realtime", connector_type="Messaging")
    make_connector(tenant.id, name="ably-realtime", category="Messaging")

    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=admin,
    )

    response = client.patch(
        f"/integration/tenant/{tenant.id}/connectors/Ably%20Realtime/deployment-status",
        json={"status": "DEPLOYED"},
    )

    assert response.status_code == 200
    assert response.json()["ok"] is True

    # Backfilled request row should exist and carry deployment_status.
    rows = (
        db_session.query(ConnectorRequest)
        .filter(ConnectorRequest.tenant_id == tenant.id, ConnectorRequest.connector_id == "ably-realtime")
        .all()
    )
    assert rows
    latest = max(rows, key=lambda r: r.created_at)
    assert latest.status == ConnectorRequestStatus.GRANTED
    assert json.loads(latest.attachment_url)["deployment_status"] == "DEPLOYED"


def test_update_deployment_status_accepts_connector_uuid(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_membership,
    make_catalog,
    make_connector,
):
    tenant = make_tenant()
    admin = make_user("admin")
    make_membership(tenant.id, admin.id, "admin")
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    connector = make_connector(tenant.id, name="okta", category="IAM")

    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=admin,
    )

    response = client.patch(
        f"/integration/tenant/{tenant.id}/connectors/{connector.id}/deployment-status",
        json={"status": "IN_PROGRESS"},
    )

    assert response.status_code == 200
    assert response.json() == {"ok": True, "connector_id": connector.id, "status": "IN_PROGRESS"}
    stored = db_session.query(ConnectorRequest).filter(ConnectorRequest.tenant_id == tenant.id).one()
    metadata = json.loads(stored.attachment_url)
    assert metadata["deployment_status"] == "IN_PROGRESS"


def test_refresh_connector_from_catalog_updates_connector_and_related_requests(
    client_factory,
    db_session,
    make_tenant,
    make_user,
    make_membership,
    make_catalog,
    make_connector,
    make_request,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    make_catalog(
        connector_id="okta",
        name="Okta",
        connector_type="IAM",
        logo_url="https://example.com/new-logo.png",
        guide_url="/integration/superadmin/catalog/assets/guide-okta.md",
        json_url="/integration/superadmin/catalog/assets/json-okta.json",
        version_name="v2.0.0",
    )
    connector = make_connector(
        tenant.id,
        name="okta",
        category="Legacy",
        logo_url="https://example.com/old-logo.png",
        update_available=True,
    )
    request = make_request(
        tenant.id,
        connector_id="okta",
        connector_name="Legacy Okta",
        connector_type="Legacy",
    )
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.post(f"/integration/tenant/{tenant.id}/connectors/okta/refresh")

    assert response.status_code == 200
    db_session.refresh(connector)
    db_session.refresh(request)
    assert connector.category == "IAM"
    assert connector.logo_url == "https://example.com/new-logo.png"
    assert connector.version_name == "v2.0.0"
    assert connector.update_available is False
    assert request.connector_name == "Okta"
    assert request.connector_type == "IAM"


def test_refresh_connector_from_catalog_returns_404_when_connector_missing(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
    make_catalog,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.post(f"/integration/tenant/{tenant.id}/connectors/okta/refresh")

    assert response.status_code == 404
    assert response.json()["detail"] == "Connector not found"


def test_refresh_connector_from_catalog_returns_404_when_catalog_missing(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
    make_connector,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    make_connector(tenant.id, name="okta", category="IAM")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    response = client.post(f"/integration/tenant/{tenant.id}/connectors/okta/refresh")

    assert response.status_code == 404
    assert response.json()["detail"] == "Catalog connector not found"


def test_submit_dummy_request_validates_required_product_name(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
):
    tenant = make_tenant()
    user = make_user("member")
    make_membership(tenant.id, user.id, "user")
    client = client_factory(
        integration_user_router_module.router,
        prefix=ROUTE_PREFIX,
        current_user=user,
    )

    bad_response = client.post(f"/integration/tenant/{tenant.id}/dummy-request", json={"description": "Help"})
    ok_response = client.post(
        f"/integration/tenant/{tenant.id}/dummy-request",
        json={"product_name": "Acme Defender", "description": "Need access"},
    )

    assert bad_response.status_code == 400
    assert bad_response.json()["detail"] == "product_name is required"
    assert ok_response.status_code == 201
    assert ok_response.json()["status"] == "RECEIVED"
    assert ok_response.json()["product_name"] == "Acme Defender"
