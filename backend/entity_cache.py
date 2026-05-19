# Entity cache module to reduce database queries for frequently accessed entities
import time
import logging
import json
from collections import defaultdict
from typing import Optional, Dict, Any
from datetime import datetime
from sqlalchemy.orm import defer

logger = logging.getLogger(__name__)

# Global cache for entity data
# Structure: {entity_type: {entity_id: {"value": entity_data, "timestamp": expiry_time}}}
entity_cache = defaultdict(dict)
CACHE_EXPIRY_TIME = 3600  # 1 hour (entities change less frequently than logos)

# Cache statistics for monitoring
cache_hits = 0
cache_misses = 0


def _get_cache_key(entity_type: str, entity_id: str) -> str:
    """Generate a cache key for an entity."""
    return f"{entity_type}:{entity_id}"


def _serialize_entity(entity) -> Dict[str, Any]:
    """
    Serialize an entity to a dictionary for caching.
    
    Args:
        entity: SQLAlchemy model instance
    
    Returns:
        Dictionary with entity data
    """
    if entity is None:
        return None
    
    # Get all column values
    data = {}
    for column in entity.__table__.columns:
        value = getattr(entity, column.name)
        
        # Handle datetime serialization
        if isinstance(value, datetime):
            data[column.name] = value.isoformat()
        # Handle binary data (skip for entity cache, too large)
        elif column.name.endswith('_blob'):
            data[column.name] = None
        else:
            data[column.name] = value
    
    return data


def get_cached_entity(entity_type: str, entity_id: str) -> Optional[Dict[str, Any]]:
    """
    Get cached entity data.
    
    Args:
        entity_type: Type of entity (e.g., 'tenant', 'connector_catalog', 'system')
        entity_id: ID of the entity
    
    Returns:
        Entity data dictionary if cached and not expired, None otherwise
    """
    global cache_hits, cache_misses
    cache_key = _get_cache_key(entity_type, entity_id)
    current_time = time.time()
    
    if cache_key in entity_cache:
        cached_data = entity_cache[cache_key]
        if current_time < cached_data.get("timestamp", 0):
            cache_hits += 1
            if entity_type == "tenant":
                msg = f"COMPANY CACHE HIT: {entity_type}:{entity_id} (Total hits: {cache_hits}, misses: {cache_misses})"
            elif entity_type == "connector_catalog":
                msg = f"CONNECTOR CACHE HIT: {entity_type}:{entity_id} (Total hits: {cache_hits}, misses: {cache_misses})"
            else:
                msg = f"ENTITY CACHE HIT: {entity_type}:{entity_id} (Total hits: {cache_hits}, misses: {cache_misses})"
            logger.debug(msg)
            return cached_data.get("value")
        else:
            # Expired, remove from cache
            if entity_type == "tenant":
                msg = f"COMPANY CACHE EXPIRED: {entity_type}:{entity_id}"
            elif entity_type == "connector_catalog":
                msg = f"CONNECTOR CACHE EXPIRED: {entity_type}:{entity_id}"
            else:
                msg = f"ENTITY CACHE EXPIRED: {entity_type}:{entity_id}"
            logger.debug(msg)
            del entity_cache[cache_key]
    
    cache_misses += 1
    if entity_type == "tenant":
        msg = f"COMPANY CACHE MISS: {entity_type}:{entity_id} - Reading from database (Total hits: {cache_hits}, misses: {cache_misses})"
    elif entity_type == "connector_catalog":
        msg = f"CONNECTOR CACHE MISS: {entity_type}:{entity_id} - Reading from database (Total hits: {cache_hits}, misses: {cache_misses})"
    else:
        msg = f"ENTITY CACHE MISS: {entity_type}:{entity_id} - Reading from database (Total hits: {cache_hits}, misses: {cache_misses})"
    logger.debug(msg)
    return None


def set_cached_entity(entity_type: str, entity_id: str, entity_data: Dict[str, Any]) -> None:
    """
    Cache entity data.
    
    Args:
        entity_type: Type of entity (e.g., 'tenant', 'connector_catalog', 'system')
        entity_id: ID of the entity
        entity_data: Entity data dictionary
    """
    cache_key = _get_cache_key(entity_type, entity_id)
    entity_cache[cache_key] = {
        "value": entity_data,
        "timestamp": time.time() + CACHE_EXPIRY_TIME
    }
    if entity_type == "tenant":
        msg = f"CACHED: COMPANY {entity_type}:{entity_id} (Cache size: {len(entity_cache)} entries)"
    elif entity_type == "connector_catalog":
        msg = f"CACHED: CONNECTOR {entity_type}:{entity_id} (Cache size: {len(entity_cache)} entries)"
    else:
        msg = f"CACHED: {entity_type}:{entity_id} (Cache size: {len(entity_cache)} entries)"
    logger.debug(msg)


def invalidate_entity_cache(entity_type: str, entity_id: str) -> None:
    """
    Invalidate cached entity data.
    
    Args:
        entity_type: Type of entity (e.g., 'tenant', 'connector_catalog', 'system')
        entity_id: ID of the entity
    """
    cache_key = _get_cache_key(entity_type, entity_id)
    if cache_key in entity_cache:
        del entity_cache[cache_key]
        if entity_type == "tenant":
            msg = f"INVALIDATED: COMPANY {entity_type}:{entity_id} (Cache size: {len(entity_cache)} entries)"
        elif entity_type == "connector_catalog":
            msg = f"INVALIDATED: CONNECTOR {entity_type}:{entity_id} (Cache size: {len(entity_cache)} entries)"
        else:
            msg = f"INVALIDATED: {entity_type}:{entity_id} (Cache size: {len(entity_cache)} entries)"
        logger.debug(msg)
    

def clear_all_entity_cache() -> None:
    """Clear all cached entity data."""
    entity_cache.clear()
    msg = "🧹 CLEARED ALL: All entity cache entries cleared"
    logger.debug(msg)


def cleanup_expired_entries() -> None:
    """Clean up expired cache entries."""
    current_time = time.time()
    expired_keys = [
        key for key, data in entity_cache.items()
        if current_time >= data.get("timestamp", 0)
    ]
    for key in expired_keys:
        del entity_cache[key]
    if expired_keys:
        msg = f"CLEANUP: Removed {len(expired_keys)} expired cache entries"
        logger.debug(msg)
    

def get_cache_stats() -> dict:
    """
    Get cache statistics.
    
    Returns:
        Dictionary with cache statistics including hits, misses, and current size
    """
    global cache_hits, cache_misses
    total_requests = cache_hits + cache_misses
    hit_rate = (cache_hits / total_requests * 100) if total_requests > 0 else 0
    
    # Count by entity type
    entity_type_counts = defaultdict(int)
    for cache_key in entity_cache.keys():
        entity_type = cache_key.split(":", 1)[0] if ":" in cache_key else "unknown"
        entity_type_counts[entity_type] += 1
    
    return {
        "cache_hits": cache_hits,
        "cache_misses": cache_misses,
        "total_requests": total_requests,
        "hit_rate_percent": round(hit_rate, 2),
        "cache_size": len(entity_cache),
        "cache_expiry_seconds": CACHE_EXPIRY_TIME,
        "entity_type_counts": dict(entity_type_counts)
    }


def get_all_cached_data() -> dict:
    """
    Get all cached entity data with detailed information.
    
    Returns:
        Dictionary with all cached entries including entity types, IDs, data, and expiry info
    """
    current_time = time.time()
    result = {}
    
    for cache_key, cached_data in entity_cache.items():
        entity_type, entity_id = cache_key.split(":", 1) if ":" in cache_key else ("unknown", cache_key)
        result[cache_key] = {
            "entity_type": entity_type,
            "entity_id": entity_id,
            "entity_data": cached_data.get("value"),
            "expiry_timestamp": cached_data.get("timestamp"),
            "expires_in_seconds": max(0, cached_data.get("timestamp", 0) - current_time),
            "is_expired": current_time >= cached_data.get("timestamp", 0)
        }
    
    return result


def prewarm_entity_cache(db) -> dict:
    """
    Pre-warm the entity cache by loading all entities from the database on startup.
    
    This reduces database latency for the first user request when the database
    is hosted remotely.
    
    Args:
        db: SQLAlchemy database session
    
    Returns:
        Dictionary with pre-warming statistics
    """
    start_time = time.time()
    stats = {
        "tenants_loaded": 0,
        "connector_catalog_loaded": 0,
        "systems_loaded": 0,
        "total_loaded": 0,
        "time_taken": 0,
        "errors": []
    }
    
    try:
        # Import models here to avoid circular imports
        from models.tenant import Tenant
        from models.connector import ConnectorCatalog
        from models.system import System
        
        # Load all tenants
        try:
            tenants = db.query(Tenant).all()
            
            for tenant in tenants:
                try:
                    tenant_data = _serialize_entity(tenant)
                    if tenant_data:
                        set_cached_entity("tenant", str(tenant.id), tenant_data)
                        stats["tenants_loaded"] += 1
                        stats["total_loaded"] += 1
                
                except Exception as e:
                    logger.error(f"Failed to cache tenant {tenant.id}: {e}")
                    stats["errors"].append(f"Tenant {tenant.id}: {str(e)}")
            
            msg = f"[PREWARM] Loaded {stats['tenants_loaded']} companies (tenants)"
            logger.info(msg)
                
        except Exception as e:
            error_msg = f"Failed to load tenants: {str(e)}"
            logger.error(error_msg)
            stats["errors"].append(error_msg)
        
        # Load all connector catalog entries
        try:
            catalog_entries = db.query(ConnectorCatalog).options(
                defer(ConnectorCatalog.logo_blob),
                defer(ConnectorCatalog.guide_blob),
                defer(ConnectorCatalog.json_blob),
            ).all()
            
            for entry in catalog_entries:
                try:
                    entry_data = _serialize_entity(entry)
                    if entry_data:
                        set_cached_entity("connector_catalog", str(entry.id), entry_data)
                        stats["connector_catalog_loaded"] += 1
                        stats["total_loaded"] += 1
                
                except Exception as e:
                    logger.error(f"Failed to cache connector catalog entry {entry.id}: {e}")
                    stats["errors"].append(f"ConnectorCatalog {entry.id}: {str(e)}")
            
            msg = f"[PREWARM] Loaded {stats['connector_catalog_loaded']} connectors"
            logger.info(msg)
                
        except Exception as e:
            error_msg = f"Failed to load connector catalog entries: {str(e)}"
            logger.error(error_msg)
            stats["errors"].append(error_msg)
        
        # Load all systems (labs)
        try:
            systems = db.query(System).options(defer(System.logo_blob)).all()
            
            for system in systems:
                try:
                    system_data = _serialize_entity(system)
                    if system_data:
                        set_cached_entity("system", str(system.id), system_data)
                        stats["systems_loaded"] += 1
                        stats["total_loaded"] += 1
                
                except Exception as e:
                    logger.error(f"Failed to cache system {system.id}: {e}")
                    stats["errors"].append(f"System {system.id}: {str(e)}")
            
            msg = f"[PREWARM] Loaded {stats['systems_loaded']} systems (labs)"
            logger.info(msg)
                
        except Exception as e:
            error_msg = f"Failed to load systems: {str(e)}"
            logger.error(error_msg)
            stats["errors"].append(error_msg)
        
        stats["time_taken"] = round(time.time() - start_time, 2)
        
        # Log summary
        summary_msg = (
            f"[PREWARM] Entity cache pre-warming complete: "
            f"{stats['total_loaded']} entities loaded in {stats['time_taken']}s "
            f"({stats['tenants_loaded']} companies, {stats['connector_catalog_loaded']} connectors, "
            f"{stats['systems_loaded']} systems)"
        )
        if stats["errors"]:
            summary_msg += f" | {len(stats['errors'])} errors"
        logger.info(summary_msg)
        
        return stats
    
    except Exception as e:
        error_msg = f"Fatal error during entity cache pre-warming: {str(e)}"
        logger.error(error_msg)
        stats["errors"].append(error_msg)
        stats["time_taken"] = round(time.time() - start_time, 2)
        return stats


# Convenience functions for getting entities with cache support

def get_tenant_with_cache(db, tenant_id: str) -> Optional[Dict[str, Any]]:
    """
    Get tenant data with cache support.
    
    Args:
        db: Database session
        tenant_id: Tenant ID
    
    Returns:
        Tenant data dictionary or None
    """
    from models.tenant import Tenant
    
    # Check cache first
    cached = get_cached_entity("tenant", tenant_id)
    if cached:
        return cached
    
    # Cache miss - query database
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if tenant:
        tenant_data = _serialize_entity(tenant)
        set_cached_entity("tenant", tenant_id, tenant_data)
        return tenant_data
    
    return None


def get_connector_catalog_with_cache(db, catalog_id: str) -> Optional[Dict[str, Any]]:
    """
    Get connector catalog entry with cache support.
    
    Args:
        db: Database session
        catalog_id: Connector catalog ID
    
    Returns:
        Connector catalog data dictionary or None
    """
    from models.connector import ConnectorCatalog
    
    # Check cache first
    cached = get_cached_entity("connector_catalog", catalog_id)
    if cached:
        return cached
    
    # Cache miss - query database
    catalog = db.query(ConnectorCatalog).filter(ConnectorCatalog.id == catalog_id).first()
    if catalog:
        catalog_data = _serialize_entity(catalog)
        set_cached_entity("connector_catalog", catalog_id, catalog_data)
        return catalog_data
    
    return None


def get_system_with_cache(db, system_id: str) -> Optional[Dict[str, Any]]:
    """
    Get system (lab) data with cache support.
    
    Args:
        db: Database session
        system_id: System ID
    
    Returns:
        System data dictionary or None
    """
    from models.system import System
    
    # Check cache first
    cached = get_cached_entity("system", system_id)
    if cached:
        return cached
    
    # Cache miss - query database
    system = db.query(System).filter(System.id == system_id).first()
    if system:
        system_data = _serialize_entity(system)
        set_cached_entity("system", system_id, system_data)
        return system_data
    
    return None


def invalidate_tenant_cache(tenant_id: str) -> None:
    """Invalidate tenant cache entry."""
    invalidate_entity_cache("tenant", tenant_id)


def invalidate_connector_catalog_cache(catalog_id: str) -> None:
    """Invalidate connector catalog cache entry."""
    invalidate_entity_cache("connector_catalog", catalog_id)


def invalidate_system_cache(system_id: str) -> None:
    """Invalidate system cache entry."""
    invalidate_entity_cache("system", system_id)
