import json
from importlib import import_module

integration_router_module = import_module("modules.integration.router")
integration_router = integration_router_module.router


def test_public_prebuilt_count_returns_catalog_total(client_factory, make_catalog):
    client = client_factory(integration_router)
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    make_catalog(connector_id="crowdstrike", name="CrowdStrike", connector_type="EDR")

    response = client.get("/integration/public/prebuilt-count")

    assert response.status_code == 200
    assert response.json() == {"total_prebuilt_connectors": 2}


def test_get_connector_categories_groups_catalog_types(client_factory, make_catalog, make_user):
    user = make_user("viewer")
    client = client_factory(integration_router, current_user=user)
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    make_catalog(connector_id="azure-ad", name="Azure AD", connector_type="IAM")
    make_catalog(connector_id="crowdstrike", name="CrowdStrike", connector_type="EDR")

    response = client.get("/integration/connectors/categories")

    assert response.status_code == 200
    assert response.json() == [
        {
            "id": "1",
            "name": "EDR",
            "count": 1,
            "description": None,
            "created_at": None,
        },
        {
            "id": "2",
            "name": "IAM",
            "count": 2,
            "description": None,
            "created_at": None,
        },
    ]


def test_get_connector_usecases_returns_ingestion_and_action_lists(client_factory, make_catalog, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)
    make_catalog(
        connector_id="sentinelone",
        name="SentinelOne",
        connector_type="EDR",
        usecase="Ingestion: Pull alerts\nAction: Isolate host",
    )

    response = client.get("/integration/connectors/sentinelone/usecases")

    assert response.status_code == 200
    assert response.json() == {
        "connector_id": "sentinelone",
        "connector_name": "SentinelOne",
        "connector_type": "EDR",
        "ingestion": ["Pull alerts"],
        "action": ["Isolate host"],
    }


def test_get_connector_usecases_returns_404_for_missing_catalog_row(client_factory, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)

    response = client.get("/integration/connectors/missing/usecases")

    assert response.status_code == 404
    assert response.json()["detail"] == "Connector not found"


def test_is_remote_asset_url_helper():
    assert integration_router_module._is_remote_asset_url("https://example.com")
    assert integration_router_module._is_remote_asset_url("/integration/superadmin/catalog/assets/guide.md")
    assert not integration_router_module._is_remote_asset_url("data:text/plain,hello")
    assert not integration_router_module._is_remote_asset_url("")


def test_get_connector_guide_returns_dummy_markdown_when_no_custom_asset(client_factory, make_catalog, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")

    response = client.get("/integration/connectors/okta/guide")

    assert response.status_code == 200
    assert "Connector Integration Guide" in response.text
    assert response.headers["content-type"].startswith("text/markdown")


def test_get_connector_guide_returns_plain_text_for_custom_non_asset_url(client_factory, make_catalog, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)
    make_catalog(
        connector_id="okta",
        name="Okta",
        connector_type="IAM",
        guide_url="https://docs.example.com/okta-guide",
    )

    response = client.get("/integration/connectors/okta/guide")

    assert response.status_code == 200
    assert response.text == "https://docs.example.com/okta-guide"
    assert response.headers["content-type"].startswith("text/plain")


def test_get_connector_guide_returns_stored_markdown(client_factory, make_catalog, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)
    make_catalog(
        connector_id="okta",
        name="Okta",
        connector_type="IAM",
        guide_url="# Custom Guide\n\nHello from asset.",
    )

    response = client.get("/integration/connectors/okta/guide")

    assert response.status_code == 200
    assert response.text == "# Custom Guide\n\nHello from asset."


def test_get_connector_guide_returns_404_for_missing_catalog_row(client_factory, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)

    response = client.get("/integration/connectors/missing/guide")

    assert response.status_code == 404
    assert response.json()["detail"] == "Connector not found"


def test_get_connector_guide_returns_404_when_dummy_guide_is_missing(client_factory, make_catalog, make_user, monkeypatch, tmp_path):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    monkeypatch.setattr(integration_router_module, "get_dummy_guide_path", lambda: tmp_path / "missing-guide.md")

    response = client.get("/integration/connectors/okta/guide")

    assert response.status_code == 404
    assert response.json()["detail"] == "Guide not available"


def test_get_connector_json_returns_dummy_config_with_connector_name(client_factory, make_catalog, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")

    response = client.get("/integration/connectors/okta/json")

    assert response.status_code == 200
    assert response.json()["connector"]["name"] == "Okta"
    assert response.json()["connector"]["version"] == "v1.0.0"


def test_get_connector_json_returns_stored_json(client_factory, make_catalog, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)
    make_catalog(
        connector_id="okta",
        name="Okta",
        connector_type="IAM",
        json_url=json.dumps({"hello": "world"}),
    )

    response = client.get("/integration/connectors/okta/json")

    assert response.status_code == 200
    assert response.json() == {"hello": "world"}


def test_get_connector_json_returns_plain_text_for_remote_json_url(client_factory, make_catalog, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)
    remote_url = "https://docs.example.com/okta-config.json"
    make_catalog(
        connector_id="okta",
        name="Okta",
        connector_type="IAM",
        json_url=remote_url,
    )

    response = client.get("/integration/connectors/okta/json")

    assert response.status_code == 200
    assert response.text == remote_url
    assert response.headers["content-type"].startswith("application/json")


def test_get_connector_json_returns_plain_text_for_direct_non_json_value(client_factory, make_catalog, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)
    make_catalog(
        connector_id="okta",
        name="Okta",
        connector_type="IAM",
        json_url="not-json",
    )

    response = client.get("/integration/connectors/okta/json")

    assert response.status_code == 200
    assert response.text == "not-json"
    assert response.headers["content-type"].startswith("application/json")


def test_get_connector_json_returns_404_for_missing_catalog_row(client_factory, make_user):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)

    response = client.get("/integration/connectors/missing/json")

    assert response.status_code == 404
    assert response.json()["detail"] == "Connector not found"


def test_get_connector_json_returns_404_when_dummy_config_is_missing(client_factory, make_catalog, make_user, monkeypatch, tmp_path):
    user = make_user("member")
    client = client_factory(integration_router, current_user=user)
    make_catalog(connector_id="okta", name="Okta", connector_type="IAM")
    monkeypatch.setattr(integration_router_module, "get_dummy_config_path", lambda: tmp_path / "missing-config.json")

    response = client.get("/integration/connectors/okta/json")

    assert response.status_code == 404
    assert response.json()["detail"] == "JSON config not available"


def test_integration_health_returns_ok(client_factory):
    client = client_factory(integration_router)

    response = client.get("/integration/health")

    assert response.status_code == 200
    assert response.json() == {"ok": True, "module": "integration"}
