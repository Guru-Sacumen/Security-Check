import base64
import uuid
from datetime import datetime
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File
from fastapi.responses import Response
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, defer

from auth import get_current_superadmin, get_db
from connector_catalog_sync import sync_connector_catalog
from entity_cache import get_connector_catalog_with_cache, invalidate_connector_catalog_cache
import models
from models import Connector, ConnectorCatalog, ConnectorRequest, ConnectorRequestStatus, User
from modules.integration.asset_utils import parse_data_url
from modules.integration.tenant_asset_service import save_tenant_connector_assets, get_tenant_connector_asset

from .schemas import ConnectorCatalogCreate, ConnectorCatalogUpdate, ConnectorRequestDecision, ConnectorRequestOut
from .service import (
    DEFAULT_GUIDE,
    DEFAULT_JSON,
    DEFAULT_LOGO,
    DEFAULT_VERSION,
    _normalize_connector_key,
    decode_request_metadata,
    encode_request_metadata,
    request_to_out,
)


router = APIRouter(tags=["integration-superadmin"])


def _sanitize_filename(name: str) -> str:
    safe = "".join(ch if ch.isalnum() or ch in {"-", "_", "."} else "-" for ch in str(name or "file"))
    return safe.strip("-.") or "file"


def _is_remote_asset_url(value: str | None) -> bool:
    normalized = str(value or "").strip()
    return bool(normalized and (normalized.startswith("http") or normalized.startswith("/")))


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


def _apply_asset_blobs(connector: ConnectorCatalog, payload: dict[str, Any]) -> None:
    if payload.get("logo_url") is not None:
        blob, ctype = parse_data_url(payload.get("logo_url"))
        if blob is not None:
            connector.logo_blob = blob
            connector.logo_content_type = ctype


@router.get("/catalog", response_model=dict)
def get_catalog(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=24, ge=1, le=1000),
    sort: str | None = Query(default="asc", regex="^(asc|desc)$"),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_superadmin),
):
    # Defer heavy LargeBinary columns to avoid transferring binary data over network
    query = db.query(ConnectorCatalog).options(
        defer(ConnectorCatalog.logo_blob),
        defer(ConnectorCatalog.guide_blob),
        defer(ConnectorCatalog.json_blob),
    )

    # Apply search filter with abbreviation expansion (same as user marketplace)
    if search:
        search_terms = _expand_search_terms(search.strip())
        conditions = []
        for term in search_terms:
            term_pattern = f"%{term}%"
            conditions.append(
                ConnectorCatalog.name.ilike(term_pattern)
                | ConnectorCatalog.connector_id.ilike(term_pattern)
                | ConnectorCatalog.usecase.ilike(term_pattern)
            )
        from sqlalchemy import or_
        query = query.filter(or_(*conditions))

    # Apply category filter
    if category and category != "ALL":
        query = query.filter(ConnectorCatalog.type.ilike(f"%{category.strip()}%"))

    # Get total count before pagination
    total = query.count()

    # Apply sorting
    if sort == "desc":
        query = query.order_by(ConnectorCatalog.name.desc())
    else:
        query = query.order_by(ConnectorCatalog.name.asc())

    # Apply pagination
    rows = query.offset((page - 1) * per_page).limit(per_page).all()

    # Build response
    items = [
        {
            "id": r.id,
            "connector_id": r.connector_id,
            "name": r.name,
            "type": r.type,
            "usecase": r.usecase,
            "logo_url": r.logo_url,
            "version_name": r.version_name or DEFAULT_VERSION,
            "created_at": r.created_at,
        }
        for r in rows
    ]

    # Return paginated response
    return {
        "items": items,
        "total": total,
        "page": page,
        "per_page": per_page,
        "pages": (total + per_page - 1) // per_page,
    }


@router.post("/catalog", response_model=dict, status_code=201)
def create_catalog_entry(
    payload: ConnectorCatalogCreate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_superadmin),
):
    existing = db.query(ConnectorCatalog).filter(ConnectorCatalog.connector_id == payload.connector_id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Connector ID already exists")
    connector = ConnectorCatalog(
        id=str(uuid.uuid4()),
        connector_id=payload.connector_id,
        name=payload.name,
        type=payload.type,
        usecase=payload.usecase,
        logo_url=payload.logo_url,
        version_name=payload.version_name or DEFAULT_VERSION,
    )
    _apply_asset_blobs(connector, payload.dict())
    db.add(connector)
    db.commit()
    db.refresh(connector)
    
    # Cache the new connector
    get_connector_catalog_with_cache(db, connector.id)
    
    return {
        "id": connector.id,
        "connector_id": connector.connector_id,
        "name": connector.name,
        "type": connector.type,
        "usecase": connector.usecase,
        "logo_url": connector.logo_url,
        "version_name": connector.version_name or DEFAULT_VERSION,
        "created_at": connector.created_at,
    }


@router.get("/catalog/{connector_id}", response_model=dict)
def get_catalog_entry(
    connector_id: str,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_superadmin),
):
    row = db.query(ConnectorCatalog).filter(ConnectorCatalog.connector_id == connector_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Connector not found")
    
    # Cache this connector
    get_connector_catalog_with_cache(db, row.id)
    
    return {
        "id": row.id,
        "connector_id": row.connector_id,
        "name": row.name,
        "type": row.type,
        "usecase": row.usecase,
        "logo_url": row.logo_url,
        "version_name": row.version_name or DEFAULT_VERSION,
        "created_at": row.created_at,
    }


@router.put("/catalog/{connector_id}", response_model=dict)
def update_catalog_entry(
    connector_id: str,
    payload: ConnectorCatalogUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_superadmin),
):
    row = db.query(ConnectorCatalog).filter(ConnectorCatalog.connector_id == connector_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Connector not found")
    
    # Invalidate cache before updating
    invalidate_connector_catalog_cache(row.id)
    
    if payload.name is not None:
        row.name = payload.name
    if payload.type is not None:
        row.type = payload.type
    if payload.usecase is not None:
        row.usecase = payload.usecase
    if payload.logo_url is not None:
        row.logo_url = payload.logo_url
    if payload.version_name is not None:
        row.version_name = payload.version_name

    _apply_asset_blobs(row, payload.dict(exclude_unset=True))

    # Propagate updated display fields to existing tenant snapshots so
    # users immediately see superadmin catalog edits in My Connectors/Requests.
    target_key = _normalize_connector_key(connector_id)
    related_requests = [
        req
        for req in db.query(ConnectorRequest).all()
        if _normalize_connector_key(req.connector_id) == target_key
    ]
    related_connectors = [
        conn
        for conn in db.query(Connector).all()
        if _normalize_connector_key(conn.name) == target_key
    ]
    if payload.type is not None:
        for req in related_requests:
            req.connector_type = payload.type
    if payload.logo_url is not None:
        for req in related_requests:
            req.logo_url = payload.logo_url
    if payload.version_name is not None:
        for req in related_requests:
            req.version_name = payload.version_name
    changed_customer_visible_fields = any(
        value is not None
        for value in (
            payload.name,
            payload.type,
            payload.usecase,
            payload.logo_url,
            payload.version_name,
        )
    )
    if changed_customer_visible_fields:
        for conn in related_connectors:
            conn.update_available = True

    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "connector_id": row.connector_id,
        "name": row.name,
        "type": row.type,
        "usecase": row.usecase,
        "logo_url": row.logo_url or DEFAULT_LOGO,
        "version_name": row.version_name or DEFAULT_VERSION,
        "created_at": row.created_at,
    }


@router.patch("/catalog/{connector_id}", response_model=dict)
def patch_catalog_entry(
    connector_id: str,
    payload: ConnectorCatalogUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_superadmin),
):
    return update_catalog_entry(connector_id, payload, db, _user)


@router.delete("/catalog/{connector_id}", response_model=dict)
def delete_catalog_entry(
    connector_id: str,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_superadmin),
):
    row = db.query(ConnectorCatalog).filter(ConnectorCatalog.connector_id == connector_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Connector not found")

    # Invalidate cache before deletion
    invalidate_connector_catalog_cache(row.id)

    target_keys = {
        _normalize_connector_key(connector_id),
        _normalize_connector_key(row.connector_id),
        _normalize_connector_key(row.name),
    }
    target_keys.discard("")

    connectors = db.query(Connector).all()
    requests = db.query(ConnectorRequest).all()
    assets = db.query(models.TenantConnectorAsset).all()

    deleted_connectors = 0
    deleted_requests = 0
    deleted_assets = 0

    for asset in assets:
        if _normalize_connector_key(getattr(asset, "connector_id", None)) in target_keys:
            db.delete(asset)
            deleted_assets += 1

    for connector in connectors:
        if _normalize_connector_key(getattr(connector, "name", None)) in target_keys:
            db.delete(connector)
            deleted_connectors += 1

    for req in requests:
        req_keys = {
            _normalize_connector_key(getattr(req, "connector_id", None)),
            _normalize_connector_key(getattr(req, "connector_name", None)),
        }
        if req_keys & target_keys:
            db.delete(req)
            deleted_requests += 1

    name = row.name
    db.delete(row)
    db.commit()
    return {
        "message": f"Connector '{name}' deleted successfully",
        "deleted": {
            "catalog": 1,
            "tenant_connectors": deleted_connectors,
            "connector_requests": deleted_requests,
            "tenant_assets": deleted_assets,
        },
    }


@router.post("/catalog/assets", response_model=dict)
def upload_catalog_asset(
    kind: str = Query(default="logo"),
    asset: UploadFile = File(...),
    _user: User = Depends(get_current_superadmin),
):
    asset_type = str(kind or "logo").strip().lower()
    allowed = {"logo"}
    if asset_type not in allowed:
        raise HTTPException(status_code=400, detail="kind must be: logo")

    original_name = _sanitize_filename(asset.filename or f"{asset_type}.bin")
    ext = Path(original_name).suffix.lower()
    if asset_type == "logo" and ext not in {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}:
        raise HTTPException(status_code=400, detail="logo must be png/jpg/jpeg/gif/webp/svg")
    data = asset.file.read()
    if asset_type == "logo":
        mime = asset.content_type or "image/png"
        if not mime.startswith("image/"):
            mime = "image/png"
        encoded = base64.b64encode(data).decode("ascii")
        stored_value = f"data:{mime};base64,{encoded}"

    return {
        "ok": True,
        "kind": asset_type,
        "filename": original_name,
        "url": stored_value,
    }


@router.get("/catalog/assets/{filename}")
def get_catalog_asset(
    filename: str,
    _user: User = Depends(get_current_superadmin),
):
    raise HTTPException(status_code=404, detail="Asset not found")


@router.post("/catalog/import-excel", response_model=dict)
def import_catalog_excel(
    workbook: UploadFile = File(...),
    _user: User = Depends(get_current_superadmin),
):
    filename = str(workbook.filename or "").strip().lower()
    if not filename.endswith((".xlsx", ".xlsm", ".xltx", ".xltm")):
        raise HTTPException(status_code=400, detail="Upload a valid Excel file (.xlsx/.xlsm/.xltx/.xltm)")

    temp_path: Path | None = None
    try:
        suffix = Path(filename).suffix or ".xlsx"
        with NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(workbook.file.read())
            temp_path = Path(tmp.name)

        # Clear all connector catalog cache since Excel import can create/update many connectors
        from entity_cache import clear_all_entity_cache
        clear_all_entity_cache()

        # Use optimized sync function that returns detailed results
        result = sync_connector_catalog(workbook_path=temp_path)
        return result
        
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to import Excel: {exc}") from exc
    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink(missing_ok=True)


@router.get("/requests", response_model=list[ConnectorRequestOut])
def list_superadmin_requests(
    tenant_id: str | None = Query(default=None),
    status: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin),
):
    query = db.query(ConnectorRequest)
    if tenant_id:
        query = query.filter(ConnectorRequest.tenant_id == tenant_id)
    if status:
        if status == "CLARIFICATION_REQUIRED":
            query = query.filter(ConnectorRequest.status == ConnectorRequestStatus.PENDING)
        elif status in ConnectorRequestStatus.__members__:
            query = query.filter(ConnectorRequest.status == ConnectorRequestStatus[status])
    rows = query.order_by(ConnectorRequest.created_at.desc()).all()
    items = [request_to_out(row, db) for row in rows]
    if status == "CLARIFICATION_REQUIRED":
        items = [i for i in items if i.clarification_question]
    return items


@router.patch("/requests/{request_id}", response_model=ConnectorRequestOut)
def decide_request(
    request_id: str,
    payload: ConnectorRequestDecision,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin),
):
    row = db.query(ConnectorRequest).filter(ConnectorRequest.id == request_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Request not found")
    action = payload.action.lower().strip()
    metadata = decode_request_metadata(row)
    if "internal_notes" not in metadata:
        metadata["internal_notes"] = []
    if action == "approve":
        row.status = ConnectorRequestStatus.GRANTED
        row.decision_note = payload.reason or "Approved"
        metadata["deployment_status"] = "IN_PROGRESS"
        existing = db.query(Connector).filter(Connector.tenant_id == row.tenant_id, Connector.name == row.connector_id).first()
        if not existing:
            connector = Connector(
                id=str(uuid.uuid4()),
                tenant_id=row.tenant_id,
                name=row.connector_id,
                category=row.connector_type or "Unknown",
                type="prebuilt",
                logo_url=row.logo_url or DEFAULT_LOGO,
                guide_url=row.guide_url or DEFAULT_GUIDE,
                json_url=row.json_url or DEFAULT_JSON,
                version_name=row.version_name or DEFAULT_VERSION,
                update_available=False,
                external_url="",
                created_at=datetime.utcnow(),
            )
            db.add(connector)
    elif action == "decline":
        row.status = ConnectorRequestStatus.DECLINED
        row.decision_note = payload.reason or "Declined"
    elif action == "clarify":
        question = (payload.question or "").strip()
        if not question:
            raise HTTPException(status_code=400, detail="Clarification question required")
        row.status = ConnectorRequestStatus.PENDING
        row.decision_note = f"Clarification requested: {question}"
        metadata["clarification_question"] = question
    else:
        raise HTTPException(status_code=400, detail="Unsupported action")
    if payload.internal_note:
        metadata["internal_notes"].append(f"{datetime.utcnow().isoformat()} - {user.email}: {payload.internal_note}")
    row.decided_by_user_id = user.id
    row.decided_at = datetime.utcnow()
    encode_request_metadata(row, metadata)
    db.commit()
    db.refresh(row)
    return request_to_out(row, db)


@router.post("/requests/{request_id}/notes", response_model=ConnectorRequestOut)
def add_superadmin_note(
    request_id: str,
    payload: dict,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin),
):
    note = str(payload.get("note") or "").strip()
    if not note:
        raise HTTPException(status_code=400, detail="note is required")
    row = db.query(ConnectorRequest).filter(ConnectorRequest.id == request_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Request not found")
    metadata = decode_request_metadata(row)
    notes = metadata.get("internal_notes", [])
    notes.append(f"{datetime.utcnow().isoformat()} - {user.email}: {note}")
    metadata["internal_notes"] = notes
    encode_request_metadata(row, metadata)
    db.commit()
    db.refresh(row)
    return request_to_out(row, db)


@router.post("/requests/{request_id}/approve-with-assets", response_model=ConnectorRequestOut)
def approve_request_with_assets(
    request_id: str,
    guide_file: Optional[UploadFile] = File(None),
    json_file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin),
):
    """
    Approve a connector request and upload custom guide + JSON config for the tenant.
    
    Args:
        request_id: The connector request ID
        guide_file: Custom guide file (.md, .txt, .doc, .docx, .pdf, etc.)
        json_file: Custom JSON config file
        db: Database session
        user: Current superadmin user
    
    Returns:
        Updated ConnectorRequest with GRANTED status
    """
    # Get the request
    row = db.query(ConnectorRequest).filter(ConnectorRequest.id == request_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Request not found")
    
    if row.status != ConnectorRequestStatus.PENDING:
        raise HTTPException(status_code=400, detail=f"Request is already {row.status.value}")

    try:
        if guide_file or json_file:
            guide_content = None
            guide_content_type = None
            json_content = None

            if guide_file:
                guide_content = guide_file.file.read()
                if not guide_content:
                    raise HTTPException(status_code=400, detail="Guide file is empty")
                # Derive content type from filename extension if browser doesn't send correct MIME type
                guide_content_type = _get_content_type_from_filename(
                    guide_file.filename, 
                    guide_file.content_type or "text/markdown"
                )
                # Detect actual content type from binary content (in case browser sent wrong type)
                guide_content_type = _detect_content_type_from_content(guide_content, guide_content_type)

            if json_file:
                json_content = json_file.file.read()
                if not json_content:
                    raise HTTPException(status_code=400, detail="JSON file is empty")
                import json
                try:
                    json.loads(json_content)
                except json.JSONDecodeError as e:
                    raise HTTPException(status_code=400, detail="Invalid JSON format in request body")

            # Save tenant-specific assets (upsert). Store by canonical connector_id.
            success, message = save_tenant_connector_assets(
                db=db,
                tenant_id=row.tenant_id,
                connector_id=row.connector_id,
                guide_content=guide_content,
                guide_content_type=guide_content_type,
                json_content=json_content,
                json_content_type="application/json" if json_content is not None else None,
            )
            if not success:
                raise HTTPException(status_code=500, detail=message)

        # Create Connector record if it doesn't exist
        metadata = decode_request_metadata(row)
        if "internal_notes" not in metadata:
            metadata["internal_notes"] = []

        existing = db.query(Connector).filter(
            Connector.tenant_id == row.tenant_id,
            Connector.name == row.connector_id
        ).first()

        if not existing:
            connector = Connector(
                id=str(uuid.uuid4()),
                tenant_id=row.tenant_id,
                name=row.connector_id,
                category=row.connector_type or "Unknown",
                type="prebuilt",
                logo_url=row.logo_url or DEFAULT_LOGO,
                guide_url=row.guide_url or DEFAULT_GUIDE,
                json_url=row.json_url or DEFAULT_JSON,
                version_name=row.version_name or DEFAULT_VERSION,
                update_available=False,
                external_url="",
                created_at=datetime.utcnow(),
            )
            db.add(connector)

        has_assets = bool(guide_file or json_file)

        # Update request status
        row.status = ConnectorRequestStatus.GRANTED
        row.decision_note = "Approved with custom assets" if has_assets else "Approved"
        metadata["deployment_status"] = "IN_PROGRESS"
        if has_assets:
            metadata["custom_assets_uploaded"] = {
                "guide": guide_file.filename if guide_file else None,
                "json": json_file.filename if json_file else None,
                "uploaded_at": datetime.utcnow().isoformat(),
                "uploaded_by": user.email,
            }

        # Record decision
        row.decided_by_user_id = user.id
        row.decided_at = datetime.utcnow()
        encode_request_metadata(row, metadata)

        db.commit()
        db.refresh(row)

        return request_to_out(row, db)

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error processing approval: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to process approval")


@router.patch("/requests/{request_id}/update-assets", response_model=ConnectorRequestOut)
def update_request_assets(
    request_id: str,
    guide_file: Optional[UploadFile] = File(None),
    json_file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin),
):
    """
    Update tenant-specific connector assets (guide and/or JSON config).
    This is an upsert operation - creates new record if doesn't exist, updates if it does.
    
    Args:
        request_id: The connector request ID
        guide_file: Optional new guide file (.md, .txt, .doc, .docx, .pdf, etc.)
        json_file: Optional new JSON config file
        db: Database session
        user: Current superadmin user
    
    Returns:
        Updated ConnectorRequest
    """
    # Get the request
    row = db.query(ConnectorRequest).filter(ConnectorRequest.id == request_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Request not found")

    # Either approve with assets or already granted - allow updates to either
    valid_statuses = {ConnectorRequestStatus.PENDING, ConnectorRequestStatus.GRANTED}
    if row.status not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Cannot update assets for request with status {row.status.value}")

    if not guide_file and not json_file:
        raise HTTPException(status_code=400, detail="At least one file (guide or json) must be provided")

    try:
        guide_content = None
        guide_content_type = None
        json_content = None
        json_content_type = None

        # Read guide file if provided
        if guide_file:
            guide_content = guide_file.file.read()
            if not guide_content:
                raise HTTPException(status_code=400, detail="Guide file is empty")
            # Derive content type from filename extension if browser doesn't send correct MIME type
            guide_content_type = _get_content_type_from_filename(
                guide_file.filename, 
                guide_file.content_type or "text/markdown"
            )
            # Detect actual content type from binary content (in case browser sent wrong type)
            guide_content_type = _detect_content_type_from_content(guide_content, guide_content_type)

        # Read JSON file if provided
        if json_file:
            json_content = json_file.file.read()
            if not json_content:
                raise HTTPException(status_code=400, detail="JSON file is empty")
            # Validate JSON format
            import json
            try:
                json.loads(json_content)
            except json.JSONDecodeError:
                raise HTTPException(status_code=400, detail="Invalid JSON format in request body")
            json_content_type = "application/json"

        # Save or update tenant-specific assets (upsert)
        success, message = save_tenant_connector_assets(
            db=db,
            tenant_id=row.tenant_id,
            # Store by canonical connector_id so tenant asset lookups work consistently.
            connector_id=row.connector_id,
            guide_content=guide_content,
            guide_content_type=guide_content_type,
            json_content=json_content,
            json_content_type=json_content_type,
        )

        if not success:
            raise HTTPException(status_code=500, detail=message)

        # Update request metadata if pending
        if row.status == ConnectorRequestStatus.PENDING:
            # Auto-approve when assets are uploaded
            row.status = ConnectorRequestStatus.GRANTED
            row.decision_note = "Approved with custom assets"
            row.decided_by_user_id = user.id
            row.decided_at = datetime.utcnow()

            # Create Connector if needed
            existing = db.query(Connector).filter(
                Connector.tenant_id == row.tenant_id,
                Connector.name == row.connector_id
            ).first()
            if not existing:
                connector = Connector(
                    id=str(uuid.uuid4()),
                    tenant_id=row.tenant_id,
                    name=row.connector_id,
                    category=row.connector_type or "Unknown",
                    type="prebuilt",
                    logo_url=row.logo_url or DEFAULT_LOGO,
                    guide_url=row.guide_url or DEFAULT_GUIDE,
                    json_url=row.json_url or DEFAULT_JSON,
                    version_name=row.version_name or DEFAULT_VERSION,
                    update_available=False,
                    external_url="",
                    created_at=datetime.utcnow(),
                )
                db.add(connector)

        db.commit()
        db.refresh(row)

        return request_to_out(row, db)

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error updating assets: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to update assets")


@router.patch("/tenants/{tenant_id}/connectors/{connector_id}/assets", response_model=dict)
def update_tenant_connector_assets(
    tenant_id: str,
    connector_id: str,
    guide_file: Optional[UploadFile] = File(None),
    json_file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_superadmin),
):
    """Upsert tenant-specific guide/json assets for a connector (no request required)."""
    if not guide_file and not json_file:
        raise HTTPException(status_code=400, detail="At least one file (guide or json) must be provided")

    # UI may pass the tenant Connector UUID; store assets by canonical connector key (Connector.name)
    # so they are picked up by `/integration/connectors/{connector_id}/...` endpoints.
    canonical_connector_id = connector_id
    connector_row = (
        db.query(Connector)
        .filter(
            Connector.tenant_id == tenant_id,
            or_(Connector.id == connector_id, Connector.name == connector_id),
        )
        .first()
    )
    if connector_row and connector_row.name:
        canonical_connector_id = connector_row.name

    guide_content = None
    guide_content_type = None
    json_content = None
    json_content_type = None

    if guide_file:
        guide_content = guide_file.file.read()
        if not guide_content:
            raise HTTPException(status_code=400, detail="Guide file is empty")
        # Derive content type from filename extension if browser doesn't send correct MIME type
        guide_content_type = _get_content_type_from_filename(
            guide_file.filename, 
            guide_file.content_type or "text/markdown"
        )
        # Detect actual content type from binary content (in case browser sent wrong type)
        guide_content_type = _detect_content_type_from_content(guide_content, guide_content_type)

    if json_file:
        json_content = json_file.file.read()
        if not json_content:
            raise HTTPException(status_code=400, detail="JSON file is empty")
        import json

        try:
            json.loads(json_content)
        except json.JSONDecodeError:
            raise HTTPException(status_code=400, detail="Invalid JSON format in request body")
        json_content_type = "application/json"

    success, message = save_tenant_connector_assets(
        db=db,
        tenant_id=tenant_id,
        connector_id=canonical_connector_id,
        guide_content=guide_content,
        guide_content_type=guide_content_type,
        json_content=json_content,
        json_content_type=json_content_type,
    )
    if not success:
        raise HTTPException(status_code=500, detail=message)

    return {"ok": True, "tenant_id": tenant_id, "connector_id": connector_id, "message": message}


@router.get("/tenants/{tenant_id}/connectors/{connector_id}/assets")
def get_current_tenant_assets(
    tenant_id: str,
    connector_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_superadmin),
):
    """
    Get current tenant-specific connector assets (guide and JSON).
    
    Args:
        tenant_id: Tenant ID
        connector_id: Connector ID
        db: Database session
        user: Current superadmin user
    
    Returns:
        JSON with guide and json asset info (or null if no custom assets exist)
    """
    try:
        canonical_connector_id = connector_id
        connector_row = (
            db.query(Connector)
            .filter(
                Connector.tenant_id == tenant_id,
                or_(Connector.id == connector_id, Connector.name == connector_id),
            )
            .first()
        )
        if connector_row and connector_row.name:
            canonical_connector_id = connector_row.name

        guide_asset = get_tenant_connector_asset(
            db=db,
            tenant_id=tenant_id,
            connector_id=canonical_connector_id,
            asset_type="guide",
        )
        
        json_asset = get_tenant_connector_asset(
            db=db,
            tenant_id=tenant_id,
            connector_id=canonical_connector_id,
            asset_type="json",
        )
        
        return {
            "guide": {
                "exists": guide_asset is not None,
                "content_type": guide_asset.get('content_type') if guide_asset else None,
                "size": len(guide_asset['content']) if guide_asset else 0,
                "download_url": f"/integration/superadmin/tenants/{tenant_id}/connectors/{connector_id}/assets/guide",
            } if guide_asset else None,
            "json": {
                "exists": json_asset is not None,
                "content_type": json_asset.get('content_type') if json_asset else None,
                "size": len(json_asset['content']) if json_asset else 0,
                "download_url": f"/integration/superadmin/tenants/{tenant_id}/connectors/{connector_id}/assets/json",
            } if json_asset else None,
        }
    except Exception as e:
        logger.error(f"Error retrieving assets: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to retrieve assets")


def _detect_docx_from_content(content: bytes) -> bool:
    """Detect if content is a .docx file by checking for ZIP signature (PK)."""
    if not content or len(content) < 4:
        return False
    # .docx files are ZIP archives, they start with PK (0x50 0x4B)
    return content[0:2] == b'PK'


def _detect_pdf_from_content(content: bytes) -> bool:
    """Detect if content is a PDF file by checking for PDF signature."""
    if not content or len(content) < 4:
        return False
    # PDF files start with %PDF (0x25 0x50 0x44 0x46)
    return content[0:4] == b'%PDF'


def _detect_content_type_from_content(content: bytes, fallback_content_type: str) -> str:
    """Detect content type from binary content (magic bytes)."""
    if _detect_pdf_from_content(content):
        return 'application/pdf'
    if _detect_docx_from_content(content):
        return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    return fallback_content_type


def _get_content_type_from_filename(filename: str, default_content_type: str) -> str:
    """Derive content type from file extension."""
    if not filename:
        return default_content_type
    
    filename_lower = filename.lower()
    
    if filename_lower.endswith('.md'):
        return 'text/markdown'
    elif filename_lower.endswith('.txt'):
        return 'text/plain'
    elif filename_lower.endswith('.doc'):
        return 'application/msword'
    elif filename_lower.endswith('.docx'):
        return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    elif filename_lower.endswith('.pdf'):
        return 'application/pdf'
    elif filename_lower.endswith('.html'):
        return 'text/html'
    elif filename_lower.endswith('.json'):
        return 'application/json'
    
    return default_content_type


def _get_extension_from_content_type(content_type: str, default_extension: str) -> str:
    """Map content type to file extension."""
    content_type_lower = content_type.lower()
    
    # Guide file extensions
    if "text/markdown" in content_type_lower or content_type_lower.endswith(".md"):
        return "md"
    elif "text/plain" in content_type_lower or content_type_lower.endswith(".txt"):
        return "txt"
    elif "application/msword" in content_type_lower or content_type_lower.endswith(".doc"):
        return "doc"
    elif "application/vnd.openxmlformats-officedocument.wordprocessingml.document" in content_type_lower or content_type_lower.endswith(".docx"):
        return "docx"
    elif "application/pdf" in content_type_lower or content_type_lower.endswith(".pdf"):
        return "pdf"
    elif "text/html" in content_type_lower or content_type_lower.endswith(".html"):
        return "html"
    
    return default_extension


@router.get("/tenants/{tenant_id}/connectors/{connector_id}/assets/{asset_type}")
def download_tenant_asset(
    tenant_id: str,
    connector_id: str,
    asset_type: str,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_superadmin),
):
    kind = str(asset_type or "").strip().lower()
    if kind not in {"guide", "json"}:
        raise HTTPException(status_code=400, detail="asset_type must be guide or json")

    canonical_connector_id = connector_id
    connector_row = (
        db.query(Connector)
        .filter(
            Connector.tenant_id == tenant_id,
            or_(Connector.id == connector_id, Connector.name == connector_id),
        )
        .first()
    )
    if connector_row and connector_row.name:
        canonical_connector_id = connector_row.name

    asset = get_tenant_connector_asset(
        db=db,
        tenant_id=tenant_id,
        connector_id=canonical_connector_id,
        asset_type=kind,
    )
    if not asset:
        raise HTTPException(status_code=404, detail=f"{kind} asset not found")

    media_type = asset.get("content_type") or ("text/markdown" if kind == "guide" else "application/json")
    content = asset["content"]
    
    # Detect actual content type from binary content (in case stored type is wrong)
    detected_media_type = _detect_content_type_from_content(content, media_type)
    
    # Debug logging
    import logging
    logger = logging.getLogger(__name__)
    logger.info(f"Download asset: kind={kind}, stored_type={media_type}, detected_type={detected_media_type}, content_length={len(content)}")
    if len(content) >= 4:
        logger.info(f"Content first 4 bytes: {content[:4]}")
    
    safe_connector = _sanitize_filename(canonical_connector_id)
    
    # Derive extension from content type
    default_extension = "md" if kind == "guide" else "json"
    extension = _get_extension_from_content_type(detected_media_type, default_extension)
    filename = f"{safe_connector}_{kind}.{extension}"
    
    logger.info(f"Download filename: {filename}")

    return Response(
        content=content,
        media_type=detected_media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
