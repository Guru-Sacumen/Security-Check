"""CARE agentic monitor router.

PURPOSE: API endpoints for CARE monitoring functionality
SECURITY: All VM endpoints are proxied through ConnectX backend

Security Architecture:
- Frontend calls only ConnectX backend endpoints (/monitor/*)
- ConnectX backend calls CARE VM APIs internally
- VM URLs and internal endpoints never exposed to frontend
- All tenant context resolved from JWT tokens
"""
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, JSONResponse
from sqlalchemy.orm import Session

from auth import get_current_user_with_tenant, get_db, UserWithTenant
from models import EndpointHealthSnapshot, Connector, Tenant
from .service import MonitorService

logger = logging.getLogger(__name__)


router = APIRouter(prefix="/monitor", tags=["monitor"])

@router.get("/endpoints")
def get_endpoints(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Get all endpoints data for Agentic Monitor."""
    svc = MonitorService(db)
    return svc.get_all_endpoints(ctx.tenant_id, auth_token=ctx.token)


@router.get("/endpoints/previews")
def get_endpoint_previews(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Get fast endpoint preview data for first paint in Agentic Monitor."""
    svc = MonitorService(db)
    return svc.get_endpoint_previews(ctx.tenant_id)


@router.get("/endpoints/{endpoint_id}")
def get_endpoint_details(
    endpoint_id: str,
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Get endpoint detail data for Agentic Monitor card enrichment."""
    svc = MonitorService(db)
    result = svc.get_endpoint_details(ctx.tenant_id, endpoint_id, auth_token=ctx.token)
    if not result:
        raise HTTPException(
            status_code=404,
            detail={
                "error": "endpoint_details_not_found",
                "message": f"No endpoint details found for endpoint_id={endpoint_id}",
                "endpoint_id": endpoint_id,
            },
        )
    return result


@router.get("/endpoints/jobs/lookup")
def get_endpoint_job_lookup(
    endpoint_id: str = Query(..., description="Endpoint ID"),
    connector_id: str = Query(..., description="Connector ID"),
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Proxy CARE endpoint job lookup."""
    svc = MonitorService(db)
    result = svc.get_endpoint_job_lookup(ctx.tenant_id, endpoint_id, connector_id, auth_token=ctx.token)
    if not result:
        raise HTTPException(status_code=502, detail="Failed to fetch endpoint job lookup")
    status = int(result.get("status") or 500)
    payload = result.get("data") or {}
    return JSONResponse(content=payload, status_code=status)


@router.get("/endpoints/jobs/{job_id}/report/all")
def download_endpoint_job_report(
    job_id: str,
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Proxy CARE endpoint job report download."""
    svc = MonitorService(db)
    result = svc.download_endpoint_job_report(ctx.tenant_id, job_id, auth_token=ctx.token)
    if not result:
        raise HTTPException(status_code=502, detail="Failed to fetch endpoint job report")
    status = int(result.get("status") or 500)
    content_type = result.get("content_type") or "application/json"
    body_text = result.get("body_text") or ""
    return Response(content=body_text, media_type=content_type, status_code=status)


@router.get("/test-data")
def test_data(db: Session = Depends(get_db)):
    """Test endpoint to check database data without authentication."""
    # Check if we have any data
    tenant_count = db.query(Tenant).count()
    connector_count = db.query(Connector).count()
    snapshot_count = db.query(EndpointHealthSnapshot).count()
    
    # Get some sample data
    sample_snapshots = (
        db.query(EndpointHealthSnapshot)
        .limit(5)
        .all()
    )
    
    snapshots_data = []
    for s in sample_snapshots:
        snapshots_data.append({
            "id": s.id,
            "tenant_id": s.tenant_id,
            "endpoint_name": s.endpoint_name,
            "health_status": s.health_status,
            "latency_ms": s.latency_ms,
            "health_percentage": s.health_percentage,
            "snapshot_timestamp": s.snapshot_timestamp.isoformat() if s.snapshot_timestamp else None
        })
    
    return {
        "database_stats": {
            "tenants": tenant_count,
            "connectors": connector_count,
            "snapshots": snapshot_count
        },
        "sample_snapshots": snapshots_data
    }


@router.get("/health")
def monitor_health():
    return {"ok": True, "module": "monitor"}


@router.get("/dashboard")
def get_dashboard(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """CARE dashboard stats — tenant resolved from JWT."""
    svc = MonitorService(db)
    return svc.get_dashboard_stats(ctx.tenant_id, auth_token=ctx.token)


@router.get("/dashboard/metrics")
def get_dashboard_metrics(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Backward-compatible alias for dashboard metrics."""
    svc = MonitorService(db)
    return svc.get_dashboard_stats(ctx.tenant_id, auth_token=ctx.token)


@router.get("/connectors")
def get_connector_health_summaries(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Per-connector health summary for the tenant."""
    svc = MonitorService(db)
    return svc.get_connector_health_summaries(ctx.tenant_id, auth_token=ctx.token)


@router.get("/connectors/{connector_id}/endpoints")
def get_connector_endpoints(
    connector_id: str,
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Detailed endpoint list for a specific connector.
    Tenant resolved from JWT — connector_id in path is a resource identifier only.
    """
    svc = MonitorService(db)
    return svc.get_connector_health(ctx.tenant_id, connector_id, auth_token=ctx.token)


@router.get("/scans")
def get_scan_history(
    connector_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """CARE scan history for the tenant."""
    svc = MonitorService(db)
    return svc.get_scan_history(ctx.tenant_id, connector_id=connector_id, auth_token=ctx.token)


@router.get("/reports")
def get_reports(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Recent monitoring reports for the current tenant."""
    svc = MonitorService(db)
    return svc.get_reports(ctx.tenant_id, auth_token=ctx.token)


@router.get("/reports/fifteen-day")
def get_fifteen_day_reports(
    limit: int = Query(4, ge=1, le=100),
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Monitoring reports from the last 15 days for the current tenant."""
    svc = MonitorService(db)
    return svc.get_fifteen_day_reports(ctx.tenant_id, limit=limit, auth_token=ctx.token)


@router.get("/reports/fifteen-day/{report_id}/download")
def download_fifteen_day_report(
    report_id: str,
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Download a specific 15-day report file."""
    svc = MonitorService(db)
    result = svc.download_fifteen_day_report(ctx.tenant_id, report_id, auth_token=ctx.token)
    if not result:
        raise HTTPException(
            status_code=404,
            detail={"error": "report_not_found", "message": f"No 15-day report found with id={report_id}"},
        )
    content, content_type, content_disposition = result
    headers = {}
    if content_disposition:
        headers["Content-Disposition"] = content_disposition
    else:
        headers["Content-Disposition"] = f"attachment; filename=fifteen-day-report-{report_id}.pdf"
    return Response(content=content, media_type=content_type, headers=headers)


@router.get("/diagnostic")
def get_diagnostic_report(
    care_endpoint_id: str = Query(..., description="CARE endpoint ID"),
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """CARE AI diagnostic report for a specific endpoint."""
    svc = MonitorService(db)
    result = svc.get_diagnostic_report(ctx.tenant_id, care_endpoint_id, auth_token=ctx.token)
    if not result:
        raise HTTPException(
            status_code=404,
            detail={
                "error": "diagnostic_report_not_found",
                "message": f"No diagnostic report found for care_endpoint_id={care_endpoint_id}",
                "care_endpoint_id": care_endpoint_id,
            },
        )
    return result


@router.get("/endpoints/{endpoint_id}/latest-report")
def get_latest_report(
    endpoint_id: str,
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Get latest report for a specific endpoint.
    
    SECURITY: Proxies to VM URL http://10.10.17.102:8001/api/endpoints/{id}/latest-report
    """
    svc = MonitorService(db)
    result = svc.get_latest_endpoint_report(ctx.tenant_id, endpoint_id, auth_token=ctx.token)
    
    if not result:
        return {
            "detail": "No reports found for this endpoint",
            "checks": []
        }
    
    return result


@router.get("/endpoints/{endpoint_id}/latest-report/download")
def download_latest_report(
    endpoint_id: str,
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Download latest report for a specific endpoint."""
    from fastapi.responses import HTMLResponse
    svc = MonitorService(db)
    result = svc.download_latest_endpoint_report(ctx.tenant_id, endpoint_id, auth_token=ctx.token)
    if not result:
        # No report found - return info message that frontend can detect
        return {"detail": f"No latest report found for endpoint '{endpoint_id}'. Run a scan first to generate a report."}

    # If result is a string (HTML), return as HTML response
    if isinstance(result, str):
        return HTMLResponse(content=result, media_type="text/html")

    return result


@router.get("/reports/all/download")
def download_all_reports(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Download aggregate reports for all endpoints.
    
    SECURITY: All VM endpoints proxied through ConnectX backend
    Returns binary file data for download
    """
    svc = MonitorService(db)
    report_data = svc.download_all_reports(ctx.tenant_id, auth_token=ctx.token)
    
    if not report_data:
        raise HTTPException(
            status_code=404,
            detail={
                "error": "reports_unavailable",
                "message": "No aggregate CARE reports are currently available for download",
            },
        )
    
    # Return binary data as file download
    return Response(
        content=report_data,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": "attachment; filename=care-aggregate-reports.zip"
        }
    )


@router.get("/reports/latest-job-id")
def get_latest_job_id(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Get latest job ID for report generation.
    
    SECURITY: Job ID is safe to expose - it's just an identifier
    """
    svc = MonitorService(db)
    job_id = svc.get_latest_job_id(ctx.tenant_id, auth_token=ctx.token)
    
    if not job_id:
        raise HTTPException(
            status_code=404,
            detail={
                "error": "latest_job_not_found",
                "message": "No CARE jobs are available to derive latest job id",
            },
        )
    
    return {"job_id": job_id}


@router.get("/endpoints/{endpoint_id}/pr-links")
def get_pr_links(
    endpoint_id: str,
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Get self-healing PR links for a specific endpoint.
    
    SECURITY: Proxies to CARE VM to fetch PR links for self-healing
    """
    svc = MonitorService(db)
    try:
        result = svc.get_pr_links(ctx.tenant_id, endpoint_id, auth_token=ctx.token)
        if not result:
            return {
                "pr_links": [],
                "message": "No PR links available for this endpoint"
            }
        return result
    except HTTPException as he:
        logger.error(f"PR-LINKS HTTPException: status={he.status_code}, detail={he.detail}")
        raise
    except Exception as e:
        logger.error(f"PR-LINKS Exception: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to fetch PR links")
