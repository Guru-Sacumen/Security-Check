# modules/testing/schemas.py - AutoNXT integration schemas
from pydantic import BaseModel
from typing import Optional, Dict, Any, List
from datetime import datetime


class Platform(BaseModel):
    """AutoNXT platform model from local instance."""
    id: str
    name: str
    slug: str
    
    class Config:
        from_attributes = True


class PlatformConnector(BaseModel):
    """Connector model for a specific platform."""
    id: str
    name: str
    platform_slug: str
    description: Optional[str] = None
    status: Optional[str] = None
    created_at: Optional[datetime] = None
    
    class Config:
        from_attributes = True


class TriggerTestRequest(BaseModel):
    connector_id: str
    execution_type: str = "functional"   # functional / performance / compliance


class TestExecutionOut(BaseModel):
    id: str
    tenant_id: str
    connector_id: Optional[str] = None
    connector_name: Optional[str] = None
    execution_type: str
    status: str                           # running / passed / failed / warning
    started_at: datetime
    completed_at: Optional[datetime] = None
    duration_seconds: Optional[int] = None
    records_processed: int = 0
    error_summary: Optional[str] = None
    performance_metrics: Optional[Dict[str, Any]] = None
    autonxt_run_id: Optional[str] = None

    class Config:
        from_attributes = True


class TestExecutionDetail(TestExecutionOut):
    test_results: Optional[List[Dict[str, Any]]] = None


class TestDashboardStats(BaseModel):
    total_executions: int
    passed: int
    failed: int
    running: int
    warning: int
    pass_rate: float
    endpoints_tested: int
    schema_drifts_prevented: int
    last_run_at: Optional[datetime] = None


class ConnectorTestSummary(BaseModel):
    connector_id: str
    connector_name: str
    last_status: Optional[str] = None
    last_run_at: Optional[datetime] = None
    pass_rate: float = 0.0
    total_runs: int = 0


class PaginatedTestExecutions(BaseModel):
    data: List[TestExecutionOut]
    total: int
    page: int
    limit: int
    total_pages: int


class TriggerTestResponse(BaseModel):
    ok: bool
    execution_id: str
    status: str
    message: str
