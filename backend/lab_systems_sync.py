#!/usr/bin/env python3

import argparse
import asyncio
import base64
import hashlib
import json
import logging
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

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

# Configuration
MAX_CONCURRENT_DOWNLOADS = int(os.getenv("MAX_CONCURRENT_DOWNLOADS", "50"))
DEFAULT_WORKBOOK_PATH = Path(__file__).resolve().parent / "docs" / "CyberSecurity_Systems_Final.xlsx"
ENABLE_ASYNC_DOWNLOADS = os.getenv("ENABLE_ASYNC_DOWNLOADS", "true").lower() == "true"
ENABLE_BULK_OPERATIONS = os.getenv("ENABLE_BULK_OPERATIONS", "true").lower() == "true"


def _short_preview(value: str | None, limit: int = 140) -> str:
    """Create a short preview of text values."""
    text = str(value or "")
    if len(text) <= limit:
        return text
    return f"{text[:limit]}...({len(text)} chars)"


class AsyncAssetDownloader:
    """Async asset downloader with retry logic and rate limiting."""
    
    def __init__(self, max_concurrent: int = MAX_CONCURRENT_DOWNLOADS):
        self.semaphore = asyncio.Semaphore(max_concurrent)
        self.session = None
    
    async def __aenter__(self):
        self.session = aiohttp.ClientSession(
            timeout=aiohttp.ClientTimeout(total=15),
            connector=aiohttp.TCPConnector(
                limit=200,
                limit_per_host=30,
                ttl_dns_cache=300
            ),
            headers={
                "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
                "Accept": "image/*,*/*;q=0.8",
            },
        )
        return self
    
    async def __aexit__(self, exc_type, exc_val, exc_tb):
        if self.session:
            await self.session.close()
    
    async def download_asset(self, url: str, asset_name: str) -> Optional[dict[str, str | None]]:
        """Download a single asset with retry logic and fallback."""
        if not url or not str(url).strip().startswith("http"):
            return None
        
        async with self.semaphore:
            # Convert Google Drive URLs to direct download
            url = self._convert_google_drive_url(url)
            
            # Try primary URL first
            for attempt in range(3):
                try:
                    async with self.session.get(url, allow_redirects=True) as response:
                        response.raise_for_status()
                        content_type = str(response.headers.get("content-type") or "").split(";")[0].strip().lower()
                        content = await response.read()
                        
                        # Skip HTML responses (error pages, Drive interstitials)
                        if "text/html" in content_type:
                            # if attempt == 2:
                                break
                            # await asyncio.sleep(0.5 ** attempt)
                            # continue
                        
                        if not content:
                            if attempt == 2:
                                break
                            # await asyncio.sleep(2 ** attempt)
                            # continue
                        
                        # Detect actual content type from content if needed
                        if not content_type.startswith("image/"):
                            if content.startswith(b'\x89PNG'):
                                content_type = "image/png"
                            elif content.startswith(b'\xff\xd8'):
                                content_type = "image/jpeg"
                            elif content.startswith(b'GIF'):
                                content_type = "image/gif"
                            elif content.startswith(b'<svg') or b'svg' in content[:100].lower():
                                content_type = "image/svg+xml"
                            elif content:  # Assume PNG if we have content but can't determine type
                                content_type = "image/png"
                            else:
                                continue
                        
                        # Create data URI
                        data_uri = format_logo_data(content, content_type)
                        
                        return {
                            "content": content,
                            "content_type": content_type,
                            "data_uri": data_uri,
                            "size_bytes": len(content),
                        }
                
                except Exception as e:
                    log_warning(logger, f"Failed to download {asset_name} from {url} (attempt {attempt + 1}): {e}")
                    if attempt == 2:
                        break
                    await asyncio.sleep(2 ** attempt)
            
            # Try fallback URL if primary failed
            fallback_url = _get_favicon_fallback_url(asset_name)
            if fallback_url:
                try:
                    async with self.session.get(fallback_url, allow_redirects=True) as response:
                        response.raise_for_status()
                        content_type = str(response.headers.get("content-type") or "").split(";")[0].strip().lower()
                        content = await response.read()
                        
                        if content and not content_type.startswith("text/html"):
                            # Create data URI
                            data_uri = format_logo_data(content, content_type)
                            
                            return {
                                "content": content,
                                "content_type": content_type,
                                "data_uri": data_uri,
                                "size_bytes": len(content),
                            }
                except Exception:
                    pass  # Silently fail fallback
            
        return None
    
    def _convert_google_drive_url(self, url: str) -> str:
        """Convert Google Drive share URL to direct download URL."""
        if not url:
            return url
        
        # Convert Google Drive file URLs to direct download URLs
        if 'drive.google.com/file' in url:
            file_id_match = re.search(r'/d/([a-zA-Z0-9_-]+)', url)
            if file_id_match:
                file_id = file_id_match.group(1)
                return f'https://drive.google.com/uc?export=download&id={file_id}'
        
        return url


def _parse_endpoints(raw_text: str) -> Optional[str]:
    """Parse raw endpoint text from Excel into JSON array."""
    if not raw_text or not raw_text.strip():
        return None
    
    endpoints = []
    # Split by "Endpoint Name:" to separate multiple endpoint blocks
    blocks = re.split(r'(?=Endpoint Name:)', raw_text.strip(), flags=re.IGNORECASE)
    
    for block in blocks:
        block = block.strip()
        if not block:
            continue
        
        endpoint = {}
        for line in block.split('\n'):
            line = line.strip()
            if not line or ':' not in line:
                continue
            key, value = line.split(':', 1)
            key = key.strip().lower()
            value = value.strip()
            
            if 'endpoint name' in key:
                endpoint['name'] = value
            elif key == 'method':
                endpoint['method'] = value.upper()
            elif key == 'endpoint' and 'name' not in key:
                endpoint['path'] = value
        
        if 'path' in endpoint and endpoint['path']:
            endpoint.setdefault('method', 'GET')
            endpoint.setdefault('name', f"{endpoint['method']} {endpoint['path']}")
            endpoints.append(endpoint)
    
    return json.dumps(endpoints) if endpoints else None


def _compute_file_hash(file_path: Path) -> str:
    """Compute SHA256 hash of file for change detection."""
    hash_sha256 = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(4096), b""):
            hash_sha256.update(chunk)
    return hash_sha256.hexdigest()


def _compute_row_checksum(row_data: dict) -> str:
    """Compute checksum of row data for change detection."""
    # Include all relevant fields in checksum
    relevant_fields = {
        "name": row_data.get("name"),
        "category": row_data.get("category"),
        "url_endpoints": row_data.get("url_endpoints"),
        "logo_url": row_data.get("logo_url"),
    }
    checksum_str = json.dumps(relevant_fields, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(checksum_str.encode()).hexdigest()


def _resolve_workbook_path(workbook_path: Path | None = None) -> Path | None:
    """Resolve the workbook path from various sources."""
    # Check explicit path first
    if workbook_path and workbook_path.exists():
        return workbook_path
    
    # Check environment variable
    env_path = os.getenv("LAB_SYSTEMS_EXCEL_PATH")
    if env_path:
        env_file = Path(env_path)
        if env_file.exists():
            return env_file
    
    # Check default path
    if DEFAULT_WORKBOOK_PATH.exists():
        return DEFAULT_WORKBOOK_PATH
    
    return None


def _extract_url_from_cell(cell) -> Optional[str]:
    """Extract URL from Excel cell, handling hyperlinks and plain text."""
    if cell is None:
        return None

    # Handle hyperlinks
    hyperlink = getattr(cell, "hyperlink", None)
    target = getattr(hyperlink, "target", None) if hyperlink else None
    if target:
        value = str(target).strip()
        if value:
            return value

    # Handle plain text
    raw = cell.value
    if raw is None:
        return None

    text = str(raw).strip()
    if text.startswith("http://") or text.startswith("https://"):
        return text

    # Handle Excel HYPERLINK formula
    formula_match = re.search(r'HYPERLINK\("([^"]+)"', text, re.IGNORECASE)
    if formula_match:
        return formula_match.group(1).strip() or None

    return None


def _get_favicon_fallback_url(name: str) -> Optional[str]:
    """Get favicon URL as fallback for a system name."""
    # Strip common words to get a clean slug
    clean = re.sub(
        r'\s*\(.*?\)\s*|\b(security|platform|cloud|enterprise|edr|siem|xdr|'
        r'management|protect|endpoint|service|threat|intelligence|center|network|'
        r'detection|response|analyzer|solutions|systems|software|gateway|server)\b',
        ' ', name, flags=re.IGNORECASE
    ).strip()
    slug = re.sub(r'[^a-z0-9]', '', clean.lower())
    if len(slug) < 3:
        return None
    return f"https://icons.duckduckgo.com/ip3/{slug}.com.ico"


async def load_lab_systems_from_excel_async(workbook_path: Path | None = None) -> List[dict]:
    """Load lab systems from Excel workbook asynchronously."""
    resolved_path = _resolve_workbook_path(workbook_path=workbook_path)
    if not resolved_path:
        log_warning(logger, f"Workbook not found. Place Excel at {DEFAULT_WORKBOOK_PATH} or set LAB_SYSTEMS_EXCEL_PATH")
        return []
    
    log_info(logger, f"Loading lab systems from {resolved_path.name}")
    
    try:
        wb = openpyxl.load_workbook(resolved_path, data_only=True, read_only=True)
    except Exception as e:
        log_error(logger, f"Failed to load Excel workbook: {e}")
        return []

    # Find the correct sheet
    ws = None
    for preferred in ["530 System Names", "15 Products Responses", "Systems", "Lab Systems", "Template"]:
        if preferred in wb.sheetnames:
            ws = wb[preferred]
            break
    if ws is None:
        ws = wb[wb.sheetnames[0]]
    
    log_info(logger, f"Using sheet: {ws.title}")

    # Read header row
    header_row = next(ws.iter_rows(min_row=1, max_row=1, values_only=True), None)
    headers = [str(h or "").strip() for h in (header_row or [])]
    log_info(logger, f"Excel headers: {headers}")

    # Map header → column index
    name_idx = None
    category_idx = None
    logo_idx = None
    desc_idx = None
    url_endpoints_idx = None

    for i, h in enumerate(headers):
        if h and ("System Name" in str(h) or "name" in str(h).lower()):
            name_idx = i
        elif h and ("categor" in str(h).lower() or "type" in str(h).lower()):
            category_idx = i
        elif h and ("Logo" in str(h)):
            logo_idx = i
        elif h in ("description", "desc"):
            desc_idx = i
        elif h in ("url endpoints", "url_endpoints", "endpoints", "endpoint urls", "api endpoints"):
            url_endpoints_idx = i
    
    # If url_endpoints not found by header, check if column D exists (common Excel layout)
    if url_endpoints_idx is None and len(headers) >= 4:
        url_endpoints_idx = 3  # Column D (0-indexed)

    if name_idx is None:
        log_error(logger, f"Could not find name column in headers: {headers}")
        return []

    # Parse data rows - group multiple endpoint rows under same system
    systems = {}
    current_system = None
    
    for row_cells in ws.iter_rows(min_row=2, values_only=False):
        cells = list(row_cells) if row_cells else []
        if name_idx >= len(cells):
            continue
            
        raw_name = cells[name_idx].value if cells[name_idx] is not None else None
        name = str(raw_name or "").strip()
        
        # If we have a system name, start a new system
        if name and name.lower() not in ("system name", "name"):
            current_system = {
                "name": name,
                "category": "",
                "url_endpoints_list": [],
                "logo_url": "",
                "description": "",
            }
            systems[name] = current_system
        
        # Only process if we have a current system
        if not current_system:
            continue
        
        # Extract category (only for the first row of the system)
        if not current_system["category"] and category_idx is not None and category_idx < len(cells):
            current_system["category"] = str(cells[category_idx].value or "").strip()
        
        # Extract URL endpoints (accumulate multiple endpoints)
        if url_endpoints_idx is not None and url_endpoints_idx < len(cells):
            endpoint_text = str(cells[url_endpoints_idx].value or "").strip()
            if endpoint_text:
                current_system["url_endpoints_list"].append(endpoint_text)
        
        # Extract logo URL (only for the first row of the system)
        if not current_system["logo_url"] and logo_idx is not None and logo_idx < len(cells):
            current_system["logo_url"] = _extract_url_from_cell(cells[logo_idx]) or ""
        
        # Extract description (only for the first row of the system)
        if not current_system["description"] and desc_idx is not None and desc_idx < len(cells):
            current_system["description"] = str(cells[desc_idx].value or "").strip()
    
    # Convert accumulated data to final format
    final_systems = []
    for name, system_data in systems.items():
        # Combine all endpoint texts and parse them
        combined_endpoints = "\n\n".join(system_data["url_endpoints_list"])
        
        final_systems.append({
            "name": system_data["name"],
            "category": system_data["category"],
            "url_endpoints": _parse_endpoints(combined_endpoints),
            "logo_url": system_data["logo_url"],
            "description": system_data["description"],
        })
        
    log_info(logger, f"Loaded {len(final_systems)} systems from {resolved_path.name}")
    return final_systems


def _load_sync_metadata(db: Session) -> Optional[models.SyncMetadata]:
    """Load sync metadata from database."""
    return db.query(models.SyncMetadata).filter(models.SyncMetadata.sync_type == "lab_systems").first()


def _save_sync_metadata(db: Session, file_hash: str, row_checksums: Dict[str, str]) -> models.SyncMetadata:
    """Save sync metadata to database."""
    import uuid
    
    # Update existing metadata or create new
    metadata = _load_sync_metadata(db)
    if metadata:
        metadata.file_hash = file_hash
        metadata.row_checksums = json.dumps(row_checksums)
        metadata.last_synced_at = datetime.now(timezone.utc)
        metadata.updated_at = datetime.now(timezone.utc)
    else:
        metadata = models.SyncMetadata(
            id=str(uuid.uuid4()),  # Generate UUID for primary key
            sync_type="lab_systems",
            file_hash=file_hash,
            row_checksums=json.dumps(row_checksums),
            last_synced_at=datetime.now(timezone.utc),
            created_at=datetime.now(timezone.utc),
            updated_at=datetime.now(timezone.utc),
        )
        db.add(metadata)
    db.commit()
    return metadata


def sync_lab_systems_optimized(workbook_path: Path | None = None, force: bool = False) -> dict:
    """
    Sync lab systems with incremental change detection.

    Steps:
    1. Compute SHA256 hash of Excel file — skip entirely if unchanged (file hash match).
    2. Parse Excel and compute per-row checksums — skip unchanged rows.
    3. Download logos only for changed/new rows.
    4. Bulk insert/update only changed rows.
    5. Save updated sync metadata to DB for next run.

    Args:
        workbook_path: Path to Excel workbook (defaults to docs/CyberSecurity_Systems_Final.xlsx)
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
        log_info(logger, "Loading lab systems...")
        excel_data = asyncio.run(
            load_lab_systems_from_excel_async(workbook_path=workbook_path)
        )

        if not excel_data:
            log_error(logger, "No lab systems data loaded from Excel")
            return {
                "success": False,
                "message": "Failed to load lab systems from Excel",
                "created": 0,
                "updated": 0,
                "failed": 0,
                "duration_seconds": round(time.time() - start_time, 2),
            }

        # --- Step 3: Filter changed rows ---
        changed_rows = []
        skipped_unchanged = 0
        
        for row in excel_data:
            row_checksum = _compute_row_checksum(row)
            row_key = f"{row['name']}_{row.get('category', '')}"
            
            if prev_row_checksums and row_key in prev_row_checksums:
                if prev_row_checksums[row_key] == row_checksum:
                    skipped_unchanged += 1
                    continue
            
            changed_rows.append({
                **row,
                "_row_checksum": row_checksum,
                "_row_key": row_key,
            })

        log_info(logger, f"Change detection: {len(changed_rows)} changed, {skipped_unchanged} unchanged (skipped)")

        if not changed_rows:
            duration = time.time() - start_time
            log_info(logger, f"No changed rows to sync. Done in {duration:.2f}s")
            return {
                "success": True,
                "message": "No changes detected",
                "created": 0,
                "updated": 0,
                "failed": 0,
                "skipped": True,
                "duration_seconds": round(duration, 2),
            }

        # --- Step 4: Download logos for changed rows ---
        logo_downloads = {}
        logo_urls_to_download = {}

        # Collect logo URLs from changed rows
        for row in changed_rows:
            if row.get("logo_url") and row["logo_url"].startswith("http"):
                logo_urls_to_download[row["name"]] = row["logo_url"]

        # Download logos asynchronously
        if logo_urls_to_download and ENABLE_ASYNC_DOWNLOADS:
            log_info(logger, f"Downloading {len(logo_urls_to_download)} logos...")
            logo_start = time.time()
            
            async def download_batch():
                async with AsyncAssetDownloader() as downloader:
                    tasks = [
                        downloader.download_asset(url, name)
                        for name, url in logo_urls_to_download.items()
                    ]
                    results = await asyncio.gather(*tasks, return_exceptions=True)
                    
                    for i, (name, url) in enumerate(logo_urls_to_download.items()):
                        result = results[i]
                        if isinstance(result, Exception):
                            log_warning(logger, f"Logo download failed for {name}: {result}")
                        elif result:
                            logo_downloads[name] = result
            
            asyncio.run(download_batch())
            logo_time = time.time() - logo_start
            log_info(logger, f"Downloaded {len(logo_downloads)} logos in {logo_time:.2f}s")

        # --- Step 5: Process database operations ---
        created = 0
        updated = 0
        failed = 0

        for row in changed_rows:
            try:
                # Check if system exists
                existing = db.query(models.System).filter(
                    models.System.name == row["name"]
                ).first()

                logo_blob = None
                logo_content_type = None
                logo_url = None

                # Use downloaded logo if available
                if row["name"] in logo_downloads:
                    logo_data = logo_downloads[row["name"]]
                    logo_blob = logo_data["content"]
                    logo_content_type = logo_data["content_type"]
                    logo_url = logo_data["data_uri"]
                elif existing and existing.logo_blob:
                    # Keep existing logo if no new download
                    logo_blob = existing.logo_blob
                    logo_content_type = existing.logo_content_type
                    logo_url = existing.logo_url

                if existing:
                    # Update existing system
                    existing.category = row.get("category", existing.category)
                    existing.url_endpoints = row.get("url_endpoints", existing.url_endpoints)
                    existing.description = row.get("description", existing.description)
                    existing.logo_blob = logo_blob
                    existing.logo_content_type = logo_content_type
                    existing.logo_url = logo_url
                    existing.updated_at = datetime.now(timezone.utc)
                    updated += 1
                else:
                    # Create new system
                    new_system = models.System(
                        name=row["name"],
                        category=row.get("category"),
                        url_endpoints=row.get("url_endpoints"),
                        description=row.get("description"),
                        logo_blob=logo_blob,
                        logo_content_type=logo_content_type,
                        logo_url=logo_url,
                        created_at=datetime.now(timezone.utc),
                        updated_at=datetime.now(timezone.utc),
                    )
                    db.add(new_system)
                    created += 1

            except Exception as e:
                log_error(logger, f"Failed to process system {row.get('name', 'unknown')}: {e}")
                failed += 1

        # --- Step 6: Commit and save metadata ---
        db.commit()

        # Save sync metadata
        new_row_checksums = prev_row_checksums.copy()
        for row in changed_rows:
            new_row_checksums[row["_row_key"]] = row["_row_checksum"]
        
        _save_sync_metadata(db, current_file_hash or "", new_row_checksums)

        duration = time.time() - start_time
        log_info(logger, f"Sync completed: {created} created, {updated} updated, {failed} failed in {duration:.2f}s")

        return {
            "success": True,
            "message": "Sync completed successfully",
            "created": created,
            "updated": updated,
            "failed": failed,
            "duration_seconds": round(duration, 2),
        }

    except Exception as e:
        log_error(logger, f"Sync failed: {e}")
        db.rollback()
        return {
            "success": False,
            "message": str(e),
            "created": 0,
            "updated": 0,
            "failed": 0,
            "duration_seconds": round(time.time() - start_time, 2),
        }
    finally:
        db.close()


def sync_lab_systems(workbook_path: Path | None = None, force: bool = False) -> dict:
    """
    Entry point for lab systems sync with incremental change detection.

    Args:
        workbook_path: Optional path to Excel workbook file
        force: If True, bypasses hash/checksum checks and processes all rows

    Returns:
        Dict with sync results
    """
    log_info(logger, "Starting lab systems sync")
    return sync_lab_systems_optimized(workbook_path, force=force)


def parse_args() -> argparse.Namespace:
    """Parse command line arguments for lab systems sync."""
    parser = argparse.ArgumentParser(
        description="ConnectX Lab Systems Sync Script",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python lab_systems_sync.py                    # Run with default settings
  python lab_systems_sync.py --workbook path.xlsx  # Use specific Excel file
  python lab_systems_sync.py --verbose          # Enable detailed logging
  python lab_systems_sync.py --force             # Force full sync

Environment Variables:
  LAB_SYSTEMS_EXCEL_PATH    Path to Excel workbook file
  MAX_CONCURRENT_DOWNLOADS  Max concurrent downloads (default: 15)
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
        result = sync_lab_systems(workbook_path=workbook_path, force=args.force)
        
        if result.get("success"):
            log_info(logger, f"Sync completed: {result['created']} created, {result['updated']} updated in {result['duration_seconds']}s")
            exit(0)
        else:
            log_error(logger, f"Sync failed: {result.get('message')}")
            exit(1)
    except KeyboardInterrupt:
        log_info(logger, "Sync interrupted by user")
        exit(130)
    except Exception as e:
        log_error(logger, f"Unexpected error: {e}")
        exit(1)


