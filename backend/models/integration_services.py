# models/integration_services.py - Models for AutoNXT and CARE integrations
from datetime import datetime
from sqlalchemy import Column, String, DateTime, ForeignKey, Integer, Text, JSON, Boolean
from models.base import Base


class TenantProductMapping(Base):
    """V1 workaround: maps ConnectX connectors to AutoNXT/CARE product IDs."""
    __tablename__ = "tenant_product_mapping"

    id = Column(String, primary_key=True)
    tenant_id = Column(String, ForeignKey("tenants.id"), nullable=False)
    connector_id = Column(String, ForeignKey("connectors.id"), nullable=True)
    autonxt_product_id = Column(String, nullable=True)
    care_product_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class TestExecution(Base):
    """Cached/local record of an AutoNXT test execution scoped to a tenant."""
    __tablename__ = "test_executions"

    id = Column(String, primary_key=True)
    tenant_id = Column(String, ForeignKey("tenants.id"), nullable=False)
    connector_id = Column(String, ForeignKey("connectors.id"), nullable=True)
    execution_type = Column(String, nullable=False)   # functional/performance/compliance
    status = Column(String, nullable=False)            # running/passed/failed/warning
    started_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    completed_at = Column(DateTime, nullable=True)
    records_processed = Column(Integer, default=0)
    error_summary = Column(Text, nullable=True)
    performance_metrics = Column(JSON, nullable=True)  # throughput, latency percentiles
    triggered_by_user_id = Column(String, ForeignKey("users.id"), nullable=True)
    autonxt_run_id = Column(String, nullable=True)     # run ID from AutoNXT service
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class EndpointHealthSnapshot(Base):
    """Cached/local record of a CARE endpoint health check scoped to a tenant."""
    __tablename__ = "endpoint_health_snapshots"

    id = Column(String, primary_key=True)
    tenant_id = Column(String, ForeignKey("tenants.id"), nullable=False)
    connector_id = Column(String, ForeignKey("connectors.id"), nullable=True)
    endpoint_name = Column(String, nullable=False)
    health_status = Column(String, nullable=False)  # healthy/degraded/warning/broken/auto-repairing
    latency_ms = Column(Integer, nullable=True)
    last_sync = Column(DateTime, nullable=True)
    polling_state = Column(String, nullable=True)
    events_processed_24h = Column(Integer, nullable=True)
    health_percentage = Column(Integer, nullable=True)
    care_endpoint_id = Column(String, nullable=True)   # endpoint ID from CARE service
    snapshot_timestamp = Column(DateTime, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
