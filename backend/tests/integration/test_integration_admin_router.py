import modules.integration.router_admin as integration_admin_router_module
from models import ConnectorRequestStatus


ROUTE_PREFIX = "/integration/admin/{tenant_id}"


def test_get_admin_connectors_returns_tenant_connectors(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
    make_connector,
):
    tenant = make_tenant()
    admin = make_user("admin")
    make_membership(tenant.id, admin.id, "admin")
    make_connector(tenant.id, name="okta", category="IAM")
    client = client_factory(
        integration_admin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_admin=admin,
    )

    response = client.get(f"/integration/admin/{tenant.id}/connectors")

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["name"] == "okta"


def test_get_admin_connector_requests_returns_request_summaries(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
    make_request,
):
    tenant = make_tenant()
    admin = make_user("admin")
    requester = make_user("requester")
    make_membership(tenant.id, admin.id, "admin")
    request = make_request(
        tenant.id,
        connector_id="okta",
        connector_name="Okta",
        connector_type="IAM",
        requested_by_user_id=requester.id,
        status=ConnectorRequestStatus.PENDING,
        request_comment="Need Okta connector",
    )
    client = client_factory(
        integration_admin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_admin=admin,
    )

    response = client.get(f"/integration/admin/{tenant.id}/connector-requests")

    assert response.status_code == 200
    assert response.json() == [
        {
            "id": request.id,
            "connector_id": "okta",
            "connector_name": "Okta",
            "connector_type": "IAM",
            "status": "PENDING",
            "requested_by_user_id": requester.id,
            "request_comment": "Need Okta connector",
            "created_at": response.json()[0]["created_at"],
        }
    ]


def test_add_tenant_connector_creates_connector_record(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
):
    tenant = make_tenant()
    admin = make_user("admin")
    make_membership(tenant.id, admin.id, "admin")
    client = client_factory(
        integration_admin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_admin=admin,
    )

    response = client.post(
        f"/integration/admin/{tenant.id}/connectors",
        json={
            "connector_id": "okta",
            "name": "okta",
            "category": "IAM",
            "type": "prebuilt",
            "logo_url": "https://example.com/logo.png",
            "external_url": "https://example.com/okta",
        },
    )

    assert response.status_code == 201
    assert response.json()["tenant_id"] == tenant.id
    assert response.json()["name"] == "okta"
    assert response.json()["category"] == "IAM"


def test_add_tenant_connector_rejects_duplicate_name(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
    make_connector,
):
    tenant = make_tenant()
    admin = make_user("admin")
    make_membership(tenant.id, admin.id, "admin")
    make_connector(tenant.id, name="okta", category="IAM")
    client = client_factory(
        integration_admin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_admin=admin,
    )

    response = client.post(f"/integration/admin/{tenant.id}/connectors", json={"connector_id": "okta", "name": "okta"})

    assert response.status_code == 400
    assert response.json()["detail"] == "Connector already exists for this tenant"


def test_add_tenant_connector_returns_404_when_tenant_missing(
    client_factory,
    make_user,
):
    admin = make_user("admin")
    client = client_factory(
        integration_admin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_admin=admin,
    )

    response = client.post("/integration/admin/missing-tenant/connectors", json={"connector_id": "okta"})

    assert response.status_code == 404
    assert response.json()["detail"] == "Tenant not found"


def test_delete_tenant_connector_removes_existing_connector(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
    make_connector,
):
    tenant = make_tenant()
    admin = make_user("admin")
    make_membership(tenant.id, admin.id, "admin")
    make_connector(tenant.id, name="okta", category="IAM")
    client = client_factory(
        integration_admin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_admin=admin,
    )

    response = client.delete(f"/integration/admin/{tenant.id}/connectors/okta")

    assert response.status_code == 200
    assert response.json() == {"ok": True, "message": "Connector deleted"}


def test_delete_tenant_connector_returns_404_when_missing(
    client_factory,
    make_tenant,
    make_user,
    make_membership,
):
    tenant = make_tenant()
    admin = make_user("admin")
    make_membership(tenant.id, admin.id, "admin")
    client = client_factory(
        integration_admin_router_module.router,
        prefix=ROUTE_PREFIX,
        current_admin=admin,
    )

    response = client.delete(f"/integration/admin/{tenant.id}/connectors/missing")

    assert response.status_code == 404
    assert response.json()["detail"] == "Connector not found"
