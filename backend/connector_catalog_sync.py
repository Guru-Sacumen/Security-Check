import argparse
import asyncio
import base64
import hashlib
import json
import logging
import os
import re
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, urlparse, unquote_plus

import aiohttp
import openpyxl
from sqlalchemy import func
from sqlalchemy.orm import defer

import models
from database import Session, SessionLocal
from modules.integration.asset_utils import as_text, format_logo_data
from utils.logger import (
    get_logger,
    log_error,
    log_info,
    log_warning,
    setup_logging as setup_central_logging,
)

logger = get_logger(__name__)

MAX_CONCURRENT_DOWNLOADS = int(os.getenv("MAX_CONCURRENT_DOWNLOADS", "50"))
DEFAULT_WORKBOOK_PATH = Path(__file__).resolve().parent / "docs" / "connector_catalog.xlsx"
ENABLE_ASYNC_DOWNLOADS = os.getenv("ENABLE_ASYNC_DOWNLOADS", "true").lower() == "true"
ENABLE_BULK_OPERATIONS = os.getenv("ENABLE_BULK_OPERATIONS", "true").lower() == "true"


def _short_preview(value: str | None, limit: int = 140) -> str:
    text = str(value or "")
    if len(text) <= limit:
        return text
    return f"{text[:limit]}...({len(text)} chars)"


class AsyncAssetDownloader:
    """Async asset downloader with retry logic and rate limiting."""
    
    def __init__(self, max_concurrent: int = 50):
        self.semaphore = asyncio.Semaphore(max_concurrent)
        self.session = None
    
    async def __aenter__(self):
        self.session = aiohttp.ClientSession(
            timeout=aiohttp.ClientTimeout(total=30),
            connector=aiohttp.TCPConnector(
                limit=200,
                limit_per_host=50,
                ttl_dns_cache=300
            ),
            headers={
                "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
                "Accept": "*/*",
            },
        )
        return self
    
    async def __aexit__(self, exc_type, exc_val, exc_tb):
        if self.session:
            await self.session.close()
    
    async def download_single_asset(self, url: str, connector_id: str, asset_type: str) -> Optional[dict[str, str | None]]:
        if not url or not str(url).strip().startswith("http"):
            return None
        
        async with self.semaphore:
            candidate_urls = _build_asset_candidate_urls(str(url).strip(), asset_type)
           
            for candidate_url in candidate_urls:
               
                for attempt in range(3):
                    try:
                      
                        async with self.session.get(candidate_url, allow_redirects=True) as response:
                            response.raise_for_status()
                            content_type = str(response.headers.get("content-type") or "").lower()
                            content = await response.read()

                            # Drive links may return HTML interstitial pages; skip those.
                            if "text/html" in content_type:
                               
                                if attempt == 2:
                                    break
                                await asyncio.sleep(2 ** attempt)
                                continue

                            if not content:
                             
                                if attempt == 2:
                                    break
                                await asyncio.sleep(2 ** attempt)
                                continue

                           
                            return {
                                "content": content,
                                "content_type": content_type,
                            }

                    except Exception as e:
                      
                        if attempt == 2:
                            log_warning(
                                logger,
                                f"Failed candidate download for {asset_type} of {connector_id}",
                                {"url": candidate_url, "error": str(e)},
                            )
                            break
                        await asyncio.sleep(2 ** attempt)

            log_warning(
                logger,
                f"Failed to download {asset_type} for {connector_id}",
                {"source_url": url},
            )
           
        
        return None
    
    async def download_connector_assets(self, connector_id: str, urls: Dict[str, str]) -> Dict[str, Optional[dict[str, Any]]]:
        tasks = []
        for asset_type, url in urls.items():
            if url and str(url).strip().startswith("http"):
                task = self.download_single_asset(url, connector_id, asset_type)
                tasks.append((asset_type, task))
        
        results: dict[str, Optional[dict[str, Any]]] = {kind: None for kind in urls.keys()}
        if tasks:
            task_objs = [task for _, task in tasks]
            downloaded = await asyncio.gather(*task_objs, return_exceptions=True)
            for idx, (asset_type, _) in enumerate(tasks):
                result = downloaded[idx]
                if isinstance(result, Exception) or not result:
                    continue
                results[asset_type] = result
        
        return results


def _slugify_connector_name(name: str) -> str:
    normalized = re.sub(r"[^a-zA-Z0-9]+", "-", name.strip().lower()).strip("-")
    return normalized or f"connector-{uuid.uuid4().hex[:8]}"


def _normalize_connector_key(value: str | None) -> str:
    raw = str(value or "").strip()
    if not raw:
        return ""
    decoded = unquote_plus(raw)
    lowered = decoded.casefold()
    return "".join(ch for ch in lowered if ch.isalnum())


def _extract_drive_file_id(url: str) -> str | None:
    raw = str(url or "").strip()
    if not raw:
        return None

    raw = raw.replace("__x0008_", "").replace("\x00", "").strip()

    try:
        parsed = urlparse(raw)
    except Exception:
        return None

    host = (parsed.netloc or "").lower()
    if "drive.google.com" not in host and "drive.usercontent.google.com" not in host:
        return None

    parts = [p for p in (parsed.path or "").split("/") if p]
    if len(parts) >= 3 and parts[0] == "file" and parts[1] == "d":
        return parts[2]

    qs = parse_qs(parsed.query or "")
    file_id = (qs.get("id") or [None])[0]
    if file_id:
        file_id = str(file_id).replace("__x0008_", "").strip()

    if not file_id:
        return None
    if not re.fullmatch(r"[A-Za-z0-9_-]{10,}", file_id):
        return None
    return file_id


def _normalize_download_url(url: str) -> str:
    if "docs.google.com/document/" in url:
        doc_match = re.search(r"/document/d/([a-zA-Z0-9_-]+)", url)
        if doc_match:
            doc_id = doc_match.group(1)
            return f"https://docs.google.com/document/d/{doc_id}/export?format=md"
    
    file_id = _extract_drive_file_id(url)
    if not file_id:
        return url
    return f"https://drive.usercontent.google.com/download?id={file_id}&export=download"


def _build_asset_candidate_urls(url: str, asset_type: str) -> list[str]:
    """Return best-effort candidate URLs for downloading an asset."""
    candidates: list[str] = []
    normalized = _normalize_download_url(url)
    candidates.append(normalized)

    file_id = _extract_drive_file_id(url)
    if file_id:
        # For logos, Drive thumbnail endpoint is often the most reliable direct image response.
        if asset_type == "logo":
            candidates.insert(0, f"https://drive.google.com/thumbnail?id={file_id}&sz=w1000")
            candidates.append(f"https://drive.google.com/uc?export=view&id={file_id}")
        # Generic download/view fallbacks.
        candidates.append(f"https://drive.google.com/uc?export=download&id={file_id}")
        candidates.append(f"https://drive.usercontent.google.com/download?id={file_id}&export=download")

    # De-duplicate while preserving order.
    seen: set[str] = set()
    deduped: list[str] = []
    for candidate in candidates:
        if candidate and candidate not in seen:
            seen.add(candidate)
            deduped.append(candidate)
    return deduped


def _resolve_workbook_path(workbook_path: Path | None = None) -> Path | None:
    if workbook_path and workbook_path.exists():
        return workbook_path

    env_path = os.getenv("CONNECTOR_CATALOG_EXCEL_PATH")
    if env_path:
        env_resolved = Path(env_path).expanduser()
        if env_resolved.exists():
            return env_resolved

    if DEFAULT_WORKBOOK_PATH.exists():
        return DEFAULT_WORKBOOK_PATH

    legacy_path = Path(__file__).resolve().parent / "docs" / LEGACY_WORKBOOK_NAME
    if legacy_path.exists():
        return legacy_path

    return None


def _header_to_field(header: str) -> str | None:
    """Map Excel header to our schema field name."""
    h = str(header or "").lower().strip()
    if not h:
        return None
    if h in ("system name", "name", "connector name", "product name"):
        return "name"
    if h in ("category", "type"):
        return "type"
    if h in ("logo", "logo url", "logo_url", "icon", "icon url", "icon_url"):
        return "logo_url"
    if "use" in h and "case" in h or h in ("ingestion", "action", "usecase"):
        return "usecase"
    return None


def _extract_url_from_cell(cell) -> str | None:
    """Extract URL from a worksheet cell, including hyperlink metadata/formulas."""
    if cell is None:
        return None

    hyperlink = getattr(cell, "hyperlink", None)
    target = getattr(hyperlink, "target", None) if hyperlink else None
    if target:
        value = str(target).strip()
        if value:
            return value

    raw = cell.value
    if raw is None:
        return None

    text = str(raw).strip()
    if text.startswith("http://") or text.startswith("https://"):
        return text

    # Handle formula style: =HYPERLINK("https://...","label")
    formula_match = re.search(r'HYPERLINK\("([^"]+)"', text, re.IGNORECASE)
    if formula_match:
        return formula_match.group(1).strip() or None

    return None




async def load_connector_catalog_from_excel_async(workbook_path: Path | None = None) -> List[dict]:
    resolved_path = _resolve_workbook_path(workbook_path=workbook_path)
    if not resolved_path:
        log_warning(logger, f"Workbook not found. Place Excel at {DEFAULT_WORKBOOK_PATH} or set CONNECTOR_CATALOG_EXCEL_PATH")
        return []

    wb = openpyxl.load_workbook(resolved_path, data_only=True, read_only=True)
    ws = wb["Template"] if "Template" in wb.sheetnames else wb[wb.sheetnames[0]]

    header_row = next(ws.iter_rows(min_row=1, max_row=1, values_only=True), None)
    headers = list(header_row) if header_row else []
    col_map: dict[int, str] = {}
    usecase_indices: list[int] = []
    for i, h in enumerate(headers):
        field = _header_to_field(h)
        if field:
            if field == "usecase":
                usecase_indices.append(i)
            else:
                col_map[i] = field

    if not col_map and not usecase_indices and len(headers) >= 2:
        col_map = {0: "type", 1: "name"}
        usecase_indices = [2, 3, 4, 5] if len(headers) > 5 else list(range(2, len(headers)))

    excel_data = []
    used_ids: set[str] = set()
    current_type = ""

    for sheet_row_index, row_cells in enumerate(ws.iter_rows(min_row=2, values_only=False), start=2):
        cells = list(row_cells) if row_cells else []
        row_data: dict[str, str | None] = {}

        for idx, field in col_map.items():
            if idx < len(cells):
                cell = cells[idx]
                if field == "logo_url":
                    val = _extract_url_from_cell(cell) or ""
                else:
                    raw_value = cell.value if cell is not None else None
                    val = str(raw_value).strip() if raw_value is not None else ""
                if val:
                    row_data[field] = val

        if "type" in row_data and row_data["type"]:
            current_type = row_data["type"]

        usecase_parts: list[str] = []
        for idx in usecase_indices:
            if idx < len(cells):
                raw_value = cells[idx].value if cells[idx] is not None else None
                val = str(raw_value).strip() if raw_value is not None else ""
                if val:
                    usecase_parts.append(val)
        if usecase_parts:
            row_data["usecase"] = "\n".join(usecase_parts)

        name = (row_data.get("name") or "").strip()
        if not name or name.lower() in ("system name", "name"):
            continue

        base_id = _slugify_connector_name(name)
        connector_id = base_id
        suffix = 2
        while connector_id in used_ids:
            connector_id = f"{base_id}-{suffix}"
            suffix += 1
        used_ids.add(connector_id)

        excel_data.append({
            "connector_id": connector_id,
            "name": name,
            "type": (row_data.get("type") or current_type or "Unknown").strip(),
            "usecase": row_data.get("usecase"),
            "logo_url": row_data.get("logo_url"),
            "_sheet_row": sheet_row_index,
        })

    async with AsyncAssetDownloader(max_concurrent=MAX_CONCURRENT_DOWNLOADS) as downloader:
        download_tasks = []
        for connector in excel_data:
            asset_urls = {
                "logo": connector.get("logo_url"),
                
            }
            task = downloader.download_connector_assets(connector["connector_id"], asset_urls)
            download_tasks.append((connector, task))
        
        log_info(logger, f"Starting concurrent download of {len(excel_data)} connectors")
        
        tasks_only = [task for _, task in download_tasks]
        results = await asyncio.gather(*tasks_only, return_exceptions=True)
        for idx, (connector, _) in enumerate(download_tasks):
            try:
                downloaded_assets = results[idx]
                original_logo_url = connector.get("logo_url")
                
                if isinstance(downloaded_assets, Exception):
                    raise downloaded_assets

                logo_asset = downloaded_assets.get("logo")
                if logo_asset:
                    connector["logo_blob"] = logo_asset.get("content")
                    connector["logo_content_type"] = logo_asset.get("content_type") or "image/png"
                    connector["logo_url"] = format_logo_data(logo_asset.get("content"), logo_asset.get("content_type"))
                   
                else:
                    connector["logo_url"] = connector.get("logo_url") or "https://via.placeholder.com/28"
                    

                connector["version_name"] = "v1.0.0"
                
            except Exception as e:
                log_warning(logger, f"Asset download failed for {connector['name']}", {"error": str(e)})
                connector["logo_url"] = connector.get("logo_url") or "https://via.placeholder.com/28"
                connector["version_name"] = "v1.0.0"
        
        log_info(logger, f"Completed downloads for {len(excel_data)} connectors")

    return excel_data


SYNC_TYPE_CONNECTOR_CATALOG = "connector_catalog"


def _compute_file_hash(workbook_path: Path) -> str:
    """
    Compute SHA256 hash of the Excel file to detect changes.

    Args:
        workbook_path: Path to the Excel workbook file

    Returns:
        Hex SHA256 digest string
    """
    sha256 = hashlib.sha256()
    with open(workbook_path, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            sha256.update(chunk)
    return sha256.hexdigest()


def _compute_row_checksum(connector: dict) -> str:
    """
    Compute a checksum for a single connector row to detect changes.

    Only hashes fields that matter for sync (excludes logo_blob binary
    which is always re-downloaded and handled separately).

    Args:
        connector: Dict of connector fields from Excel

    Returns:
        Hex MD5 digest string for fast comparison
    """
    fields = (
        connector.get("name", "") or "",
        connector.get("type", "") or "",
        connector.get("usecase", "") or "",
        connector.get("logo_url", "") or "",
    )
    return hashlib.md5("|".join(fields).encode("utf-8")).hexdigest()


def _load_sync_metadata(db: Session) -> Optional[models.SyncMetadata]:
    """
    Load existing sync metadata record from the database.

    Args:
        db: SQLAlchemy database session

    Returns:
        SyncMetadata instance or None if not found
    """
    try:
        return (
            db.query(models.SyncMetadata)
            .filter(models.SyncMetadata.sync_type == SYNC_TYPE_CONNECTOR_CATALOG)
            .first()
        )
    except Exception:
        return None


def _save_sync_metadata(db: Session, file_hash: str, row_checksums: dict) -> None:
    """
    Save or update sync metadata after a successful sync.

    Args:
        db: SQLAlchemy database session
        file_hash: SHA256 hash of the synced Excel file
        row_checksums: Dict mapping connector_id -> row checksum
    """
    existing = _load_sync_metadata(db)
    if existing:
        existing.file_hash = file_hash
        existing.row_checksums = json.dumps(row_checksums)
        existing.last_synced_at = datetime.now(timezone.utc)
    else:
        record = models.SyncMetadata(
            id=str(uuid.uuid4()),
            sync_type=SYNC_TYPE_CONNECTOR_CATALOG,
            file_hash=file_hash,
            row_checksums=json.dumps(row_checksums),
            last_synced_at=datetime.now(timezone.utc),
        )
        db.add(record)


def process_connectors_bulk_optimized(connector_data: List[dict], db: Session) -> dict:
    connector_names = [c['name'].lower() for c in connector_data]
    # Defer blob columns to avoid transferring binary data over network from remote DB
    existing_connectors = db.query(models.ConnectorCatalog).options(
        defer(models.ConnectorCatalog.logo_blob),
        defer(models.ConnectorCatalog.guide_blob),
        defer(models.ConnectorCatalog.json_blob),
    ).filter(
        func.lower(models.ConnectorCatalog.name).in_(connector_names)
    ).all()
    
    existing_map = {conn.name.lower(): conn for conn in existing_connectors}
    
    new_connectors = []
    updated_connectors = []
    
    for connector in connector_data:
        name_key = connector['name'].lower()
        existing = existing_map.get(name_key)

        if existing:
            should_update = (
                getattr(existing, 'type') != connector.get('type')
                or getattr(existing, 'usecase') != connector.get('usecase')
                or getattr(existing, 'logo_url') != connector.get('logo_url')
            )
            if should_update:
                payload = {
                    'id': existing.id,
                    'type': connector['type'],
                    'usecase': connector.get('usecase'),
                    'logo_url': connector.get('logo_url'),
                    'version_name': connector.get('version_name', 'v1.0.0'),
                }
                # Only send logo_blob if logo_url is missing (fallback)
                # Skipping blob when logo_url exists avoids ~100KB/row network transfer
                if not connector.get('logo_url') and connector.get('logo_blob'):
                    payload['logo_blob'] = connector['logo_blob']
                    payload['logo_content_type'] = connector.get('logo_content_type')
                updated_connectors.append(payload)
        else:
            entry = {
                'id': str(uuid.uuid4()),
                'connector_id': connector['connector_id'],
                'name': connector['name'],
                'type': connector['type'],
                'usecase': connector.get('usecase'),
                'logo_url': connector.get('logo_url'),
                'version_name': 'v1.0.0',
            }
            # Only include logo_blob if logo_url is missing (fallback)
            # Skipping blob when logo_url exists avoids ~100KB/row network transfer
            if not connector.get('logo_url') and connector.get('logo_blob'):
                entry['logo_blob'] = connector['logo_blob']
                entry['logo_content_type'] = connector.get('logo_content_type')
            new_connectors.append(entry)
    
    created = 0
    updated = 0
    
    if new_connectors:
        db.bulk_insert_mappings(models.ConnectorCatalog, new_connectors)
        created = len(new_connectors)
        log_info(logger, f"Created {created} connectors")
    
    if updated_connectors:
        db.bulk_update_mappings(models.ConnectorCatalog, updated_connectors)
        updated = len(updated_connectors)
        log_info(logger, f"Updated {updated} connectors")
    
    if new_connectors or updated_connectors:
        _propagate_to_snapshots_bulk(connector_data, db)
    
    return {"created": created, "updated": updated, "failed": 0}


def _propagate_to_snapshots_bulk(connector_data: List[dict], db: Session):
    connector_snapshots_by_key: dict[str, list[models.Connector]] = {}
    request_snapshots_by_key: dict[str, list[models.ConnectorRequest]] = {}

    # Only load necessary columns to reduce network transfer
    from sqlalchemy.orm import load_only
    connector_snapshots = db.query(models.Connector).options(
        load_only(
            models.Connector.id,
            models.Connector.name,
            models.Connector.tenant_id,
            models.Connector.update_available
        )
    ).all()

    # Only load necessary columns, defer the large blob column
    request_snapshots = db.query(models.ConnectorRequest).options(
        load_only(
            models.ConnectorRequest.id,
            models.ConnectorRequest.connector_id,
            models.ConnectorRequest.connector_name,
            models.ConnectorRequest.connector_type,
            models.ConnectorRequest.logo_url,
            models.ConnectorRequest.version_name
        )
    ).all()
    
    for connector in connector_snapshots:
        key = _normalize_connector_key(connector.name)
        if key:
            connector_snapshots_by_key.setdefault(key, []).append(connector)
    
    for req in request_snapshots:
        for key in {
            _normalize_connector_key(req.connector_id),
            _normalize_connector_key(req.connector_name),
        }:
            if key:
                request_snapshots_by_key.setdefault(key, []).append(req)
    
    for connector in connector_data:
        snapshot_keys = {
            _normalize_connector_key(connector['connector_id']),
            _normalize_connector_key(connector['name']),
        }
        
        for k in snapshot_keys:
            for conn in connector_snapshots_by_key.get(k, []):
                conn.update_available = True
            
            for req in request_snapshots_by_key.get(k, []):
                req.connector_name = connector['name']
                req.connector_type = connector['type']
                req.logo_url = connector.get('logo_url')
                req.version_name = connector.get('version_name', 'v1.0.0')


def sync_connector_catalog_optimized(workbook_path: Path | None = None, force: bool = False) -> dict:
    """
    Sync connector catalog with incremental change detection.

    Steps:
    1. Compute SHA256 hash of Excel file — skip entirely if unchanged (file hash match).
    2. Parse Excel and compute per-row checksums — skip unchanged rows.
    3. Download logos only for changed/new rows.
    4. Bulk insert/update only changed rows.
    5. Save updated sync metadata to DB for next run.

    Args:
        workbook_path: Path to Excel workbook (defaults to docs/connector_catalog.xlsx)
        force: If True, skip hash/checksum checks and process all rows

    Returns:
        Dict with sync results
    """
    start_time = time.time()
    resolved_path = workbook_path or DEFAULT_WORKBOOK_PATH

    db = SessionLocal()
    try:
        # --- Step 1: File hash check — skip if Excel unchanged ---
        current_file_hash = None
        prev_row_checksums: dict = {}

        if not force and resolved_path.exists():
            try:
                current_file_hash = _compute_file_hash(resolved_path)
                sync_meta = _load_sync_metadata(db)
                if sync_meta and sync_meta.file_hash == current_file_hash:
                    duration = time.time() - start_time
                    log_info(logger, f"Excel file unchanged (hash match). Skipping sync in {duration:.2f}s")
                    return {
                        "success": True,
                        "message": "Skipped — Excel file unchanged since last sync",
                        "created": 0,
                        "updated": 0,
                        "failed": 0,
                        "skipped": True,
                        "duration_seconds": round(duration, 2),
                    }
                if sync_meta and sync_meta.row_checksums:
                    prev_row_checksums = json.loads(sync_meta.row_checksums)
            except Exception as e:
                log_warning(logger, f"Could not compute file hash: {e}. Processing all rows.")

        # --- Step 2: Load and parse Excel ---
        log_info(logger, "Loading connector catalog...")
        excel_data = asyncio.run(
            load_connector_catalog_from_excel_async(workbook_path=workbook_path)
        )

        if not excel_data:
            return {"success": False, "message": "No data loaded from excel"}

        log_info(logger, f"Loaded {len(excel_data)} connectors")

        # --- Step 3: Row checksum filtering — only process changed/new rows ---
        if prev_row_checksums and not force:
            changed_rows = []
            skipped_count = 0
            for connector in excel_data:
                row_key = connector.get("connector_id", connector.get("name", ""))
                current_checksum = _compute_row_checksum(connector)
                if prev_row_checksums.get(row_key) == current_checksum:
                    skipped_count += 1
                else:
                    changed_rows.append(connector)
            log_info(logger, f"Change detection: {len(changed_rows)} changed, {skipped_count} unchanged (skipped)")
            rows_to_process = changed_rows if changed_rows else []
        else:
            rows_to_process = excel_data
            log_info(logger, f"Processing all {len(rows_to_process)} rows (no previous checksum data)")

        if not rows_to_process:
            duration = time.time() - start_time
            log_info(logger, f"No changed rows to sync. Done in {duration:.2f}s")
            return {
                "success": True,
                "message": "Skipped — no changed rows detected",
                "created": 0,
                "updated": 0,
                "failed": 0,
                "skipped": True,
                "duration_seconds": round(duration, 2),
            }

        # --- Step 4: Bulk insert/update changed rows ---
        log_info(logger, "Processing connectors...")
        result = process_connectors_bulk_optimized(rows_to_process, db)

        # --- Step 5: Save sync metadata ---
        if current_file_hash:
            new_checksums = {
                (c.get("connector_id") or c.get("name", "")): _compute_row_checksum(c)
                for c in excel_data
            }
            _save_sync_metadata(db, current_file_hash, new_checksums)

        db.commit()

        duration = time.time() - start_time
        log_info(logger, f"Sync completed in {duration:.2f}s")

        return {
            "success": True,
            "message": f"Optimized sync completed: {result['created']} created, {result['updated']} updated",
            "created": result['created'],
            "updated": result['updated'],
            "failed": result['failed'],
            "total": len(excel_data),
            "processed": len(rows_to_process),
            "skipped": len(excel_data) - len(rows_to_process),
            "duration_seconds": round(duration, 2),
            "optimizations_enabled": {
                "async_downloads": ENABLE_ASYNC_DOWNLOADS,
                "bulk_operations": ENABLE_BULK_OPERATIONS,
                "incremental_sync": not force,
            }
        }

    except Exception as exc:
        db.rollback()
        log_error(logger, "Sync failed", exc)
        return {"success": False, "message": f"Sync failed: {exc}"}
    finally:
        db.close()


def sync_connector_catalog(workbook_path: Path | None = None, force: bool = False) -> dict:
    """
    Entry point for connector catalog sync with incremental change detection.

    Args:
        workbook_path: Optional path to Excel workbook file
        force: If True, bypasses hash/checksum checks and processes all rows

    Returns:
        Dict with sync results
    """
    log_info(logger, "Starting connector catalog sync")
    return sync_connector_catalog_optimized(workbook_path, force=force)


def parse_args() -> argparse.Namespace:
    """Parse command line arguments for connector catalog sync."""
    parser = argparse.ArgumentParser(
        description="ConnectX Connector Catalog Sync Script",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python connector_catalog_sync.py                    # Run with default settings
  python connector_catalog_sync.py --workbook path.xlsx  # Use specific Excel file
  python connector_catalog_sync.py --verbose          # Enable detailed logging

Environment Variables:
  MAX_CONCURRENT_DOWNLOADS   Max concurrent downloads (default: 20)
        """
    )
    
    parser.add_argument(
        "--workbook",
        type=str,
        help="Path to Excel workbook file"
    )
    parser.add_argument(
        "--max-downloads",
        type=int,
        help=f"Maximum concurrent downloads (default: {MAX_CONCURRENT_DOWNLOADS})"
    )
    parser.add_argument(
        "--verbose", "-v",
        action="store_true",
        help="Enable verbose logging"
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Force full sync, bypassing file hash and row checksum checks"
    )

    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    
    log_level = "DEBUG" if args.verbose else "INFO"
    setup_central_logging(level=log_level)
    
    if args.max_downloads:
        MAX_CONCURRENT_DOWNLOADS = args.max_downloads
    
    workbook_path = Path(args.workbook) if args.workbook else None

    try:
        result = sync_connector_catalog(workbook_path=workbook_path, force=args.force)
        
        if result.get("success"):
            log_info(logger, f"Sync completed: {result['created']} created, {result['updated']} updated in {result['duration_seconds']}s")
            exit(0)
        else:
            log_error(logger, f"Sync failed: {result.get('message')}")
            exit(1)
        
    except KeyboardInterrupt:
        log_info(logger, "Interrupted by user")
        exit(130)
    except Exception as e:
        log_error(logger, "Unexpected error", e)
        exit(1)
