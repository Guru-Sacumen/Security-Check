"""Service for managing tenant-specific connector assets (guides, JSON configs)."""

from typing import Optional
from sqlalchemy.orm import Session

import models
from utils.logger import get_logger

logger = get_logger(__name__)


def save_tenant_connector_assets(
    db: Session,
    tenant_id: str,
    connector_id: str,
    guide_content: Optional[bytes] = None,
    guide_content_type: Optional[str] = None,
    json_content: Optional[bytes] = None,
    json_content_type: Optional[str] = None,
) -> tuple[bool, str]:
    """
    Save or update tenant-specific connector assets.
    
    Args:
        db: Database session
        tenant_id: Tenant ID
        connector_id: Connector ID (not FK, just identifier)
        guide_content: Binary guide content
        guide_content_type: Guide content type (e.g., "text/markdown")
        json_content: Binary JSON config content
        json_content_type: JSON content type (usually "application/json")
    
    Returns:
        Tuple[bool, str]: (success, message)
    """
    try:
        # Check if record exists
        existing = db.query(models.TenantConnectorAsset).filter(
            models.TenantConnectorAsset.tenant_id == tenant_id,
            models.TenantConnectorAsset.connector_id == connector_id,
        ).first()

        if existing:
            # Update existing record
            if guide_content is not None:
                existing.guide_blob = guide_content
                existing.guide_content_type = guide_content_type or "text/markdown"
            if json_content is not None:
                existing.json_blob = json_content
                existing.json_content_type = json_content_type or "application/json"
            db.commit()
            return True, f"Updated tenant assets for {connector_id}"
        else:
            # Create new record
            import uuid
            
            asset = models.TenantConnectorAsset(
                id=str(uuid.uuid4()),
                tenant_id=tenant_id,
                connector_id=connector_id,
                guide_blob=guide_content,
                guide_content_type=guide_content_type or "text/markdown",
                json_blob=json_content,
                json_content_type=json_content_type or "application/json",
            )
            db.add(asset)
            db.commit()
            return True, f"Created tenant assets for {connector_id}"

    except Exception as e:
        db.rollback()
        logger.error(f"Failed to save tenant assets: {str(e)}", {"tenant_id": tenant_id, "connector_id": connector_id})
        return False, f"Failed to save assets: {str(e)}"


def get_tenant_connector_asset(
    db: Session,
    tenant_id: str,
    connector_id: str,
    asset_type: str,  # "guide" or "json"
) -> Optional[dict]:
    """
    Get tenant-specific or global connector asset with fallback.
    
    Priority:
    1. Check TenantConnectorAsset for tenant-specific override
    2. Fallback to ConnectorCatalog global asset
    3. Return None if neither exists
    
    Args:
        db: Database session
        tenant_id: Tenant ID
        connector_id: Connector ID
        asset_type: "guide" or "json"
    
    Returns:
        Dict with keys: {content: bytes, content_type: str} or None
    """
    if asset_type not in ("guide", "json"):
        return None

    # Check tenant-specific override first
    tenant_asset = db.query(models.TenantConnectorAsset).filter(
        models.TenantConnectorAsset.tenant_id == tenant_id,
        models.TenantConnectorAsset.connector_id == connector_id,
    ).first()

    if tenant_asset:
        blob_field = f"{asset_type}_blob"
        type_field = f"{asset_type}_content_type"
        blob_value = getattr(tenant_asset, blob_field, None)
        if blob_value:
            return {
                "content": blob_value,
                "content_type": getattr(tenant_asset, type_field, "text/plain"),
            }

    # Fallback to global catalog
    catalog = db.query(models.ConnectorCatalog).filter(
        models.ConnectorCatalog.connector_id == connector_id
    ).first()

    if catalog:
        blob_field = f"{asset_type}_blob"
        type_field = f"{asset_type}_content_type"
        blob_value = getattr(catalog, blob_field, None)
        if blob_value:
            return {
                "content": blob_value,
                "content_type": getattr(catalog, type_field, "text/plain"),
            }

    return None


def delete_tenant_connector_assets(
    db: Session,
    tenant_id: str,
    connector_id: str,
) -> tuple[bool, str]:
    """
    Delete tenant-specific connector assets (reset to global defaults).
    
    Args:
        db: Database session
        tenant_id: Tenant ID
        connector_id: Connector ID
    
    Returns:
        Tuple[bool, str]: (success, message)
    """
    try:
        asset = db.query(models.TenantConnectorAsset).filter(
            models.TenantConnectorAsset.tenant_id == tenant_id,
            models.TenantConnectorAsset.connector_id == connector_id,
        ).first()

        if asset:
            db.delete(asset)
            db.commit()
            return True, f"Deleted tenant assets for {connector_id}"
        else:
            return False, f"No custom assets found for {connector_id}"

    except Exception as e:
        db.rollback()
        logger.error(f"Failed to delete tenant assets: {str(e)}", {"tenant_id": tenant_id, "connector_id": connector_id})
        return False, f"Failed to delete assets: {str(e)}"


def has_tenant_custom_assets(
    db: Session,
    tenant_id: str,
    connector_id: str,
) -> bool:
    """Check if tenant has custom assets for this connector."""
    asset = db.query(models.TenantConnectorAsset).filter(
        models.TenantConnectorAsset.tenant_id == tenant_id,
        models.TenantConnectorAsset.connector_id == connector_id,
    ).first()
    return asset is not None
