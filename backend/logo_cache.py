# Logo cache module to reduce database queries for logo data
import time
import logging
import base64
from collections import defaultdict
from typing import Optional
from sqlalchemy.orm import defer

logger = logging.getLogger(__name__)

# Global cache for logo data
# Structure: {cache_key: {"value": logo_data, "timestamp": expiry_time}}
logo_cache = defaultdict(dict)
CACHE_EXPIRY_TIME = 10800  # 3 hours (logos don't change frequently)

# Cache statistics for monitoring
cache_hits = 0
cache_misses = 0


def _get_cache_key(entity_type: str, entity_id: str) -> str:
    """Generate a cache key for an entity."""
    return f"{entity_type}:{entity_id}"


def get_cached_logo(entity_type: str, entity_id: str) -> Optional[str]:
    """
    Get cached logo data for an entity.

    Args:
        entity_type: Type of entity (e.g., 'system', 'connector')
        entity_id: ID of the entity

    Returns:
        Logo data (URL or base64 data URI) if cached and not expired, None otherwise
    """
    global cache_hits, cache_misses
    cache_key = _get_cache_key(entity_type, entity_id)
    current_time = time.time()

    if cache_key in logo_cache:
        cached_data = logo_cache[cache_key]
        if current_time < cached_data.get("timestamp", 0):
            cache_hits += 1
            # Only log cache hits in debug mode to reduce log noise
            if logger.isEnabledFor(logging.DEBUG):
                msg = f"CACHE HIT: {entity_type}:{entity_id} (Total hits: {cache_hits}, misses: {cache_misses})"
                logger.debug(msg)
            return cached_data.get("value")
        else:
            # Expired, remove from cache
            msg = f"CACHE EXPIRED: {entity_type}:{entity_id}"
            logger.info(msg)
            del logo_cache[cache_key]

    cache_misses += 1
    # Only log cache misses (these are the ones that matter for performance)
    msg = f"CACHE MISS: {entity_type}:{entity_id} (Total hits: {cache_hits}, misses: {cache_misses})"
    logger.info(msg)
    return None


def set_cached_logo(entity_type: str, entity_id: str, logo_data: str) -> None:
    """
    Cache logo data for an entity.

    Args:
        entity_type: Type of entity (e.g., 'system', 'connector')
        entity_id: ID of the entity
        logo_data: Logo data (URL or base64 data URI)
    """
    cache_key = _get_cache_key(entity_type, entity_id)
    logo_cache[cache_key] = {
        "value": logo_data,
        "timestamp": time.time() + CACHE_EXPIRY_TIME
    }
    # Only log when not pre-warming (pre-warming has its own logging)
    msg = f"CACHED: {entity_type}:{entity_id} (Cache size: {len(logo_cache)} entries)"
    logger.debug(msg)


def invalidate_logo_cache(entity_type: str, entity_id: str) -> None:
    """
    Invalidate cached logo data for an entity.
    
    Args:
        entity_type: Type of entity (e.g., 'system', 'connector')
        entity_id: ID of the entity
    """
    cache_key = _get_cache_key(entity_type, entity_id)
    if cache_key in logo_cache:
        del logo_cache[cache_key]
        msg = f"INVALIDATED: {entity_type}:{entity_id} (Cache size: {len(logo_cache)} entries)"
        logger.info(msg)


def clear_all_logo_cache() -> None:
    """Clear all cached logo data."""
    logo_cache.clear()
    msg = "CLEARED ALL: All logo cache entries cleared"
    logger.info(msg)


def cleanup_expired_entries() -> None:
    """Clean up expired cache entries."""
    current_time = time.time()
    expired_keys = [
        key for key, data in logo_cache.items()
        if current_time >= data.get("timestamp", 0)
    ]
    for key in expired_keys:
        del logo_cache[key]
    if expired_keys:
        msg = f"CLEANUP: Removed {len(expired_keys)} expired cache entries"
        logger.info(msg)


def get_cache_stats() -> dict:
    """
    Get cache statistics.
    
    Returns:
        Dictionary with cache statistics including hits, misses, and current size
    """
    global cache_hits, cache_misses
    total_requests = cache_hits + cache_misses
    hit_rate = (cache_hits / total_requests * 100) if total_requests > 0 else 0
    
    return {
        "cache_hits": cache_hits,
        "cache_misses": cache_misses,
        "total_requests": total_requests,
        "hit_rate_percent": round(hit_rate, 2),
        "cache_size": len(logo_cache),
        "cache_expiry_seconds": CACHE_EXPIRY_TIME
    }


def get_all_cached_data() -> dict:
    """
    Get all cached logo data with detailed information.
    
    Returns:
        Dictionary with all cached entries including entity types, IDs, logo data, and expiry info
    """
    current_time = time.time()
    result = {}
    
    for cache_key, cached_data in logo_cache.items():
        entity_type, entity_id = cache_key.split(":", 1) if ":" in cache_key else ("unknown", cache_key)
        result[cache_key] = {
            "entity_type": entity_type,
            "entity_id": entity_id,
            "logo_data": cached_data.get("value"),
            "expiry_timestamp": cached_data.get("timestamp"),
            "expires_in_seconds": max(0, cached_data.get("timestamp", 0) - current_time),
            "is_expired": current_time >= cached_data.get("timestamp", 0)
        }
    
    return result


def prewarm_logo_cache(db) -> dict:
    """
    Pre-warm the logo cache by loading all logos from the database on startup.
    
    This reduces database latency for the first user request when the database
    is hosted remotely.
    
    Args:
        db: SQLAlchemy database session
    
    Returns:
        Dictionary with pre-warming statistics (systems_loaded, connectors_loaded, total_loaded, time_taken)
    """
    start_time = time.time()
    stats = {
        "systems_loaded": 0,
        "connectors_loaded": 0,
        "catalog_loaded": 0,
        "total_loaded": 0,
        "time_taken": 0,
        "errors": []
    }
    
    try:
        # Import models here to avoid circular imports
        from models.system import System
        from models import Connector, ConnectorCatalog
        
        # Load all systems with logos
        # Fast path: load only text columns first (defer blob to avoid 150MB+ transfer)
        try:
            systems = db.query(System).options(
                defer(System.logo_blob)
            ).filter(
                (System.logo_url.isnot(None)) | (System.logo_blob.isnot(None))
            ).all()
            
            blob_needed_ids = []
            for system in systems:
                try:
                    # Use logo_url directly (already loaded, no extra DB query)
                    if system.logo_url:
                        set_cached_logo("system", str(system.id), system.logo_url)
                        stats["systems_loaded"] += 1
                        stats["total_loaded"] += 1
                    else:
                        # Collect IDs that need blob fallback
                        blob_needed_ids.append(system.id)
                except Exception as e:
                    logger.error(f"Failed to cache system {system.id}: {e}")
                    stats["errors"].append(f"System {system.id}: {str(e)}")
            
            # Batch-load blobs only for entries that need them
            if blob_needed_ids:
                blob_systems = db.query(System).filter(System.id.in_(blob_needed_ids)).all()
                for system in blob_systems:
                    try:
                        if system.logo_blob and system.logo_content_type:
                            b64_data = base64.b64encode(system.logo_blob).decode('utf-8')
                            content_type = system.logo_content_type
                            if content_type == 'application/octet-stream' and system.logo_blob.startswith(b'<svg'):
                                content_type = 'image/svg+xml'
                            logo_value = f"data:{content_type};base64,{b64_data}"
                            set_cached_logo("system", str(system.id), logo_value)
                            stats["systems_loaded"] += 1
                            stats["total_loaded"] += 1
                    except Exception as e:
                        logger.error(f"Failed to encode logo blob for system {system.id}: {e}")
                        stats["errors"].append(f"System {system.id}: {str(e)}")
            
            msg = f"[PREWARM] Loaded {stats['systems_loaded']} system logos"
            logger.info(msg)
        
        except Exception as e:
            error_msg = f"Failed to load system logos: {str(e)}"
            logger.error(error_msg)
            stats["errors"].append(error_msg)
        
        # Load all connectors with logos (Connector model only has logo_url, not logo_blob)
        try:
            connectors = db.query(Connector).filter(Connector.logo_url.isnot(None)).all()
            
            for connector in connectors:
                try:
                    logo_value = connector.logo_url
                    
                    # Cache if we have a logo
                    if logo_value:
                        set_cached_logo("connector", str(connector.id), logo_value)
                        stats["connectors_loaded"] += 1
                        stats["total_loaded"] += 1
                
                except Exception as e:
                    logger.error(f"Failed to cache connector {connector.id}: {e}")
                    stats["errors"].append(f"Connector {connector.id}: {str(e)}")
            
            msg = f"[PREWARM] Loaded {stats['connectors_loaded']} connector logos"
            logger.info(msg)
        
        except Exception as e:
            error_msg = f"Failed to load connector logos: {str(e)}"
            logger.error(error_msg)
            stats["errors"].append(error_msg)
        
        # Load all connector catalog entries with logos
        # Fast path: defer blobs, use logo_url directly
        try:
            catalog_entries = db.query(ConnectorCatalog).options(
                defer(ConnectorCatalog.logo_blob),
                defer(ConnectorCatalog.guide_blob),
                defer(ConnectorCatalog.json_blob),
            ).filter(
                (ConnectorCatalog.logo_url.isnot(None)) | (ConnectorCatalog.logo_blob.isnot(None))
            ).all()
            
            blob_needed_ids = []
            for entry in catalog_entries:
                try:
                    # Use logo_url directly (already loaded, no extra DB query)
                    if entry.logo_url:
                        set_cached_logo("connector", str(entry.id), entry.logo_url)
                        stats["catalog_loaded"] += 1
                        stats["total_loaded"] += 1
                    else:
                        blob_needed_ids.append(entry.id)
                except Exception as e:
                    logger.error(f"Failed to cache catalog entry {entry.id}: {e}")
                    stats["errors"].append(f"Catalog entry {entry.id}: {str(e)}")
            
            # Batch-load blobs only for entries that need them
            if blob_needed_ids:
                blob_entries = db.query(ConnectorCatalog).filter(
                    ConnectorCatalog.id.in_(blob_needed_ids)
                ).all()
                for entry in blob_entries:
                    try:
                        if entry.logo_blob and entry.logo_content_type:
                            b64_data = base64.b64encode(entry.logo_blob).decode('utf-8')
                            content_type = entry.logo_content_type
                            if content_type == 'application/octet-stream' and entry.logo_blob.startswith(b'<svg'):
                                content_type = 'image/svg+xml'
                            logo_value = f"data:{content_type};base64,{b64_data}"
                            set_cached_logo("connector", str(entry.id), logo_value)
                            stats["catalog_loaded"] += 1
                            stats["total_loaded"] += 1
                    except Exception as e:
                        logger.error(f"Failed to encode logo blob for catalog entry {entry.id}: {e}")
                        stats["errors"].append(f"Catalog entry {entry.id}: {str(e)}")
            
            msg = f"[PREWARM] Loaded {stats['catalog_loaded']} catalog entry logos"
            logger.info(msg)
        
        except Exception as e:
            error_msg = f"Failed to load catalog entry logos: {str(e)}"
            logger.error(error_msg)
            stats["errors"].append(error_msg)
        
        stats["time_taken"] = round(time.time() - start_time, 2)
        
        # Log summary
        summary_msg = (
            f"[PREWARM] Cache pre-warming complete: "
            f"{stats['total_loaded']} logos loaded in {stats['time_taken']}s "
            f"({stats['systems_loaded']} systems, {stats['connectors_loaded']} connectors, "
            f"{stats['catalog_loaded']} catalog entries)"
        )
        if stats["errors"]:
            summary_msg += f" | {len(stats['errors'])} errors"
        logger.info(summary_msg)
        
        return stats
    
    except Exception as e:
        error_msg = f"Fatal error during cache pre-warming: {str(e)}"
        logger.error(error_msg)
        stats["errors"].append(error_msg)
        stats["time_taken"] = round(time.time() - start_time, 2)
        return stats
