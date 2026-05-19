# modules/integration/router.py - Main integration router with connector sub-routers
import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse, Response
from sqlalchemy import func
from sqlalchemy.orm import Session

from auth import get_current_user, get_db
from models import ConnectorCatalog, User

from .router_user import router as user_router
from .router_admin import router as admin_router
from .router_superadmin import router as superadmin_router
from .schemas import ConnectorUsecaseOut
from .service import get_dummy_config_path, get_dummy_guide_path, parse_usecases
from .tenant_asset_service import get_tenant_connector_asset

router = APIRouter(prefix="/integration", tags=["integration"])

router.include_router(user_router, prefix="/tenant/{tenant_id}", tags=["integration-user"])
router.include_router(admin_router, prefix="/admin/{tenant_id}", tags=["integration-admin"])
router.include_router(superadmin_router, prefix="/superadmin", tags=["integration-superadmin"])


@router.get("/connectors/categories", response_model=list[dict])
def get_connector_categories(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    rows = (
        db.query(
            ConnectorCatalog.type.label("name"),
            func.count(ConnectorCatalog.id).label("count"),
        )
        .group_by(ConnectorCatalog.type)
        .order_by(ConnectorCatalog.type.asc())
        .all()
    )
    return [
        {
            "id": str(index + 1),
            "name": row.name,
            "count": int(row.count or 0),
            "description": None,
            "created_at": None,
        }
        for index, row in enumerate(rows)
    ]


@router.get("/connectors/{connector_id}/usecases", response_model=ConnectorUsecaseOut)
def get_connector_usecases(
    connector_id: str,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    row = db.query(ConnectorCatalog).filter(ConnectorCatalog.connector_id == connector_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Connector not found")
    ingestion, action = parse_usecases(row.usecase)
    return ConnectorUsecaseOut(
        connector_id=row.connector_id,
        connector_name=row.name,
        connector_type=row.type,
        ingestion=ingestion,
        action=action,
    )


def _is_binary_content_type(content_type: str) -> bool:
    """Check if content type is binary (not text)."""
    content_type_lower = content_type.lower()
    binary_types = [
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/pdf",
        "application/zip",
    ]
    return any(binary_type in content_type_lower for binary_type in binary_types)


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


@router.get("/connectors/{connector_id}/guide")
def get_connector_guide(
    connector_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    # Get tenant-specific asset if user belongs to a tenant
    tenant_id = getattr(user, 'tenant_id', None)
    if tenant_id:
        tenant_asset = get_tenant_connector_asset(
            db=db,
            tenant_id=tenant_id,
            connector_id=connector_id,
            asset_type="guide",
        )
        if tenant_asset:
            media_type = tenant_asset.get('content_type', 'text/markdown')
            content = tenant_asset['content']
            
            # Detect actual content type from binary content (in case stored type is wrong)
            detected_media_type = _detect_content_type_from_content(content, media_type)
            
            # Handle binary content types (like .doc, .docx)
            if _is_binary_content_type(detected_media_type):
                extension = _get_extension_from_content_type(detected_media_type, "md")
                filename = f"{connector_id}_guide.{extension}"
                return Response(
                    content=content,
                    media_type=detected_media_type,
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'},
                )
            
            # Handle text content types
            decoded_content = content.decode("utf-8", errors="replace")
            return PlainTextResponse(decoded_content, media_type=media_type)
    
    # Fallback to global connector catalog
    row = db.query(ConnectorCatalog).filter(ConnectorCatalog.connector_id == connector_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Connector not found")
    if row.guide_blob:
        media_type = row.guide_content_type or "text/markdown"
        content = row.guide_blob
        
        # Detect actual content type from binary content (in case stored type is wrong)
        detected_media_type = _detect_content_type_from_content(content, media_type)
        
        # Handle binary content types (like .doc, .docx)
        if _is_binary_content_type(detected_media_type):
            extension = _get_extension_from_content_type(detected_media_type, "md")
            filename = f"{connector_id}_guide.{extension}"
            return Response(
                content=content,
                media_type=detected_media_type,
                headers={"Content-Disposition": f'attachment; filename="{filename}"'},
            )
        
        # Handle text content types
        decoded_content = content.decode("utf-8", errors="replace")
        return PlainTextResponse(decoded_content, media_type=media_type)
    
    path = get_dummy_guide_path()
    if not path.exists():
        raise HTTPException(status_code=404, detail="Guide not available")
    content = path.read_text(encoding="utf-8")
    return PlainTextResponse(content, media_type="text/markdown")


@router.get("/connectors/{connector_id}/json")
def get_connector_json(
    connector_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    # Get tenant-specific asset if user belongs to a tenant
    tenant_id = getattr(user, 'tenant_id', None)
    if tenant_id:
        tenant_asset = get_tenant_connector_asset(
            db=db,
            tenant_id=tenant_id,
            connector_id=connector_id,
            asset_type="json",
        )
        if tenant_asset:
            raw = tenant_asset['content'].decode("utf-8", errors="replace")
            try:
                return json.loads(raw)
            except json.JSONDecodeError:
                return PlainTextResponse(raw, media_type=tenant_asset.get('content_type', 'application/json'))
    
    # Fallback to global connector catalog
    row = db.query(ConnectorCatalog).filter(ConnectorCatalog.connector_id == connector_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Connector not found")
    if row.json_blob:
        raw = row.json_blob.decode("utf-8", errors="replace")
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return PlainTextResponse(raw, media_type=row.json_content_type or "application/json")
    path = get_dummy_config_path()
    if not path.exists():
        raise HTTPException(status_code=404, detail="JSON config not available")
    content = path.read_text(encoding="utf-8").replace("{{connector_name}}", row.name)
    return json.loads(content)
