# modules/testing/router.py - AutoNXT integration router
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from auth import get_current_user_with_tenant, get_db, UserWithTenant
from models import RoleEnum, Membership
from .service import TestingService
from .schemas import TriggerTestRequest


router = APIRouter(prefix="/testing", tags=["testing"])


def _require_can_run_tests(ctx: UserWithTenant, db: Session) -> None:
    """Raise 403 if user does not have permission to trigger tests.
    RBAC: super_admin → YES | org_admin (ADMIN) → YES | org_user (MEMBER/VIEWER) → NO
    """
    if ctx.user.superadmin:
        return
    if ctx.tenant_id:
        membership = (
            db.query(Membership)
            .filter(
                Membership.tenant_id == ctx.tenant_id,
                Membership.user_id == ctx.user.id,
            )
            .first()
        )
        if membership and membership.role == RoleEnum.ADMIN:
            return
    raise HTTPException(status_code=403, detail="Insufficient permissions to run automated tests")


@router.get("/health")
def testing_health():
    return {"ok": True, "module": "testing"}


@router.get("/connectors")
def get_connector_summaries(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Per-connector test summary for the tenant."""
    svc = TestingService(db)
    return svc.get_connector_summaries(ctx.tenant_id, auth_token=ctx.token)


@router.get("/exception-report")
def download_exception_report(
    connection_name: str = Query(..., description="Connection name (e.g., sacunxt_qa)"),
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Download exception report for the configured platform."""
    svc = TestingService(db)
    report = svc.download_exception_report(connection_name, auth_token=ctx.token)
    if not report:
        raise HTTPException(
            status_code=502,
            detail="AutoNXT exception report unavailable",
        )

    headers = {}
    if report.get("content_disposition"):
        headers["Content-Disposition"] = report["content_disposition"]

    return Response(
        content=report["content"],
        media_type=report.get("content_type", "text/html"),
        headers=headers,
    )


@router.get("/connector-report/{report_id}")
def download_connector_report(
    report_id: str,
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Download individual connector report from AutoNXT."""
    svc = TestingService(db)
    report = svc.download_connector_report(report_id, auth_token=ctx.token)
    if not report:
        raise HTTPException(
            status_code=502,
            detail="AutoNXT connector report unavailable",
        )

    headers = {}
    if report.get("content_disposition"):
        headers["Content-Disposition"] = report["content_disposition"]

    return Response(
        content=report["content"],
        media_type=report.get("content_type", "text/html"),
        headers=headers,
    )


@router.get("/executive-report")
def download_executive_report(
    connection_name: str = Query(..., description="Connection name (e.g., sacunxt_qa)"),
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Download executive report for the configured platform."""
    svc = TestingService(db)
    report = svc.download_executive_report(connection_name, auth_token=ctx.token)
    if not report:
        raise HTTPException(
            status_code=502,
            detail="AutoNXT executive report unavailable",
        )

    headers = {}
    if report.get("content_disposition"):
        headers["Content-Disposition"] = report["content_disposition"]

    return Response(
        content=report["content"],
        media_type=report.get("content_type", "text/html"),
        headers=headers,
    )


@router.get("/stats")
def get_testing_stats(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Aggregate testing statistics for overview dashboards."""
    svc = TestingService(db)
    return svc.get_testing_stats(ctx.tenant_id, auth_token=ctx.token)


@router.get("/executions")
def list_executions(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Paginated list of test executions for the current tenant."""
    svc = TestingService(db)
    return svc.list_executions(ctx.tenant_id, page=page, limit=limit)


@router.get("/executions/{execution_id}")
def get_execution_detail(
    execution_id: str,
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Detail view for a single test execution."""
    svc = TestingService(db)
    detail = svc.get_execution_detail(execution_id, ctx.tenant_id, auth_token=ctx.token)
    if not detail:
        raise HTTPException(
            status_code=404,
            detail={
                "error": "test_execution_not_found",
                "message": f"No test execution found for execution_id={execution_id}",
                "execution_id": execution_id,
            },
        )
    return detail


@router.post("/run")
def trigger_test(
    payload: TriggerTestRequest,
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Trigger an AutoNXT test run.
    RBAC: super_admin and org_admin only — org_user is denied.
    """
    _require_can_run_tests(ctx, db)
    if not ctx.tenant_id:
        raise HTTPException(status_code=400, detail="No tenant context — cannot trigger test")
    svc = TestingService(db)
    return svc.trigger_test(
        tenant_id=ctx.tenant_id,
        connector_id=payload.connector_id,
        execution_type=payload.execution_type,
        user_id=ctx.user.id,
        auth_token=ctx.token,
    )


@router.get("/platforms")
def get_platforms(
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Get all platforms from AutoNXT local instance.
    
    PURPOSE: Retrieve platform list for display in testing dashboard
    SECURITY: Platforms are tenant-agnostic but require authentication
    """
    svc = TestingService(db)
    return {"platforms": svc.get_platforms(auth_token=ctx.token)}


@router.get("/connector-testcase-results")
def get_connector_testcase_results(
    connector_id: str = Query(..., description="Connector ID"),
    connection_name: str = Query(..., description="Connection name (e.g., levelblue_qa)"),
    db: Session = Depends(get_db),
    ctx: UserWithTenant = Depends(get_current_user_with_tenant),
):
    """Get connector testcase results from AutoNXT.
    
    PURPOSE: Retrieve testcase results URL from AutoNXT service
    """
    svc = TestingService(db)
    result = svc.get_connector_testcase_results(connector_id, connection_name, auth_token=ctx.token)
    if result is None:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "autonxt_unavailable",
                "message": "AutoNXT service is unavailable or returned no data",
            },
        )
    return result
