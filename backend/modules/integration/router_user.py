import uuid
from datetime import datetime
import base64
import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form
from sqlalchemy.orm import Session, defer
from logo_cache import get_cached_logo, set_cached_logo

from auth import get_current_user, get_db
from models import Connector, ConnectorCatalog, ConnectorRequest, ConnectorRequestStatus, User
from favorite_connectors import get_connector_priority

from .schemas import (
    ConnectorRequestCreate,
    ConnectorRequestOut,
    ConnectorRequestRespond,
    ConnectorStatsOut,
)
from .service import (
    DEFAULT_GUIDE,
    DEFAULT_JSON,
    DEFAULT_LOGO,
    DEFAULT_VERSION,
    _normalize_connector_key,
    decode_request_metadata,
    encode_request_metadata,
    request_to_out,
    require_tenant_access,
    require_tenant_admin,
    status_for_connector,
)


router = APIRouter(tags=["integration-user"])


def _get_connector_logo_with_cache(connector, user=None) -> str:
    """
    Get connector logo with conditional caching (only for regular users, not superadmins).

    Uses logo_url first (fast, no extra DB query). Falls back to logo_blob only
    when logo_url is empty — this triggers a lazy-load for that single row, which
    is acceptable because it only happens for connectors missing a URL.

    Args:
        connector: Connector or ConnectorCatalog instance
        user: Current user (optional, for checking superadmin status)

    Returns:
        Logo URL or base64 data URI
    """
    connector_name = getattr(connector, 'name', 'unknown')

    # Check if user is superadmin - don't cache for superadmins
    is_superadmin = getattr(user, 'superadmin', False) if user else False
    should_cache = not is_superadmin

    # Check cache first (only for regular users)
    if should_cache:
        cached_logo = get_cached_logo("connector", str(connector.id))
        if cached_logo:
            return cached_logo

    # Fast path: use logo_url directly (already loaded, no extra DB query)
    logo_value = getattr(connector, 'logo_url', None)

    # Fallback: encode logo_blob if logo_url is missing (lazy-loads one blob)
    if not logo_value:
        blob = getattr(connector, 'logo_blob', None)
        ctype = getattr(connector, 'logo_content_type', None)
        if blob and ctype:
            try:
                b64_data = base64.b64encode(blob).decode('utf-8')
                if ctype == 'application/octet-stream' and blob.startswith(b'<svg'):
                    ctype = 'image/svg+xml'
                logo_value = f"data:{ctype};base64,{b64_data}"
            except Exception:
                logo_value = None

    if not logo_value:
        logo_value = DEFAULT_LOGO

    # Cache the result (only for regular users)
    if should_cache:
        set_cached_logo("connector", str(connector.id), logo_value)

    return logo_value


def _expand_search_terms(search_query: str) -> list[str]:
    """
    Expand search terms to handle common abbreviations and synonyms.
    For example, "ms" will expand to ["ms", "microsoft"], "azure" to ["azure", "microsoft azure"]
    """
    if not search_query:
        return []

    # Common abbreviation mappings
    abbreviations = {
        "ms": ["microsoft", "micro soft"],
        "microsoft": ["ms", "micro soft"],
        "micro soft": ["microsoft", "ms"],
        "aws": ["amazon web services", "amazon"],
        "amazon": ["aws"],
        "gcp": ["google cloud platform", "google cloud"],
        "google cloud": ["gcp"],
        "azure": ["microsoft azure"],
        "ad": ["active directory", "azure ad"],
        "entra": ["microsoft entra", "azure entra", "azure ad"],
        "okta": ["okta identity"],
        "slack": ["slack technologies"],
        "sf": ["salesforce", "sales force"],
        "salesforce": ["sf"],
        "jira": ["atlassian jira"],
        "confluence": ["atlassian confluence"],
        "github": ["git hub"],
        "gitlab": ["git lab"],
        "zoom": ["zoom video"],
        "teams": ["microsoft teams", "ms teams"],
        "office": ["microsoft office", "ms office"],
        "outlook": ["microsoft outlook", "ms outlook"],
        "onedrive": ["one drive", "microsoft onedrive"],
        "sharepoint": ["microsoft sharepoint", "ms sharepoint"],
        "dynatrace": ["dyna trace"],
        "splunk": ["splunk enterprise"],
        "servicenow": ["service now"],
        "pagerduty": ["pager duty"],
        "datadog": ["data dog"],
        "new relic": ["newrelic"],
        "newrelic": ["new relic"],
        "trend micro": ["trendmicro"],
        "trendmicro": ["trend micro"],
        "crowdstrike": ["crowd strike"],
        "qualys": ["qualys guard"],
        "vmware": ["vm ware", "virtual machine"],
        "cisco": ["cisco systems"],
        "fortinet": ["forti"],
        "palo alto": ["paloalto"],
        "paloalto": ["palo alto"],
        "checkpoint": ["check point"],
        "zscaler": ["z scaler"],
        "ibm": ["international business machines"],
        "oracle": ["oracle corporation"],
        "sap": ["systems applications products"],
    }

    # Split search query into words
    words = search_query.lower().split()
    expanded_terms = [search_query]  # Always include original search query

    # For each word, check if it has abbreviations/synonyms
    for word in words:
        word_lower = word.lower()
        if word_lower in abbreviations:
            # Add each synonym/abbreviation
            for synonym in abbreviations[word_lower]:
                # Replace the word with the synonym in the original query
                expanded_query = search_query.lower().replace(word_lower, synonym, 1)
                if expanded_query not in expanded_terms:
                    expanded_terms.append(expanded_query)

    return expanded_terms


@router.get("/purchased", response_model=list[dict])
def get_purchased_connectors(
    tenant_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    require_tenant_access(db, tenant_id, user)
    connectors = db.query(Connector).filter(Connector.tenant_id == tenant_id).all()
    request_rows = db.query(ConnectorRequest).filter(ConnectorRequest.tenant_id == tenant_id).all()
    connector_keys = [c.name for c in connectors if c.name]
    catalog_rows = (
        db.query(ConnectorCatalog)
        .filter(ConnectorCatalog.connector_id.in_(connector_keys))
        .all()
        if connector_keys
        else []
    )
    catalog_name_by_id = {
        _normalize_connector_key(row.connector_id): row.name
        for row in catalog_rows
    }
    
    result = []
    for c in connectors:
        status = status_for_connector(c.name, request_rows)
        normalized_key = _normalize_connector_key(c.name)
        display_name = catalog_name_by_id.get(normalized_key) or c.name
        connector_data = {
            "connector_id": c.name,
            "name": display_name,
            "type": c.category or c.type or "Unknown",
            "status": status,
            "logo_url": _get_connector_logo_with_cache(c, user),
            "guide_url": c.guide_url or DEFAULT_GUIDE,
            "json_url": c.json_url or DEFAULT_JSON,
            "version_name": c.version_name or DEFAULT_VERSION,
            "update_available": bool(c.update_available),
            "external_url": c.external_url,
            "created_at": c.created_at,
        }
        
        # If connector is in IN_PROGRESS or DEPLOYED status, include additional use cases and document info from related request
        if status == "IN_PROGRESS" or status == "DEPLOYED":
            target_key = _normalize_connector_key(c.name)
            matching_requests = [r for r in request_rows if _normalize_connector_key(r.connector_id) == target_key]
            if matching_requests:
                latest_request = max(matching_requests, key=lambda r: r.created_at or datetime.min)
                connector_data["additional_use_cases"] = latest_request.additional_use_cases
                connector_data["uploaded_document_name"] = latest_request.uploaded_document_name
                connector_data["uploaded_document_type"] = latest_request.uploaded_document_type
                connector_data["uploaded_document_size"] = latest_request.uploaded_document_size
                connector_data["id"] = latest_request.id  # Include request ID for document download
            else:
                connector_data["additional_use_cases"] = None
                connector_data["uploaded_document_name"] = None
                connector_data["uploaded_document_type"] = None
                connector_data["uploaded_document_size"] = None
                connector_data["id"] = c.id  # Use connector ID if no request found
        else:
            connector_data["additional_use_cases"] = None
            connector_data["uploaded_document_name"] = None
            connector_data["uploaded_document_type"] = None
            connector_data["uploaded_document_size"] = None
            connector_data["id"] = c.id
        
        result.append(connector_data)
    
    return result


@router.get("/marketplace", response_model=dict)
def get_marketplace_connectors(
    tenant_id: str,
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=24, ge=1, le=120),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    require_tenant_access(db, tenant_id, user)
    # Defer heavy LargeBinary columns — they are NOT needed for listing.
    # Logos are served from the in-memory cache (pre-warmed at startup).
    # Without defer, query.all() transfers ALL blobs over the network for
    # every row, which is the primary cause of slow responses on remote DBs.
    query = db.query(ConnectorCatalog).options(
        defer(ConnectorCatalog.logo_blob),
        defer(ConnectorCatalog.guide_blob),
        defer(ConnectorCatalog.json_blob),
    )
    if search:
        # Expand search terms to handle common abbreviations and synonyms
        search_terms = _expand_search_terms(search.strip())
        # Build OR conditions for all expanded terms
        conditions = []
        for term in search_terms:
            term_pattern = f"%{term}%"
            conditions.append(
                ConnectorCatalog.name.ilike(term_pattern)
                | ConnectorCatalog.connector_id.ilike(term_pattern)
                | ConnectorCatalog.usecase.ilike(term_pattern)
            )
        # Combine all conditions with OR
        from sqlalchemy import or_
        query = query.filter(or_(*conditions))
    if category and category != "ALL":
        query = query.filter(ConnectorCatalog.type.ilike(f"%{category.strip()}%"))
    
    # Get total count BEFORE pagination (database-level count, much faster)
    total = query.count()
    
    # Sort by favorite priority using CASE expression at database level
    # This is MUCH faster than fetching all rows and sorting in Python
    from sqlalchemy import case, literal_column
    from favorite_connectors import FAVORITE_CONNECTORS
    
    # Build CASE expression: favorites get priority 0, others get 1
    # Then sort by name alphabetically within each group
    when_clauses = [(ConnectorCatalog.name == name, literal_column("0")) for name in FAVORITE_CONNECTORS]
    priority_case = case(*when_clauses, else_=literal_column("1"))
    
    query = query.order_by(priority_case, ConnectorCatalog.name.asc())
    
    # Apply pagination at database level (only fetch needed rows)
    rows = query.offset((page - 1) * per_page).limit(per_page).all()
    
    return {
        "items": [
            {
                "connector_id": r.connector_id,
                "name": r.name,
                "type": r.type,
                "usecase": r.usecase,
                "logo_url": _get_connector_logo_with_cache(r, user),
                "version_name": r.version_name or DEFAULT_VERSION,
            }
            for r in rows
        ],
        "total": total,
        "page": page,
        "per_page": per_page,
        "pages": (total + per_page - 1) // per_page,
    }


@router.get("/stats", response_model=ConnectorStatsOut)
def get_tenant_stats(
    tenant_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    require_tenant_access(db, tenant_id, user)
    purchased = db.query(Connector).filter(Connector.tenant_id == tenant_id).all()
    requests = db.query(ConnectorRequest).filter(ConnectorRequest.tenant_id == tenant_id).all()
    deployed = in_progress = 0
    for c in purchased:
        st = status_for_connector(c.name, requests)
        if st == "IN_PROGRESS":
            in_progress += 1
        else:
            deployed += 1
    marketplace_total = db.query(ConnectorCatalog).count()
    return ConnectorStatsOut(
        total_purchased=len(purchased),
        deployed=deployed,
        in_progress=in_progress,
        marketplace_total=marketplace_total,
    )


@router.get("/recommended", response_model=list[dict])
def get_recommended_connectors(
    tenant_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Get recommended connectors (Okta, Jira, Crowdstrike) for the tenant.
    These are pre-defined recommended connectors that should be highlighted.
    """
    require_tenant_access(db, tenant_id, user)
    
    # Define the recommended connector names/IDs
    recommended_connectors = ["okta", "jira", "crowdstrike"]
    
    # Query the catalog for these specific connectors
    catalog_rows = []
    for connector_name in recommended_connectors:
        # Try to find connector by name or ID (case-insensitive)
        connector = db.query(ConnectorCatalog).filter(
            (ConnectorCatalog.name.ilike(f"%{connector_name}%")) |
            (ConnectorCatalog.connector_id.ilike(f"%{connector_name}%"))
        ).first()
        if connector:
            catalog_rows.append(connector)
    
    # Format the response
    result = []
    for connector in catalog_rows:
        result.append({
            "connector_id": connector.connector_id,
            "name": connector.name,
            "type": connector.type,
            "usecase": connector.usecase,
            "logo_url": _get_connector_logo_with_cache(connector, user),
            "version_name": connector.version_name or DEFAULT_VERSION,
            "recommended": True,
        })
    
    return result


@router.post("/requests", response_model=ConnectorRequestOut, status_code=201)
def submit_connector_request(
    tenant_id: str,
    connector_id: str = Form(...),
    selected_ingestion: str = Form(default="[]"),
    selected_action: str = Form(default="[]"),
    custom_ingestion_text: Optional[str] = Form(None),
    custom_action_text: Optional[str] = Form(None),
    needs_guidance: bool = Form(False),
    additional_use_cases: Optional[str] = Form(None),
    uploaded_document: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    require_tenant_access(db, tenant_id, user)
    catalog_row = db.query(ConnectorCatalog).filter(ConnectorCatalog.connector_id == connector_id).first()
    if not catalog_row:
        raise HTTPException(status_code=404, detail="Connector not found in catalog")
    already = db.query(Connector).filter(Connector.tenant_id == tenant_id, Connector.name == connector_id).first()
    if already:
        raise HTTPException(status_code=400, detail="Connector already purchased")

    # Parse JSON strings for arrays
    try:
        selected_ingestion_list = json.loads(selected_ingestion) if selected_ingestion else []
        selected_action_list = json.loads(selected_action) if selected_action else []
    except json.JSONDecodeError:
        selected_ingestion_list = []
        selected_action_list = []

    parts = []
    if custom_ingestion_text:
        parts.append(f"Ingestion: {custom_ingestion_text}")
    if custom_action_text:
        parts.append(f"Action: {custom_action_text}")
    if needs_guidance:
        parts.append("Needs guidance")
    request_comment = "; ".join(parts) if parts else None

    # Read file content if uploaded
    document_blob = None
    document_name = None
    document_type = None
    document_size = None
    if uploaded_document:
        document_blob = uploaded_document.file.read()
        document_name = uploaded_document.filename
        document_type = uploaded_document.content_type
        document_size = len(document_blob)

    row = ConnectorRequest(
        id=str(uuid.uuid4()),
        tenant_id=tenant_id,
        connector_id=catalog_row.connector_id,
        connector_name=catalog_row.name,
        connector_type=catalog_row.type,
        logo_url=catalog_row.logo_url or DEFAULT_LOGO,
        guide_url=DEFAULT_GUIDE,
        json_url=DEFAULT_JSON,
        version_name=catalog_row.version_name or DEFAULT_VERSION,
        status=ConnectorRequestStatus.PENDING,
        requested_by_user_id=user.id,
        request_comment=request_comment,
        additional_use_cases=additional_use_cases,
        uploaded_document_name=document_name,
        uploaded_document_type=document_type,
        uploaded_document_size=document_size,
        uploaded_document_blob=document_blob,
        created_at=datetime.utcnow(),
    )
    encode_request_metadata(
        row,
        {
            "selected_ingestion": selected_ingestion_list,
            "selected_action": selected_action_list,
            "custom_ingestion_text": custom_ingestion_text,
            "custom_action_text": custom_action_text,
            "needs_guidance": needs_guidance,
            "internal_notes": [],
        },
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return request_to_out(row, db)


@router.get("/requests/{request_id}/document/download")
def download_connector_request_document(
    request_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Download the uploaded use case document for a connector request."""
    row = db.query(ConnectorRequest).filter(ConnectorRequest.id == request_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Connector request not found")

    # Check if user has access to this tenant
    require_tenant_access(db, row.tenant_id, user)

    if not row.uploaded_document_blob or not row.uploaded_document_name:
        raise HTTPException(status_code=404, detail="No document uploaded for this request")

    from fastapi.responses import Response
    return Response(
        content=row.uploaded_document_blob,
        media_type=row.uploaded_document_type or "application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename={row.uploaded_document_name}"
        }
    )


@router.get("/requests", response_model=list[ConnectorRequestOut])
def list_tenant_requests(
    tenant_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    require_tenant_access(db, tenant_id, user)
    rows = db.query(ConnectorRequest).filter(ConnectorRequest.tenant_id == tenant_id).order_by(ConnectorRequest.created_at.desc()).all()
    return [request_to_out(row, db) for row in rows]


@router.post("/requests/{request_id}/respond", response_model=ConnectorRequestOut)
def respond_to_clarification(
    tenant_id: str,
    request_id: str,
    payload: ConnectorRequestRespond,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    require_tenant_access(db, tenant_id, user)
    row = db.query(ConnectorRequest).filter(ConnectorRequest.id == request_id, ConnectorRequest.tenant_id == tenant_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Request not found")
    metadata = decode_request_metadata(row)
    metadata["clarification_response"] = payload.clarification_response
    encode_request_metadata(row, metadata)
    row.decision_note = (f"{row.decision_note or ''}\nClarification response: {payload.clarification_response}").strip()
    row.status = ConnectorRequestStatus.PENDING
    db.commit()
    db.refresh(row)
    return request_to_out(row, db)


@router.delete("/requests/{request_id}", response_model=dict)
def delete_connector_request(
    tenant_id: str,
    request_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Delete a connector request.
    Only the user who created the request or a tenant admin can delete it.
    Only pending requests can be deleted.
    """
    require_tenant_access(db, tenant_id, user)
    row = db.query(ConnectorRequest).filter(
        ConnectorRequest.id == request_id,
        ConnectorRequest.tenant_id == tenant_id
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Request not found")
    
    # Only pending requests can be deleted
    if row.status != ConnectorRequestStatus.PENDING:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete request with status {row.status.value}. Only pending requests can be deleted."
        )
    
    # Check if user is the requester or is an admin
    from auth import get_current_admin
    from models import Membership, RoleEnum
    
    is_requester = row.requested_by_user_id == user.id
    is_admin = False
    
    if not is_requester:
        # Check if user is admin
        admin_membership = db.query(Membership).filter(
            Membership.tenant_id == tenant_id,
            Membership.user_id == user.id,
            Membership.role == RoleEnum.ADMIN
        ).first()
        is_admin = admin_membership is not None
    
    if not is_requester and not is_admin:
        raise HTTPException(
            status_code=403,
            detail="You can only delete your own requests or you must be an admin"
        )
    
    db.delete(row)
    db.commit()
    
    return {"ok": True, "message": "Connector request deleted successfully"}


@router.patch("/connectors/{connector_id}/deployment-status", response_model=dict)
def update_deployment_status(
    tenant_id: str,
    connector_id: str,
    payload: dict,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    require_tenant_admin(db, tenant_id, user)
    status = str(payload.get("status") or "").upper()
    if status not in {"IN_PROGRESS", "DEPLOYED"}:
        raise HTTPException(status_code=400, detail="status must be IN_PROGRESS or DEPLOYED")
    target_key = _normalize_connector_key(connector_id)
    granted_rows = db.query(ConnectorRequest).filter(
        ConnectorRequest.tenant_id == tenant_id,
        ConnectorRequest.status == ConnectorRequestStatus.GRANTED,
    ).all()
    matching = [r for r in granted_rows if _normalize_connector_key(r.connector_id) == target_key]
    row = max(matching, key=lambda r: r.created_at or datetime.min) if matching else None
    if not row:
        connectors = db.query(Connector).filter(Connector.tenant_id == tenant_id).all()
        connector = next(
            (
                c
                for c in connectors
                if c.id == connector_id
                or c.name == connector_id
                or _normalize_connector_key(c.name) == target_key
            ),
            None,
        )
        if not connector:
            raise HTTPException(status_code=404, detail="Connector not found")
        catalog_rows = db.query(ConnectorCatalog).options(
            defer(ConnectorCatalog.logo_blob),
            defer(ConnectorCatalog.guide_blob),
            defer(ConnectorCatalog.json_blob),
        ).all()
        catalog = next(
            (
                c
                for c in catalog_rows
                if _normalize_connector_key(c.connector_id) == target_key
                or _normalize_connector_key(c.name) == target_key
            ),
            None,
        )
        row = ConnectorRequest(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            connector_id=catalog.connector_id if catalog else connector.name,
            connector_name=catalog.name if catalog else connector.name,
            connector_type=catalog.type if catalog else (connector.category or connector.type or "Unknown"),
            logo_url=(catalog.logo_url if catalog else connector.logo_url) or DEFAULT_LOGO,
            guide_url=connector.guide_url or DEFAULT_GUIDE,
            json_url=connector.json_url or DEFAULT_JSON,
            version_name=(catalog.version_name if catalog else connector.version_name) or DEFAULT_VERSION,
            status=ConnectorRequestStatus.GRANTED,
            requested_by_user_id=user.id,
            decision_note="Backfilled for deployment status tracking",
            decided_by_user_id=user.id,
            created_at=datetime.utcnow(),
            decided_at=datetime.utcnow(),
        )
        db.add(row)
        db.flush()
    metadata = decode_request_metadata(row)
    metadata["deployment_status"] = status
    encode_request_metadata(row, metadata)
    db.commit()
    return {"ok": True, "connector_id": connector_id, "status": status}


@router.post("/connectors/{connector_id}/refresh", response_model=dict)
def refresh_connector_from_catalog(
    tenant_id: str,
    connector_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    require_tenant_access(db, tenant_id, user)
    target_key = _normalize_connector_key(connector_id)
    connectors = db.query(Connector).filter(Connector.tenant_id == tenant_id).all()
    connector = next((c for c in connectors if _normalize_connector_key(c.name) == target_key), None)
    if not connector:
        raise HTTPException(status_code=404, detail="Connector not found")

    catalog_rows = db.query(ConnectorCatalog).options(
        defer(ConnectorCatalog.logo_blob),
        defer(ConnectorCatalog.guide_blob),
        defer(ConnectorCatalog.json_blob),
    ).all()
    catalog = next(
        (
            row
            for row in catalog_rows
            if _normalize_connector_key(row.connector_id) == target_key
            or _normalize_connector_key(row.name) == target_key
        ),
        None,
    )
    if not catalog:
        raise HTTPException(status_code=404, detail="Catalog connector not found")

    connector.name = catalog.connector_id or connector.name
    connector.category = catalog.type or connector.category or connector.type or "Unknown"
    connector.logo_url = catalog.logo_url or DEFAULT_LOGO
    connector.version_name = catalog.version_name or DEFAULT_VERSION
    connector.update_available = False

    related_requests = db.query(ConnectorRequest).filter(ConnectorRequest.tenant_id == tenant_id).all()
    for row in related_requests:
        if _normalize_connector_key(row.connector_id) == target_key or _normalize_connector_key(row.connector_name) == target_key:
            row.connector_id = catalog.connector_id
            row.connector_name = catalog.name
            row.connector_type = catalog.type or row.connector_type
            row.logo_url = catalog.logo_url or DEFAULT_LOGO
            row.version_name = catalog.version_name or DEFAULT_VERSION

    db.commit()
    db.refresh(connector)
    return {
        "ok": True,
        "connector_id": connector.name,
        "name": connector.name,
        "type": connector.category or connector.type or "Unknown",
        "logo_url": connector.logo_url or DEFAULT_LOGO,
        "version_name": connector.version_name or DEFAULT_VERSION,
        "update_available": bool(connector.update_available),
        "external_url": connector.external_url,
        "created_at": connector.created_at,
    }


@router.post("/dummy-request", response_model=dict, status_code=201)
def submit_dummy_request(
    tenant_id: str,
    payload: dict,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    require_tenant_access(db, tenant_id, user)
    product_name = str(payload.get("product_name") or "").strip()
    description = str(payload.get("description") or "").strip()
    if not product_name:
        raise HTTPException(status_code=400, detail="product_name is required")
    return {
        "ok": True,
        "tenant_id": tenant_id,
        "product_name": product_name,
        "description": description,
        "status": "RECEIVED",
        "request_id": str(uuid.uuid4()),
        "submitted_at": datetime.utcnow().isoformat(),
    }
