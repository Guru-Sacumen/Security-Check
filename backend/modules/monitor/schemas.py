# modules/monitor/schemas.py - CARE agentic monitor integration schemas
from pydantic import BaseModel
from typing import Optional, Dict, Any, List
from datetime import datetime


class EndpointHealthOut(BaseModel):
    id: str
    tenant_id: str
    connector_id: Optional[str] = None
    connector_name: Optional[str] = None
    endpoint_name: str
    health_status: str               # healthy / degraded / warning / broken / auto-repairing
    latency_ms: Optional[int] = None
    last_sync: Optional[datetime] = None
    polling_state: Optional[str] = None
    events_processed_24h: Optional[int] = None
    health_percentage: Optional[int] = None
    care_endpoint_id: Optional[str] = None
    snapshot_timestamp: datetime

    class Config:
        from_attributes = True


class MonitorDashboardStats(BaseModel):
    total_endpoints: int
    healthy: int
    degraded: int
    warning: int
    broken: int
    auto_repairing: int
    health_percentage: float
    connectors_monitored: int
    auto_patches_applied: int


class ConnectorHealthSummary(BaseModel):
    connector_id: str
    connector_name: str
    overall_status: str
    health_percentage: float
    endpoint_count: int
    healthy_endpoints: int
    last_snapshot: Optional[datetime] = None


class ScanResult(BaseModel):
    id: str
    tenant_id: str
    connector_id: Optional[str] = None
    connector_name: Optional[str] = None
    scan_type: str                   # scheduled / manual
    status: str                      # success / failure / partial
    findings_count: int = 0
    scanned_at: datetime
    summary: Optional[str] = None
    details: Optional[Dict[str, Any]] = None


class PaginatedHealthSnapshots(BaseModel):
    data: List[EndpointHealthOut]
    total: int
    page: int
    limit: int
    total_pages: int
