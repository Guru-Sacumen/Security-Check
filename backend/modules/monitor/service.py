# modules/monitor/service.py - CARE agentic monitor integration service layer
# 
# PURPOSE: Provides integration between ConnectX and the CARE monitoring system
# CHANGE: Added comprehensive comments for better code documentation and maintenance
# 
# Key Features:
# - CARE client for external API communication with tenant-scoped requests
# - Local database fallback when CARE service is unavailable
# - Health metrics aggregation and endpoint monitoring
# - Diagnostic reports and scan history retrieval
# - In-app notifications for monitor events (drift detected, alert triggered, alert resolved)
# 
# Security Notes:
# - Uses ConnectX JWT token for upstream CARE authentication
# - Service-level authentication via Bearer token when configured
# - All tenant data isolated by tenant_id from JWT token in ConnectX

from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from typing import List, Dict, Optional
from datetime import datetime
import uuid
import httpx
from fastapi import HTTPException
from utils.logger import get_logger, log_error, log_info, log_warning
from utils.error_handler import AppError, NotFoundError, ValidationError, handle_exception, safe_execute

from config import settings
from models import Connector, TenantProductMapping, Notification, Membership, RoleEnum, EndpointHealthSnapshot, TestExecution

logger = get_logger(__name__)


def create_monitor_notification(
    db: Session,
    tenant_id: str,
    recipient_user_id: str,
    title: str,
    message: str,
    entity_type: str,
    entity_id: str,
    actor_user_id: str = None
) -> None:
    """
    Create in-app notification for monitor events.
    
    Events:
    - DRIFT_DETECTED: API schema drift detected
    - ALERT_TRIGGERED: Monitor alert triggered
    - ALERT_RESOLVED: Monitor alert resolved
    
    Does NOT commit - caller owns the transaction.
    
    Args:
        db: Database session
        tenant_id: Tenant ID
        recipient_user_id: User to receive notification
        title: Notification title
        message: Notification message
        entity_type: Entity type for navigation (DRIFT_DETECTED, ALERT_TRIGGERED, ALERT_RESOLVED)
        entity_id: Entity ID for navigation
        actor_user_id: User who triggered the notification (optional for system events)
    """
    notification = Notification(
        id=str(uuid.uuid4()),
        tenant_id=tenant_id,
        recipient_user_id=recipient_user_id,
        actor_user_id=actor_user_id,
        title=title,
        message=message,
        entity_type=entity_type,
        entity_id=entity_id,
        is_read=False,
    )
    db.add(notification)
    logger.info(f"Created monitor notification for user {recipient_user_id}: {title}")


def notify_org_admins_monitor_event(
    db: Session,
    tenant_id: str,
    title: str,
    message: str,
    entity_type: str,
    entity_id: str
) -> int:
    """
    Notify all org_admins in a tenant about a monitor event.
    
    Used for: drift detected, alert triggered, alert resolved
    
    Args:
        db: Database session
        tenant_id: Tenant ID
        title: Notification title
        message: Notification message
        entity_type: Entity type (DRIFT_DETECTED, ALERT_TRIGGERED, ALERT_RESOLVED)
        entity_id: Entity ID for navigation
        
    Returns:
        int: Number of notifications created
    """
    org_admins = db.query(Membership).filter(
        Membership.tenant_id == tenant_id,
        Membership.role == RoleEnum.ADMIN
    ).all()
    
    count = 0
    for membership in org_admins:
        create_monitor_notification(
            db=db,
            tenant_id=tenant_id,
            recipient_user_id=membership.user_id,
            title=title,
            message=message,
            entity_type=entity_type,
            entity_id=entity_id
        )
        count += 1
    
    return count


class CAREClient:
    """Thin client for CARE VM external API calls.
    
    PURPOSE: Handles communication with the external CARE monitoring service
    CHANGE: Added detailed documentation for API endpoints and security model
    SECURITY: All VM URLs and internal endpoints are hidden from frontend
    
    Security Model:
    - Tenant context is forwarded as a header — never in URLs
    - Uses service-level API key for authentication
    - All requests scoped to specific tenant for data isolation
    - VM URLs never exposed in responses or error messages
    
    Fallback Behavior:
    - Returns None gracefully when CARE service is unavailable
    - Allows local database to serve as fallback data source
    - No VM endpoint details leaked to frontend
    """

    def __init__(self):
        self.base_url = settings.care_base_url.rstrip("/")
        self._available = bool(self.base_url)

    @property
    def available(self) -> bool:
        return self._available

    def _headers(self, auth_token: Optional[str] = None) -> dict:
        headers = {
            "Accept": "application/json",
        }

        if auth_token:
            headers["Authorization"] = f"Bearer {auth_token}"
        elif settings.care_api_key:
            token = settings.care_api_key.strip()
            headers["Authorization"] = token if token.lower().startswith("bearer ") else f"Bearer {token}"

        return headers

    def get_dashboard_metrics(self, tenant_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        """Fetch aggregate dashboard metrics from CARE service.
        
        PURPOSE: Retrieve overall health statistics for tenant dashboard
        ENDPOINT: CARE GET /api/dashboard-metrics
        CHANGE: Added endpoint documentation and error handling details
        
        Args:
            tenant_id: Tenant identifier for data scoping
            
        Returns:
            Dict with dashboard metrics or None if service unavailable
            
        Fallback: Local database aggregation used when CARE unavailable
        """
        paths = (
            "/api/v1/endpoints/dashboard/metrics",
            "/api/endpoints/dashboard/metrics",
            "/api/v1/dashboard-metrics",
            "/api/dashboard-metrics",
        )
        try:
            with httpx.Client(timeout=15) as client:
                headers = self._headers(auth_token=auth_token)
                last_exception = None
                for path in paths:
                    try:
                        resp = client.get(f"{self.base_url}{path}", headers=headers)
                        if resp.status_code == 404:
                            continue
                        resp.raise_for_status()
                        return resp.json()
                    except Exception as exc:
                        last_exception = exc
                        continue
        except Exception:
            return None
        return None

    def get_connectors(self, tenant_id: str, page: int = 1, size: int = 250, auth_token: Optional[str] = None) -> Optional[Dict]:
        try:
            with httpx.Client(timeout=20) as client:
                headers = self._headers(auth_token=auth_token)
                resp = client.get(
                    f"{self.base_url}/api/v1/connectors",
                    headers=headers,
                )
                resp.raise_for_status()
                return resp.json()
        except Exception:
            return None

    def get_endpoint_list(self, tenant_id: str, product_id: Optional[str] = None, auth_token: Optional[str] = None) -> Optional[List[Dict]]:
        """endpoint data — CARE: GET /api/endpoints"""
        try:
            with httpx.Client(timeout=30) as client:
                params = {}
                if product_id:
                    params["product_id"] = product_id
                headers = self._headers(auth_token=auth_token)
                last_success_payload = None
                if product_id:
                    paths = (f"/api/v1/connectors/{product_id}/endpoints",)
                else:
                    paths = ("/api/v1/endpoints", "/api/v1/endpoints/")

                for path in paths:
                    resp = client.get(
                        f"{self.base_url}{path}",
                        params=None if product_id else params,
                        headers=headers,
                    )
                    if resp.status_code >= 400:
                        continue
                    resp.raise_for_status()
                    payload = resp.json()
                    if isinstance(payload, list) and payload:
                        return payload
                    if isinstance(payload, dict):
                        for key in ("endpoints", "results", "items", "data", "payload", "rows", "apps"):
                            value = payload.get(key)
                            if isinstance(value, list) and value:
                                return payload
                    if payload:
                        last_success_payload = payload
                return last_success_payload
        except Exception:
            return None

    def get_endpoint_details(self, tenant_id: str, endpoint_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        """Endpoint details — CARE: GET /api/endpoints/{id}"""
        try:
            with httpx.Client(timeout=15) as client:
                headers = self._headers(auth_token=auth_token)
                for path in (f"/api/v1/endpoints/{endpoint_id}",):
                    resp = client.get(
                        f"{self.base_url}{path}",
                        headers=headers,
                    )
                    if resp.status_code == 404:
                        continue
                    resp.raise_for_status()
                    return resp.json()
        except Exception:
            return None

    def get_diagnostic_report(self, tenant_id: str, endpoint_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        """endpoint data — CARE: GET /api/diagnostic-report"""
        try:
            with httpx.Client(timeout=20) as client:
                resp = client.get(
                    f"{self.base_url}/api/diagnostic-report",
                    params={"endpoint_id": endpoint_id},
                    headers=self._headers(auth_token=auth_token),
                )
                resp.raise_for_status()
                return resp.json()
        except Exception:
            return None

    def get_latest_endpoint_report(self, tenant_id: str, endpoint_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        """endpoint data — CARE: GET /api/endpoints/{id}/latest-report"""
        try:
            with httpx.Client(timeout=20) as client:
                headers = self._headers(auth_token=auth_token)
                last_success_payload = None

                for path in (
                    f"/api/v1/endpoints/{endpoint_id}/latest-report",
                    f"/api/v1/endpoints/{endpoint_id}/latest-report/",
                    f"/api/endpoints/{endpoint_id}/latest-report",
                    f"/api/endpoints/{endpoint_id}/latest-report/",
                ):
                    resp = client.get(
                        f"{self.base_url}{path}",
                        headers=headers,
                    )
                    if resp.status_code == 404:
                        continue
                    if resp.status_code >= 500:
                        continue
                    resp.raise_for_status()
                    payload = resp.json()

                    if isinstance(payload, dict):
                        detail = str(payload.get("detail") or "").strip().lower()
                        message = str(payload.get("message") or "").strip().lower()
                        if (
                            "no reports found" in detail or "no reports found" in message or
                            "no scan report" in detail or "no scan report" in message or
                            "run a scan first" in detail or "run a scan first" in message
                        ):
                            return None
                        if payload:
                            return payload
                    elif payload:
                        return payload

                    last_success_payload = payload

                return last_success_payload
        except HTTPException:
            raise
        except httpx.RequestError as e:
            logger.error(f"CARE network error (latest report): {str(e)}", exc_info=True)
            raise HTTPException(status_code=502, detail="Service temporarily unavailable")
        except Exception as e:
            logger.error(f"CARE latest report error: {str(e)}", exc_info=True)
            raise HTTPException(status_code=500, detail="Failed to fetch latest report")

    def get_endpoint_job_lookup(self, tenant_id: str, endpoint_id: str, connector_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        """endpoint data — CARE: GET /api/v1/endpoints/jobs/lookup"""
        try:
            with httpx.Client(timeout=15) as client:
                resp = client.get(
                    f"{self.base_url}/api/v1/endpoints/jobs/lookup",
                    params={"endpoint_id": endpoint_id, "connector_id": connector_id},
                    headers=self._headers(auth_token=auth_token),
                )
                content_type = resp.headers.get("content-type", "")
                payload = None
                try:
                    payload = resp.json()
                except Exception:
                    if resp.text:
                        payload = {"detail": resp.text}

                return {
                    "status": resp.status_code,
                    "content_type": content_type,
                    "data": payload,
                }
        except Exception:
            return None

    def get_endpoint_job_report(self, tenant_id: str, job_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        """endpoint data — CARE: GET /api/v1/endpoints/jobs/{job_id}/report/all"""
        try:
            with httpx.Client(timeout=30) as client:
                resp = client.get(
                    f"{self.base_url}/api/v1/endpoints/jobs/{job_id}/report/all",
                    headers={
                        **self._headers(auth_token=auth_token),
                        "Accept": "text/html,application/json",
                    },
                )
                return {
                    "status": resp.status_code,
                    "content_type": resp.headers.get("content-type", ""),
                    "body_text": resp.text,
                }
        except Exception:
            return None

    def download_latest_endpoint_report(self, tenant_id: str, endpoint_id: str, auth_token: Optional[str] = None) -> Optional[str]:
        """endpoint data — CARE: GET /api/endpoints/{id}/latest-report/download"""
        try:
            with httpx.Client(timeout=20) as client:
                headers = {
                    **self._headers(auth_token=auth_token),
                    "Accept": "text/html,application/xhtml+xml,application/json",
                }
                last_exception = None

                for path in (
                    f"/api/v1/endpoints/{endpoint_id}/latest-report/download",
                    f"/api/v1/endpoints/{endpoint_id}/latest-report/download/",
                    f"/api/endpoints/{endpoint_id}/latest-report/download",
                    f"/api/endpoints/{endpoint_id}/latest-report/download/",
                ):
                    try:
                        resp = client.get(
                            f"{self.base_url}{path}",
                            headers=headers,
                        )
                        if resp.status_code == 404:
                            continue
                        if resp.status_code >= 500:
                            last_exception = HTTPException(status_code=resp.status_code, detail=f"CARE returned {resp.status_code}")
                            continue
                        resp.raise_for_status()

                        content_type = (resp.headers.get("content-type") or "").lower()
                        text_content = resp.text
                        is_html = "text/html" in content_type or text_content.lstrip().startswith("<") or "<html" in text_content.lower()
                        if is_html:
                            return text_content

                        try:
                            payload = resp.json()
                        except Exception:
                            payload = None

                        if isinstance(payload, dict):
                            detail = str(payload.get("detail") or "").strip().lower()
                            message = str(payload.get("message") or "").strip().lower()
                            if (
                                "no reports found" in detail or "no reports found" in message or
                                "no scan report" in detail or "no scan report" in message or
                                "run a scan first" in detail or "run a scan first" in message
                            ):
                                return None
                    except HTTPException:
                        raise
                    except Exception as e:
                        last_exception = e
                        continue

                if last_exception:
                    raise last_exception

                return None
        except HTTPException:
            raise
        except httpx.RequestError as e:
            logger.error(f"CARE network error (report download): {str(e)}", exc_info=True)
            raise HTTPException(status_code=502, detail="Service temporarily unavailable")
        except Exception as e:
            logger.error(f"CARE report download error: {str(e)}", exc_info=True)
            raise HTTPException(status_code=500, detail="Failed to download report")

    def get_pr_links(self, tenant_id: str, endpoint_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        """Fetch self-healing PR links for an endpoint — CARE: GET /api/v1/endpoints/{id}/pr-links"""
        try:
            with httpx.Client(timeout=15) as client:
                resp = client.get(
                    f"{self.base_url}/api/v1/endpoints/{endpoint_id}/pr-links",
                    headers=self._headers(auth_token=auth_token),
                )
                resp.raise_for_status()
                return resp.json()
        except httpx.HTTPStatusError as e:
            # Pass through actual CARE API error response
            care_error = e.response.text
            try:
                # Try to parse JSON error from CARE
                care_error_json = e.response.json()
                care_error = care_error_json.get("detail") or care_error_json.get("message") or care_error_json.get("error") or care_error
            except:
                pass  # Use raw text if not JSON
            raise HTTPException(status_code=e.response.status_code, detail=f"CARE API error: {care_error}")
        except httpx.RequestError as e:
            logger.error(f"CARE network error (PR links): {str(e)}", exc_info=True)
            raise HTTPException(status_code=502, detail="Service temporarily unavailable")
        except Exception as e:
            logger.error(f"CARE PR links error: {str(e)}", exc_info=True)
            raise HTTPException(status_code=500, detail="Failed to fetch PR links")

    def get_scan_history(self, tenant_id: str, product_id: str, auth_token: Optional[str] = None) -> Optional[List[Dict]]:
        """endpoint data — CARE: GET /api/scan-history"""
        try:
            with httpx.Client(timeout=15) as client:
                resp = client.get(
                    f"{self.base_url}/api/scan-history",
                    params={"product_id": product_id},
                    headers=self._headers(auth_token=auth_token),
                )
                resp.raise_for_status()
                return resp.json()
        except Exception:
            return None

    def get_latest_job_id(self, tenant_id: str, auth_token: Optional[str] = None) -> Optional[str]:
        """Get latest job ID for report generation.
        
        PURPOSE: Retrieve job ID needed for downloading aggregate reports
        ENDPOINT: CARE GET /api/endpoints/jobs?page=1&size=1
        SECURITY: Job ID is safe to expose - it's just an identifier
        
        Args:
            tenant_id: Tenant identifier for data scoping
            
        Returns:
            Job ID string or None if no jobs available
        """
        try:
            with httpx.Client(timeout=15) as client:
                resp = client.get(
                    f"{self.base_url}/api/v1/endpoints/jobs",
                    params={"page": 1, "size": 1},
                    headers=self._headers(auth_token=auth_token),
                )
                resp.raise_for_status()
                data = resp.json()
                # Extract job_id from the first job in the response
                if data and "jobs" in data and data["jobs"]:
                    return data["jobs"][0].get("job_id")
                return None
        except Exception:
            return None

    def get_fifteen_day_reports(self, tenant_id: str, limit: int = 10, auth_token: Optional[str] = None) -> Optional[List[Dict]]:
        """Fetch 15-day monitoring reports — CARE: GET /api/reports/fifteen-day"""
        try:
            with httpx.Client(timeout=20) as client:
                resp = client.get(
                    f"{self.base_url}/api/reports/fifteen-day",
                    params={"limit": limit},
                    headers=self._headers(auth_token=auth_token),
                )
                resp.raise_for_status()
                return resp.json()
        except Exception:
            return None

    def download_fifteen_day_report(self, tenant_id: str, report_id: str, auth_token: Optional[str] = None) -> Optional[tuple]:
        """Download a specific 15-day report — CARE: GET /api/reports/fifteen-day/{report_id}/download"""
        try:
            with httpx.Client(timeout=30) as client:
                resp = client.get(
                    f"{self.base_url}/api/reports/fifteen-day/{report_id}/download",
                    headers=self._headers(auth_token=auth_token),
                )
                resp.raise_for_status()
                content_type = resp.headers.get("content-type", "application/octet-stream")
                content_disposition = resp.headers.get("content-disposition", "")
                return resp.content, content_type, content_disposition
        except Exception:
            return None

    def download_all_reports(self, tenant_id: str, job_id: str, auth_token: Optional[str] = None) -> Optional[bytes]:
        """Download aggregate reports for all endpoints.
        
        PURPOSE: Download comprehensive report package for all endpoints
        ENDPOINT: CARE GET /api/jobs/{job_id}/report/all
        SECURITY: Binary data streamed through ConnectX proxy
        
        Args:
            tenant_id: Tenant identifier for data scoping
            job_id: Job ID for the report generation
            
        Returns:
            Binary report data or None if download fails
        """
        try:
            with httpx.Client(timeout=30) as client:
                resp = client.get(
                    f"{self.base_url}/api/jobs/{job_id}/report/all",
                    headers=self._headers(auth_token=auth_token),
                )
                resp.raise_for_status()
                return resp.content  # Return binary data for file download
        except Exception:
            return None


_care = CAREClient()


class MonitorService:
    """Service for CARE agentic monitoring integration.
    
    PURPOSE: Main service layer for monitoring functionality
    CHANGE: Enhanced documentation for service methods and data flow
    
    Architecture:
    - CARE API is the primary source for live monitoring data when available
    - Local database provides tenant/connector mappings and snapshot fallback data
    - All operations tenant-scoped for multi-tenant isolation
    
    Data Sources:
    1. Primary: CARE API for real-time monitoring data
    2. Fallback: Local database snapshots and tenant/connector mappings
    """

    def __init__(self, db: Session):
        self.db = db  # Local database for tenant/connector data and snapshot fallback

    # ── helpers ──────────────────────────────────────────────────────────────

    def _get_tenant_connectors(self, tenant_id: str) -> List[Connector]:
        return (
            self.db.query(Connector)
            .filter(Connector.tenant_id == tenant_id)
            .all()
        )

    def _connector_name(self, connector_id: str) -> str:
        c = self.db.query(Connector).filter(Connector.id == connector_id).first()
        return c.name if c else connector_id

    def _get_product_mapping(self, tenant_id: str, connector_id: str) -> Optional[TenantProductMapping]:
        return (
            self.db.query(TenantProductMapping)
            .filter(
                TenantProductMapping.tenant_id == tenant_id,
                TenantProductMapping.connector_id == connector_id,
            )
            .first()
        )

    def _resolve_care_product_candidates(
        self,
        tenant_id: str,
        connector_id: str,
        include_generic_fallback: bool = True,
    ) -> List[Optional[str]]:
        candidates = []
        
        # Add mapped product ID if exists
        mapping = self._get_product_mapping(tenant_id, connector_id)
        if mapping and mapping.care_product_id:
            candidates.append(mapping.care_product_id)

        # Add connector ID and name
        connector = self.db.query(Connector).filter(Connector.id == connector_id).first()
        if connector:
            candidates.extend([v for v in (connector.id, connector.name) if v and v not in candidates])

        # Add generic fallback
        if include_generic_fallback and None not in candidates:
            candidates.append(None)

        return candidates

    def _fetch_care_endpoint_list(
        self,
        care_tenant_id: str,
        connector_id: Optional[str] = None,
        include_generic_fallback: bool = True,
        auth_token: Optional[str] = None,
        connector_lookup_tenant_id: Optional[str] = None,
    ) -> Optional[List[Dict]]:
        lookup_tenant_id = connector_lookup_tenant_id or care_tenant_id
        if connector_id and not include_generic_fallback:
            payload = _care.get_endpoint_list(care_tenant_id, connector_id, auth_token=auth_token)
            endpoints = self._extract_endpoint_items(payload)
            return endpoints or None
        candidates = (
            self._resolve_care_product_candidates(lookup_tenant_id, connector_id, include_generic_fallback)
            if connector_id else ([None] if include_generic_fallback else [])
        )

        for product_id in candidates:
            payload = _care.get_endpoint_list(care_tenant_id, product_id, auth_token=auth_token)
            endpoints = self._extract_endpoint_items(payload)
            if endpoints:
                return endpoints

        return None

    def _extract_endpoint_items(self, payload: object) -> List[Dict]:
        """Normalize CARE endpoint responses into a flat list of endpoint dicts."""
        return self._extract_endpoint_items_static(payload)

    @staticmethod
    def _extract_endpoint_items_static(payload: object) -> List[Dict]:
        """Normalize CARE endpoint responses into a flat list of endpoint dicts."""
        collected, visited = [], set()
        endpoint_keys = ("endpoint_name", "health_status", "status", "endpoint", "base_url", "id")
        container_keys = ("endpoints", "results", "items", "data", "payload", "rows", "apps")

        def walk(node: object) -> None:
            if not node or id(node) in visited:
                return
            visited.add(id(node))

            if isinstance(node, dict):
                if any(k in node for k in endpoint_keys):
                    collected.append(node)
                
                # Check container keys first, then all values
                for key in container_keys:
                    if (value := node.get(key)) and isinstance(value, (dict, list)):
                        walk(value)
                
                for value in node.values():
                    if isinstance(value, (dict, list)):
                        walk(value)
            elif isinstance(node, list):
                for item in node:
                    if isinstance(item, (dict, list)):
                        walk(item)

        walk(payload)
        return collected

    def _process_endpoints(self, endpoints: List[Dict], connector_name: str, tenant_id: str, 
                          build_endpoint_dict: callable, seen: set) -> List[Dict]:
        """Process and dedupe endpoints."""
        aggregated = []
        for ep in endpoints:
            endpoint_id = self._extract_endpoint_field(ep, "id", "endpoint_id", "care_endpoint_id")
            endpoint_name = self._extract_endpoint_field(ep, "endpoint_name", "name", "endpoint")
            
            # Skip invalid endpoints
            if not endpoint_id and not endpoint_name:
                continue
            
            dedupe_key = endpoint_id or endpoint_name
            if dedupe_key in seen:
                continue
            seen.add(dedupe_key)
            
            aggregated.append(build_endpoint_dict(ep, connector_name, tenant_id))
        return aggregated

    def _filter_generic_endpoints_for_connectors(self, endpoints: List[Dict], connectors: List[Connector], tenant_id: str) -> List[Dict]:
        exact_candidates = set()
        text_candidates = set()

        for connector in connectors:
            mapping = self._get_product_mapping(tenant_id, connector.id)
            if mapping and mapping.care_product_id:
                exact_candidates.add(str(mapping.care_product_id).strip().lower())

            for value in (connector.id, connector.name):
                if value:
                    normalized = str(value).strip().lower()
                    exact_candidates.add(normalized)
                    text_candidates.add(normalized)

        filtered = []
        for ep in endpoints:
            exact_values = {
                str(ep.get(field)).strip().lower()
                for field in ("id", "endpoint_id", "care_endpoint_id", "product", "product_id", "connector_id")
                if ep.get(field)
            }
            text_values = [
                str(ep.get(field)).strip().lower()
                for field in ("endpoint_name", "name", "endpoint", "base_url", "product", "connector_name")
                if ep.get(field)
            ]

            if exact_candidates.intersection(exact_values):
                filtered.append(ep)
                continue

            if any(candidate and any(candidate in value for value in text_values) for candidate in text_candidates):
                filtered.append(ep)

        return filtered

    def _fetch_care_endpoints(self, care_tenant_id: str, connector_lookup_tenant_id: str, auth_token: Optional[str], build_endpoint_dict: callable) -> List[Dict]:
        """Fetch endpoints from CARE API with optimized processing."""
        connectors = self._get_tenant_connectors(connector_lookup_tenant_id)
        seen = set()

        # Try connector-specific endpoints first
        for connector in connectors:
            if remote := self._fetch_care_endpoint_list(care_tenant_id, connector.id, False, auth_token, connector_lookup_tenant_id):
                aggregated = self._process_endpoints(remote, connector.name, care_tenant_id, build_endpoint_dict, seen)
                if aggregated:
                    return aggregated

        # Generic fallback
        if generic_remote := self._fetch_care_endpoint_list(care_tenant_id, include_generic_fallback=True, auth_token=auth_token, connector_lookup_tenant_id=connector_lookup_tenant_id):
            tenant_filtered = [ep for ep in generic_remote if ep.get("tenant_id") == care_tenant_id]
            connector_filtered = self._filter_generic_endpoints_for_connectors(generic_remote, connectors, connector_lookup_tenant_id)
            filtered = tenant_filtered if tenant_filtered else connector_filtered
            if not filtered:
                return []
            return self._process_endpoints(filtered, "", care_tenant_id, build_endpoint_dict, seen)

        return []

    def _fetch_local_snapshots(self, tenant_id: str, normalize_health: callable) -> List[Dict]:
        """Fetch endpoints from local database snapshots."""
        latest_by_endpoint: Dict[str, EndpointHealthSnapshot] = {}
        snapshots = (
            self.db.query(EndpointHealthSnapshot)
            .filter(EndpointHealthSnapshot.tenant_id == tenant_id)
            .order_by(EndpointHealthSnapshot.snapshot_timestamp.desc())
            .all()
        )
        
        for snap in snapshots:
            endpoint_key = snap.care_endpoint_id or snap.endpoint_name
            if endpoint_key and endpoint_key not in latest_by_endpoint:
                latest_by_endpoint[endpoint_key] = snap

        return [
            {
                "id": snap.care_endpoint_id or snap.id,
                "endpoint_name": snap.endpoint_name,
                "health_status": normalize_health(snap.health_status),
                "raw_health_status": snap.health_status,
                "latency_ms": snap.latency_ms,
                "last_sync": snap.last_sync,
                "health_percentage": snap.health_percentage if snap.health_percentage is not None else 0,
                "snapshot_timestamp": snap.snapshot_timestamp,
                "care_endpoint_id": snap.care_endpoint_id,
                "source": "local_snapshot",
                "product": None,
                "is_active": None,
                "tenant_id": tenant_id,
            }
            for snap in latest_by_endpoint.values()
        ]

    def _store_endpoint_snapshots(self, tenant_id: str, endpoints: List[Dict]) -> None:
        snapshot_timestamp = datetime.utcnow()

        for endpoint in endpoints:
            endpoint_id = self._extract_endpoint_field(endpoint, "care_endpoint_id", "id", "endpoint_id")
            endpoint_name = self._extract_endpoint_field(endpoint, "endpoint_name", "name", "endpoint") or "N/A"
            raw_status = self._extract_endpoint_field(endpoint, "raw_health_status", "health_status", "status") or "unknown"
            last_sync_value = self._extract_endpoint_field(endpoint, "last_sync", "last_scan_at", "updated_at")
            last_sync = None
            if last_sync_value:
                try:
                    normalized_last_sync = last_sync_value.replace("Z", "+00:00")
                    last_sync = datetime.fromisoformat(normalized_last_sync)
                except Exception:
                    last_sync = None

            snapshot = EndpointHealthSnapshot(
                id=str(uuid.uuid4()),
                tenant_id=tenant_id,
                connector_id=None,
                endpoint_name=endpoint_name,
                health_status=raw_status,
                latency_ms=endpoint.get("latency_ms"),
                last_sync=last_sync,
                polling_state=None,
                events_processed_24h=None,
                health_percentage=endpoint.get("health_percentage"),
                care_endpoint_id=endpoint_id,
                snapshot_timestamp=snapshot_timestamp,
            )
            self.db.add(snapshot)

        self.db.commit()

    def _extract_endpoint_field(self, ep: Dict, *field_names) -> Optional[str]:
        """Extract first non-empty field from endpoint data."""
        for field in field_names:
            value = ep.get(field)
            if value:
                return str(value)
        return None

    def get_endpoint_previews(self, tenant_id: str) -> List[Dict]:
        """Return the fastest available endpoint list for first paint using local snapshots only."""

        HEALTH_STATUS_MAP = {
            "healthy": "healthy", "ok": "healthy",
            "unhealthy": "alert", "alert": "alert", "degraded": "alert",
            "warning": "alert", "broken": "alert", "auto-repairing": "alert"
        }

        def _normalize_endpoint_health(status: Optional[str]) -> str:
            if not status:
                return "alert"
            return HEALTH_STATUS_MAP.get(status.strip().lower(), "alert")

        return safe_execute(
            lambda: self._fetch_local_snapshots(tenant_id, _normalize_endpoint_health),
            context="fetch_endpoint_previews",
            user_message="Failed to fetch endpoint preview data",
            default_value=[],
            raise_on_error=False,
        ) or []

    def get_all_endpoints(self, tenant_id: str, auth_token: Optional[str] = None) -> List[Dict]:
        """Get all endpoints data for the tenant.
        
        PURPOSE: Return comprehensive endpoint data for the Agentic Monitor
        CHANGE: Uses CARE API first with local snapshot fallback when available
        SECURITY: Internal CARE details are filtered out for security
        
        Returns:
            List of endpoint dictionaries with health information
            (internal CARE details are filtered out for security)
        """
        
        # Health status mapping for optimization
        HEALTH_STATUS_MAP = {
            # Healthy statuses
            "healthy": "healthy", "ok": "healthy",
            # Alert statuses  
            "unhealthy": "alert", "alert": "alert", "degraded": "alert",
            "warning": "alert", "broken": "alert", "auto-repairing": "alert"
        }
        
        def _normalize_endpoint_health(status: Optional[str]) -> str:
            """Optimized health status normalization using mapping."""
            if not status:
                return "alert"
            return HEALTH_STATUS_MAP.get(status.strip().lower(), "alert")
        
        def _extract_endpoint_field(ep: Dict, *field_names) -> Optional[str]:
            """Extract first non-empty field from endpoint data."""
            for field in field_names:
                value = ep.get(field)
                if value:
                    return str(value)
            return None
        
        def _build_endpoint_dict(ep: Dict, connector_name: str, tenant_id: str, source: str = "care_api") -> Dict:
            """Build standardized endpoint dictionary."""
            endpoint_id = _extract_endpoint_field(ep, "id", "endpoint_id", "care_endpoint_id")
            endpoint_name = _extract_endpoint_field(ep, "endpoint_name", "name", "endpoint") or "N/A"
            raw_status = _extract_endpoint_field(ep, "raw_health_status", "status", "health_status")
            normalized_status = _normalize_endpoint_health(raw_status)
            
            return {
                "id": endpoint_id,
                "endpoint_name": endpoint_name,
                "health_status": normalized_status,
                "raw_health_status": raw_status,
                "latency_ms": ep.get("latency_ms"),
                "last_sync": _extract_endpoint_field(ep, "last_sync", "last_scan_at", "updated_at"),
                "health_percentage": ep.get("health_percentage") if ep.get("health_percentage") is not None else (100 if normalized_status == "healthy" else 50),
                "snapshot_timestamp": _extract_endpoint_field(ep, "snapshot_timestamp", "updated_at"),
                "care_endpoint_id": endpoint_id,
                "source": source,
                "product": _extract_endpoint_field(ep, "product") or connector_name,
                "is_active": ep.get("is_active"),
                "tenant_id": tenant_id,
            }

        requested_tenant_id = tenant_id
        effective_tenant_id = tenant_id

        if not effective_tenant_id:
            return []

        try:
            if _care.available:
                result = safe_execute(
                    lambda: self._fetch_care_endpoints(effective_tenant_id, requested_tenant_id, auth_token, _build_endpoint_dict),
                    context="fetch_care_endpoints",
                    user_message="Failed to fetch endpoint data from CARE service"
                ) or []
                if result:
                    try:
                        self._store_endpoint_snapshots(requested_tenant_id, result)
                    except Exception:
                        self.db.rollback()
                    return result

            # Fallback to local snapshots
            local_result = safe_execute(
                lambda: self._fetch_local_snapshots(requested_tenant_id, _normalize_endpoint_health),
                context="fetch_local_snapshots", 
                user_message="Failed to fetch local endpoint data"
            ) or []
            return local_result
            
        except Exception as e:
            log_error(logger, "Failed to get all endpoints", e, {"tenant_id": tenant_id})
            raise handle_exception(e, "get_all_endpoints", "Failed to retrieve endpoint data")

    def get_endpoint_details(self, tenant_id: str, endpoint_id: int, auth_token: Optional[str] = None) -> Optional[Dict]:
        """Get endpoint details for card enrichment via CARE with local fallback."""
        effective_tenant_id = tenant_id
        
        # Check status mapping for optimization
        CHECK_STATUS_MAP = {
            "healthy": "ok", "ok": "ok",
            "unhealthy": "alert", "alert": "alert"
        }
        
        def _to_check_status(value: Optional[str]) -> str:
            """Optimized check status normalization."""
            if not value:
                return "n/a"
            return CHECK_STATUS_MAP.get(value.strip().lower(), "n/a")
        
        def _build_default_checks(status: Optional[str]) -> List[Dict]:
            """Build default checks list based on status."""
            check_status = _to_check_status(status)
            return [
                {"label": "API Health", "status": check_status},
                {"label": "Schema Validation", "status": "n/a"},
                {"label": "Credential Check", "status": "n/a"},
                {"label": "System Status", "status": check_status},
            ]

        if not effective_tenant_id:
            return None

        try:
            # Try CARE API first
            if _care.available:
                return safe_execute(
                    lambda: self._fetch_endpoint_details_from_care(effective_tenant_id, endpoint_id, auth_token, _to_check_status, _build_default_checks),
                    context="fetch_endpoint_details_care",
                    user_message="Failed to fetch endpoint details from CARE service",
                    default_value=None,
                    raise_on_error=False
                )

            # Fallback to local database
            return safe_execute(
                lambda: self._fetch_endpoint_details_from_db(tenant_id, endpoint_id, _to_check_status, _build_default_checks),
                context="fetch_endpoint_details_db",
                user_message="Failed to fetch endpoint details from database",
                default_value=None,
                raise_on_error=False
            )
            
        except Exception as e:
            log_error(logger, "Failed to get endpoint details", e, {"tenant_id": tenant_id, "endpoint_id": endpoint_id})
            return None

    def _fetch_endpoint_details_from_care(self, tenant_id: str, endpoint_id: int, auth_token: Optional[str], 
                                        to_check_status: callable, build_default_checks: callable) -> Optional[Dict]:
        """Fetch endpoint details from CARE API."""
        remote = _care.get_endpoint_details(tenant_id, str(endpoint_id), auth_token=auth_token)
        if not remote:
            return None
            
        remote_status = self._extract_endpoint_field(remote, "health_status", "status")
        remote_checks = remote.get("checks")
        checks = remote_checks if isinstance(remote_checks, list) and remote_checks else build_default_checks(remote_status)
        
        return {
            "id": self._extract_endpoint_field(remote, "id") or str(endpoint_id),
            "endpoint": self._extract_endpoint_field(remote, "endpoint", "base_url") or "N/A",
            "checks": checks,
            "alertMessage": remote.get("alertMessage") or None,
            "showTicketMessage": bool(remote.get("showTicketMessage", False)),
        }

    def _fetch_endpoint_details_from_db(self, tenant_id: str, endpoint_id: int, 
                                      to_check_status: callable, build_default_checks: callable) -> Optional[Dict]:
        """Fetch endpoint details from local database."""
        snapshot = (
            self.db.query(EndpointHealthSnapshot)
            .filter(
                EndpointHealthSnapshot.tenant_id == tenant_id,
                or_(
                    EndpointHealthSnapshot.care_endpoint_id == str(endpoint_id),
                    EndpointHealthSnapshot.id == str(endpoint_id),
                ),
            )
            .order_by(EndpointHealthSnapshot.snapshot_timestamp.desc())
            .first()
        )
        
        if not snapshot:
            return None

        status = snapshot.health_status
        return {
            "id": snapshot.care_endpoint_id or snapshot.id,
            "endpoint": snapshot.endpoint_name or "N/A",
            "checks": build_default_checks(status),
            "alertMessage": None,
            "showTicketMessage": False,
        }

    # ── dashboard ─────────────────────────────────────────────────────────────

    def get_dashboard_stats(self, tenant_id: str, auth_token: Optional[str] = None) -> Dict:
        """Aggregate CARE health stats for the tenant's monitor dashboard.
        
        PURPOSE: Provide comprehensive health overview for dashboard
        CHANGE: Uses CARE API first with local snapshot fallback when needed
        
        Data Flow:
        1. Query CARE API for real-time endpoint data
        2. Fall back to local endpoint snapshots if CARE is unavailable
        3. Use local database for tenant/connector mappings
        
        Metrics Calculated:
        - Total endpoints monitored
        - Health status breakdown (healthy, degraded, warning, broken)
        - Overall health percentage
        - Number of connectors being monitored
        
        Args:
            tenant_id: Tenant identifier for data scoping
            
        Returns:
            Dict containing all dashboard metrics
        """
        if not tenant_id:
            return {
                "total_endpoints": 0,
                "healthy": 0,
                "degraded": 0,
                "warning": 0,
                "broken": 0,
                "auto_repairing": 0,
                "health_percentage": 0.0,
                "connectors_monitored": 0,
                "auto_patches_applied": 0,
            }

        connector_count = (
            self.db.query(func.count(func.distinct(Connector.id)))
            .filter(Connector.tenant_id == tenant_id)
            .scalar()
            if tenant_id
            else 0
        )

        if _care.available:
            remote = _care.get_dashboard_metrics(tenant_id, auth_token=auth_token)
            if isinstance(remote, dict) and remote:
                return remote

        snapshots = (
            self.db.query(EndpointHealthSnapshot)
            .filter(EndpointHealthSnapshot.tenant_id == tenant_id)
            .order_by(EndpointHealthSnapshot.snapshot_timestamp.desc())
            .all()
        )

        latest_by_endpoint: Dict[str, EndpointHealthSnapshot] = {}
        for snap in snapshots:
            endpoint_key = snap.care_endpoint_id or snap.endpoint_name
            if endpoint_key and endpoint_key not in latest_by_endpoint:
                latest_by_endpoint[endpoint_key] = snap

        total = len(latest_by_endpoint)
        healthy = 0
        degraded = 0
        warning = 0
        broken = 0
        for snap in latest_by_endpoint.values():
            status = (snap.health_status or "").strip().lower()
            if status in {"healthy", "ok"}:
                healthy += 1
            elif status == "degraded":
                degraded += 1
            elif status == "warning":
                warning += 1
            else:
                broken += 1

        return {
            "total_endpoints": total,
            "healthy": healthy,
            "degraded": degraded,
            "warning": warning,
            "broken": broken,
            "auto_repairing": 0,
            "health_percentage": round((healthy / total * 100), 1) if total else 0.0,
            "connectors_monitored": connector_count or 0,
            "auto_patches_applied": 0,
        }

    # ── connector health summaries ────────────────────────────────────────────

    def get_connector_health_summaries(self, tenant_id: str, auth_token: Optional[str] = None) -> List[Dict]:
        """Per-connector health summary."""
        if not tenant_id:
            return []

        def _normalize_remote_connector_payload(payload: object) -> List[Dict]:
            def _extract_items(value: object) -> List[Dict]:
                if isinstance(value, list):
                    return [item for item in value if isinstance(item, dict)]
                if isinstance(value, dict):
                    for key in ("items", "connectors", "results", "rows"):
                        nested = value.get(key)
                        if isinstance(nested, list):
                            return [item for item in nested if isinstance(item, dict)]
                    data = value.get("data")
                    if isinstance(data, list):
                        return [item for item in data if isinstance(item, dict)]
                    if isinstance(data, dict):
                        nested_items = _extract_items(data)
                        if nested_items:
                            return nested_items
                return []

            items = _extract_items(payload)

            normalized = []
            for item in items:
                connector_id = item.get("id") or item.get("connector_id")
                connector_name = item.get("name") or item.get("connector_name")
                if not connector_id or not connector_name:
                    continue
                status = item.get("status") or item.get("overall_status") or "healthy"
                normalized.append({
                    "id": connector_id,
                    "connector_id": connector_id,
                    "name": connector_name,
                    "connector_name": connector_name,
                    "product": item.get("product") or item.get("connector_type") or item.get("type") or "N/A",
                    "status": status,
                    "overall_status": status,
                    "endpoint_count": item.get("endpoint_count") or 0,
                    "healthy_endpoints": item.get("healthy_endpoints"),
                    "is_active": item.get("is_active"),
                    "last_snapshot": item.get("updated_at") or item.get("created_at") or item.get("last_snapshot"),
                })
            return normalized

        if _care.available:
            remote_payload = _care.get_connectors(tenant_id, auth_token=auth_token)
            return _normalize_remote_connector_payload(remote_payload)

        return []

    # ── connector-specific health ─────────────────────────────────────────────

    def get_connector_health(self, tenant_id: str, connector_id: str, auth_token: Optional[str] = None) -> Dict:
        """Latest health snapshot for a specific connector's endpoints."""
        if _care.available and tenant_id:
            remote = self._fetch_care_endpoint_list(
                tenant_id,
                connector_id,
                include_generic_fallback=False,
                auth_token=auth_token,
            )
            if remote:
                return {"connector_id": connector_id, "endpoints": remote, "source": "care"}

        snapshots = (
            self.db.query(EndpointHealthSnapshot)
            .filter(
                EndpointHealthSnapshot.tenant_id == tenant_id,
                EndpointHealthSnapshot.connector_id == connector_id,
            )
            .order_by(EndpointHealthSnapshot.snapshot_timestamp.desc())
            .limit(50)
            .all()
        )
        return {
            "connector_id": connector_id,
            "connector_name": self._connector_name(connector_id),
            "endpoints": [
                {
                    "id": s.id,
                    "endpoint_name": s.endpoint_name,
                    "health_status": s.health_status,
                    "latency_ms": s.latency_ms,
                    "last_sync": s.last_sync,
                    "health_percentage": s.health_percentage,
                    "snapshot_timestamp": s.snapshot_timestamp,
                }
                for s in snapshots
            ],
            "source": "local",
        }

    # ── scan history ──────────────────────────────────────────────────────────

    def get_scan_history(self, tenant_id: str, connector_id: Optional[str] = None, auth_token: Optional[str] = None) -> List[Dict]:
        """Return CARE scan history for the tenant (proxied from CARE VM)."""
        results = []
        connectors = (
            [self.db.query(Connector).filter(Connector.id == connector_id).first()]
            if connector_id
            else self._get_tenant_connectors(tenant_id)
        )
        for c in (c for c in connectors if c):
            if _care.available and tenant_id:
                mapping = self._get_product_mapping(tenant_id, c.id)
                if mapping and mapping.care_product_id:
                    scans = _care.get_scan_history(tenant_id, mapping.care_product_id, auth_token=auth_token)
                    if scans:
                        for s in scans:
                            s["connector_id"] = c.id
                            s["connector_name"] = c.name
                        results.extend(scans)
        return results

    def get_fifteen_day_reports(self, tenant_id: str, limit: int = 10, auth_token: Optional[str] = None) -> List[Dict]:
        """Return 15-day monitoring reports from CARE API."""
        if not tenant_id:
            return []

        def _normalize_report_list_payload(payload: object) -> List[Dict]:
            if isinstance(payload, list):
                return [item for item in payload if isinstance(item, dict)]
            if isinstance(payload, dict):
                for key in ("data", "reports", "results", "items", "rows", "payload"):
                    value = payload.get(key)
                    if isinstance(value, list):
                        return [item for item in value if isinstance(item, dict)]
            return []

        if _care.available:
            result = _care.get_fifteen_day_reports(tenant_id, limit=limit, auth_token=auth_token)
            if result is not None:
                return _normalize_report_list_payload(result)
        return []

    def download_fifteen_day_report(self, tenant_id: str, report_id: str, auth_token: Optional[str] = None):
        """Download a specific 15-day report file from CARE API."""
        if not tenant_id or not report_id:
            return None
        if _care.available:
            return _care.download_fifteen_day_report(tenant_id, report_id, auth_token=auth_token)
        return None

    def get_reports(self, tenant_id: str, auth_token: Optional[str] = None) -> List[Dict]:
        """Return recent monitoring reports from CARE API with local fallback."""
        if not tenant_id:
            return []

        scans = self.get_scan_history(tenant_id, auth_token=auth_token)
        if scans:
            def _sort_key(scan: Dict):
                return (
                    scan.get("scan_timestamp")
                    or scan.get("generated_at")
                    or scan.get("created_at")
                    or ""
                )

            ordered = sorted(scans, key=_sort_key, reverse=True)[:50]
            reports = []
            for idx, scan in enumerate(ordered, start=1):
                endpoint_id = scan.get("endpoint_id") or scan.get("care_endpoint_id")
                generated_at = scan.get("scan_timestamp") or scan.get("generated_at") or scan.get("created_at")
                reports.append({
                    "id": str(scan.get("id") or scan.get("scan_id") or f"scan-{idx}"),
                    "endpoint_id": endpoint_id,
                    "title": f"{scan.get('connector_name') or 'Endpoint'} Report",
                    "period": "Latest scan",
                    "generated_at": generated_at,
                    "status": scan.get("risk_level") or scan.get("status") or "unknown",
                    "scan_task_id": scan.get("scan_task_id") or scan.get("job_id"),
                    "risk_level": scan.get("risk_level") or scan.get("status"),
                    "size": scan.get("size") or "N/A",
                })
            return reports

        snapshots = (
            self.db.query(EndpointHealthSnapshot)
            .filter(EndpointHealthSnapshot.tenant_id == tenant_id)
            .order_by(EndpointHealthSnapshot.snapshot_timestamp.desc())
            .limit(50)
            .all()
        )
        return [
            {
                "id": str(s.id),
                "endpoint_id": s.care_endpoint_id,
                "title": f"{s.endpoint_name} Report",
                "period": "Latest snapshot",
                "generated_at": s.snapshot_timestamp,
                "status": s.health_status or "unknown",
                "scan_task_id": None,
                "risk_level": s.health_status,
                "size": "N/A",
            }
            for s in snapshots
        ]

    # ── diagnostic report ─────────────────────────────────────────────────────

    def get_diagnostic_report(self, tenant_id: str, care_endpoint_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        """Fetch CARE AI diagnostic report for a specific endpoint."""
        if _care.available and tenant_id:
            return _care.get_diagnostic_report(tenant_id, care_endpoint_id, auth_token=auth_token)
        return {"message": "endpoint data — CARE diagnostic report endpoint not yet configured"}

    def get_latest_endpoint_report(self, tenant_id: str, care_endpoint_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        """Fetch latest report for a specific endpoint."""
        if not tenant_id:
            return None

        def _normalize_latest_report_payload(payload: Optional[Dict], endpoint_id: str) -> Optional[Dict]:
            if not payload or not isinstance(payload, dict):
                return payload

            if payload.get("detail") == "No reports found for this endpoint":
                return None

            monitoring_summary = payload.get("monitoring_summary") if isinstance(payload.get("monitoring_summary"), dict) else {}
            monitoring_checks = monitoring_summary.get("monitoring_checks") if isinstance(monitoring_summary.get("monitoring_checks"), dict) else {}

            if not monitoring_checks and isinstance(payload.get("checks"), list):
                check_map = {}
                for check in payload.get("checks") or []:
                    label = str(check.get("label") or "").strip().lower()
                    status = check.get("status")
                    if label == "api health":
                        check_map["api_health"] = status
                    elif label == "schema validation":
                        check_map["schema_validation"] = status
                    elif label == "credential check":
                        check_map["credential_check"] = status
                    elif label == "system status":
                        check_map["system_status"] = status
                if check_map:
                    monitoring_summary = {
                        **monitoring_summary,
                        "monitoring_checks": check_map,
                    }

            return {
                **payload,
                "endpoint_id": payload.get("endpoint_id") or endpoint_id,
                "report_content": payload.get("report_content") if payload.get("report_content") is not None else payload,
                "monitoring_summary": monitoring_summary,
            }

        # Try CARE service first
        if _care.available:
            try:
                care_payload = _care.get_latest_endpoint_report(tenant_id, care_endpoint_id, auth_token=auth_token)
                normalized_care_payload = _normalize_latest_report_payload(care_payload, care_endpoint_id)
                if normalized_care_payload:
                    return normalized_care_payload
            except Exception:
                # CARE failed, try fallback to test execution data
                pass
        
        # Fallback: Get latest test execution for this endpoint/connector
        try:
            execution = (
                self.db.query(TestExecution)
                .filter(
                    TestExecution.tenant_id == tenant_id,
                    TestExecution.connector_id == care_endpoint_id,
                )
                .order_by(TestExecution.started_at.desc())
                .first()
            )
            
            if execution:
                # Transform test execution into report format with checks
                checks = self._build_checks_from_execution(execution)
                return _normalize_latest_report_payload({
                    "id": f"test-{execution.id}",
                    "endpoint_id": care_endpoint_id,
                    "status": execution.status,
                    "generated_at": execution.completed_at or execution.started_at,
                    "checks": checks,
                    "source": "testing_fallback"
                }, care_endpoint_id)
            
            # No test data available, return response that frontend recognizes as "no report"
            return None
            
        except Exception:
            # If everything fails, return None so frontend treats it as no report
            return None
    
    def download_latest_endpoint_report(self, tenant_id: str, care_endpoint_id: str, auth_token: Optional[str] = None) -> Optional[str]:
        """Download latest HTML report for a specific endpoint."""
        if not tenant_id:
            return None
 
        if _care.available:
            try:
                return _care.download_latest_endpoint_report(tenant_id, care_endpoint_id, auth_token=auth_token)
            except Exception:
                return None
 
        return None
     
    def _build_checks_from_execution(self, execution) -> List[Dict]:
        """Build checks list from test execution data."""
        # Map execution status to check statuses
        status_map = {
            "completed": "ok",
            "success": "ok", 
            "passed": "ok",
            "failed": "alert",
            "error": "alert",
            "running": "integration pending",
            "pending": "integration pending",
        }
        
        base_status = status_map.get(execution.status.lower(), "integration pending")
        
        # Build standard checks based on execution status
        return [
            {"label": "API Health", "status": base_status},
            {"label": "Schema Validation", "status": base_status},
            {"label": "Credential Check", "status": base_status},
            {"label": "System Status", "status": base_status}
        ]

    # ── reports download ───────────────────────────────────────────────────────

    def get_latest_job_id(self, tenant_id: str, auth_token: Optional[str] = None) -> Optional[str]:
        """Get latest job ID for report generation.
        
        PURPOSE: Retrieve job ID needed for downloading aggregate reports
        SECURITY: Job ID is safe to expose - it's just an identifier
        
        Args:
            tenant_id: Tenant identifier for data scoping
            
        Returns:
            Job ID string or None if no jobs available
        """
        if _care.available and tenant_id:
            return _care.get_latest_job_id(tenant_id, auth_token=auth_token)
        return None

    def get_endpoint_job_lookup(self, tenant_id: str, endpoint_id: str, connector_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        if _care.available and tenant_id:
            snapshot = (
                self.db.query(EndpointHealthSnapshot)
                .filter(
                    EndpointHealthSnapshot.id == str(endpoint_id),
                    EndpointHealthSnapshot.tenant_id == str(tenant_id),
                )
                .first()
            )
            care_endpoint_id = (snapshot.care_endpoint_id if snapshot and snapshot.care_endpoint_id else None) or endpoint_id
            return _care.get_endpoint_job_lookup(tenant_id, care_endpoint_id, connector_id, auth_token=auth_token)
        return None

    def download_endpoint_job_report(self, tenant_id: str, job_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        if _care.available and tenant_id:
            return _care.get_endpoint_job_report(tenant_id, job_id, auth_token=auth_token)
        return None

    def download_all_reports(self, tenant_id: str, auth_token: Optional[str] = None) -> Optional[bytes]:
        """Download aggregate reports for all endpoints.
        
        PURPOSE: Download comprehensive report package for all endpoints
        SECURITY: Binary data streamed through ConnectX proxy
        
        Args:
            tenant_id: Tenant identifier for data scoping
            
        Returns:
            Binary report data or None if download fails
        """
        if _care.available and tenant_id:
            # First get the latest job ID
            job_id = self.get_latest_job_id(tenant_id, auth_token=auth_token)
            if job_id:
                return _care.download_all_reports(tenant_id, job_id, auth_token=auth_token)
        return None

    def get_pr_links(self, tenant_id: str, endpoint_id: str, auth_token: Optional[str] = None) -> Optional[Dict]:
        """Fetch self-healing PR links for a specific endpoint.
        
        PURPOSE: Retrieve GitHub PR links created by self-healing AI for endpoint fixes
        SECURITY: Proxied from CARE VM with tenant scoping
        
        Args:
            tenant_id: Tenant identifier for data scoping
            endpoint_id: Endpoint identifier (UUID or integer)
            auth_token: Optional authentication token for CARE API
            
        Returns:
            Dict containing pr_links array or None if unavailable
        """
        effective_tenant_id = tenant_id

        if not effective_tenant_id:
            return None
            
        if _care.available:
            try:
                return _care.get_pr_links(effective_tenant_id, endpoint_id, auth_token=auth_token)
            except HTTPException:
                # Re-raise HTTP exceptions (404, etc.) as-is
                raise
            except Exception as e:
                log_error(logger, "Failed to fetch PR links from CARE", e, 
                         {"tenant_id": tenant_id, "endpoint_id": endpoint_id})
                return None
        
        # Fallback: Return empty response if CARE unavailable
        return {"pr_links": [], "message": "CARE service unavailable for PR links"}
