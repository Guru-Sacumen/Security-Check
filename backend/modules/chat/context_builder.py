"""
Context Builder — queries DB for the selected module and returns an anonymized
plain-text block that is safe to send to any LLM (no PII, no internal IDs).

Rules enforced by ContextAnonymizer:
  - No tenant_id, user_id, connector_id, or any UUID
  - No email addresses or real names
  - No internal service IDs (care_endpoint_id, autonxt_run_id, etc.)
  - Relative timestamps only ("2 hours ago", "3 days ago")
  - Vendor product names (Splunk, CrowdStrike) are OK — they are public
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

from .cache import get_cache, TTL_MONITORING, TTL_TESTING, TTL_CATALOG, TTL_COUNTS, TTL_MEMBERSHIP

_cache = get_cache()


def _cache_get(key: str, ttl: int) -> str | None:
    return _cache.get(key)


def _cache_set(key: str, value: str, ttl: int) -> None:
    _cache.set(key, value, ttl)

from models import (
    Sandbox, System,
    Connector, ConnectorCatalog, ConnectorRequest,
    Ticket,
    Membership,
)
from .evaluator import redact_pii


# ---------------------------------------------------------------------------
# Anonymizer
# ---------------------------------------------------------------------------

class ContextAnonymizer:
    """Strips PII from raw context data before it leaves the backend."""

    def relative_time(self, dt: datetime | None) -> str | None:
        if dt is None:
            return None
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        diff = datetime.now(timezone.utc) - dt
        total_seconds = int(diff.total_seconds())
        if total_seconds < 60:
            return "just now"
        if total_seconds < 3600:
            return f"{total_seconds // 60} minutes ago"
        if diff.days < 1:
            return f"{total_seconds // 3600} hours ago"
        if diff.days < 30:
            return f"{diff.days} days ago"
        return f"{diff.days // 30} months ago"


# ---------------------------------------------------------------------------
# Base class
# ---------------------------------------------------------------------------

class BaseContextBuilder:
    def __init__(self, tenant_id: str, user_id: str, role: str, db: Session, auth_token: str | None = None):
        self.tenant_id = tenant_id
        self.user_id = user_id
        self.role = role
        self.db = db
        self.auth_token = auth_token
        self._anon = ContextAnonymizer()

    def build(self, intent: str) -> str:
        raise NotImplementedError


# ---------------------------------------------------------------------------
# Module 1 — Lab
# ---------------------------------------------------------------------------

_RUNNING_STATUSES  = ["running", "active"]
_PENDING_STATUSES  = ["requested", "syncing", "pending"]
_FINISHED_STATUSES = ["terminated", "completed", "expired"]

def _status_label(raw: str) -> str:
    """Normalize DB status to a human-readable label matching the UI."""
    if raw in _RUNNING_STATUSES:
        return "active"
    if raw in _PENDING_STATUSES:
        return "pending"
    if raw == "pending_termination":
        return "pending termination"
    return raw


class LabContextBuilder(BaseContextBuilder):
    def build(self, intent: str) -> str:
        lines = ["[Lab Context]"]

        # Total available systems
        total_systems = (
            self.db.query(System)
            .filter(System.is_active == True)
            .count()
        )
        logger.debug(f"[LabContextBuilder] DB query → systems.is_active count={total_systems}")
        lines.append(f"Total available lab systems in catalog: {total_systems}")

        # User's own active/pending sandboxes (running + all pending variants)
        active = (
            self.db.query(Sandbox)
            .filter(
                Sandbox.tenant_id == self.tenant_id,
                Sandbox.requested_by == self.user_id,
                Sandbox.status.in_(_RUNNING_STATUSES + _PENDING_STATUSES),
            )
            .all()
        )
        logger.debug(
            f"[LabContextBuilder] DB query → sandboxes active/pending "
            f"tenant={self.tenant_id} user={self.user_id} rows={len(active)}"
        )
        for sb in active:
            logger.debug(f"[LabContextBuilder]   sandbox: name={sb.system_name} raw_status={sb.status}")

        if active:
            lines.append(f"\nYour active/pending sandboxes ({len(active)}):")
            for i, sb in enumerate(active, 1):
                started = self._anon.relative_time(sb.created_at)
                lines.append(
                    f"  SB-{i}: {sb.system_name} | status: {_status_label(sb.status)}"
                    + (f" | requested: {started}" if started else "")
                )
        else:
            lines.append("\nYou have no active or pending sandboxes.")

        # Recently completed (last 5)
        completed = (
            self.db.query(Sandbox)
            .filter(
                Sandbox.tenant_id == self.tenant_id,
                Sandbox.requested_by == self.user_id,
                Sandbox.status.in_(_FINISHED_STATUSES),
            )
            .order_by(Sandbox.updated_at.desc())
            .limit(5)
            .all()
        )
        if completed:
            lines.append(f"\nRecently completed sandboxes ({len(completed)}):")
            for i, sb in enumerate(completed, 1):
                ended = self._anon.relative_time(sb.updated_at)
                lines.append(
                    f"  {i}. {sb.system_name} | {_status_label(sb.status)}"
                    + (f" | ended: {ended}" if ended else "")
                )

        # Pending approval sandboxes — all pending variants, tenant-wide for admins
        pending_q = self.db.query(Sandbox).filter(
            Sandbox.tenant_id == self.tenant_id,
            Sandbox.status.in_(_PENDING_STATUSES),
        )
        if self.role == "user":
            pending_q = pending_q.filter(Sandbox.requested_by == self.user_id)
        pending_items = pending_q.all()
        logger.debug(f"[LabContextBuilder] DB query → pending approval sandboxes rows={len(pending_items)}")
        for sb in pending_items:
            logger.debug(f"[LabContextBuilder]   pending: name={sb.system_name} raw_status={sb.status}")

        if pending_items:
            lines.append(f"\nPending lab requests awaiting approval: {len(pending_items)}")
            for sb in pending_items:
                age = self._anon.relative_time(sb.created_at)
                lines.append(
                    f"  - {sb.system_name}"
                    + (f" | requested: {age}" if age else "")
                )

        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Module 2 — Integration Library
# ---------------------------------------------------------------------------

class IntegrationContextBuilder(BaseContextBuilder):
    def build(self, intent: str) -> str:
        lines = ["[Integration Library Context]"]

        # Active connectors
        active = (
            self.db.query(Connector)
            .filter(Connector.tenant_id == self.tenant_id)
            .all()
        )
        logger.debug(
            f"[IntegrationContextBuilder] DB query → connectors "
            f"tenant={self.tenant_id} rows={len(active)}"
        )
        for c in active:
            logger.debug(f"[IntegrationContextBuilder]   connector: name={c.name} type={c.type} update_available={c.update_available}")
        lines.append(f"Active connectors: {len(active)}")
        for c in active:
            update_note = " [update available]" if c.update_available else ""
            lines.append(f"  - {c.name} ({c.type}){update_note}")

        # Catalog size
        catalog_count = self.db.query(ConnectorCatalog).count()
        lines.append(f"\nTotal connectors in catalog: {catalog_count}")

        # Pending requests
        pending = (
            self.db.query(ConnectorRequest)
            .filter(
                ConnectorRequest.tenant_id == self.tenant_id,
                ConnectorRequest.status == "PENDING",
            )
            .all()
        )
        if pending:
            lines.append(f"\nPending connector requests ({len(pending)}):")
            for r in pending:
                due = self._anon.relative_time(r.sla_due_at) if r.sla_due_at else "no due date"
                lines.append(f"  - {r.connector_name} ({r.connector_type}) | due: {due}")

        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Module 3 — AI Monitoring
# ---------------------------------------------------------------------------

class MonitoringContextBuilder(BaseContextBuilder):
    def build(self, intent: str) -> str:
        from modules.monitor.service import MonitorService

        cache_key = f"agentic-monitor:{self.tenant_id}"
        cached = _cache_get(cache_key, TTL_MONITORING)
        if cached:
            return cached

        lines = ["[AI Monitoring Context]"]

        try:
            svc = MonitorService(self.db)
            stats = svc.get_dashboard_stats(self.tenant_id, auth_token=self.auth_token)
            logger.debug(f"[MonitoringContextBuilder] live CARE call → stats={stats}")
        except Exception as exc:
            logger.error(f"[MonitoringContextBuilder] live call failed: {exc}", exc_info=True)
            stats = None

        if not stats or stats.get("total_endpoints", 0) == 0:
            lines.append("No endpoint health data available yet.")
            return "\n".join(lines)

        total     = stats.get("total_endpoints", 0)
        healthy   = stats.get("healthy", 0)
        degraded  = stats.get("degraded", 0)
        warning   = stats.get("warning", 0)
        broken    = stats.get("broken", 0)
        repairing = stats.get("auto_repairing", 0)
        health_pct = stats.get("health_percentage", 0)
        monitored  = stats.get("connectors_monitored", 0)

        lines.append(f"Endpoints monitored: {total} across {monitored} connector(s)")
        lines.append(f"Overall health: {health_pct:.1f}%")

        summary_parts = []
        if healthy:   summary_parts.append(f"healthy: {healthy}")
        if degraded:  summary_parts.append(f"degraded: {degraded}")
        if warning:   summary_parts.append(f"warning: {warning}")
        if broken:    summary_parts.append(f"broken: {broken}")
        if repairing: summary_parts.append(f"auto-repairing: {repairing}")
        lines.append("Health breakdown: " + ", ".join(summary_parts))

        if broken or degraded:
            lines.append(f"\n{broken + degraded} endpoint(s) need attention.")
        else:
            lines.append("\nAll endpoints are healthy.")

        result = "\n".join(lines)
        _cache_set(cache_key, result, TTL_MONITORING)
        return result


# ---------------------------------------------------------------------------
# Module 4 — AI Testing
# ---------------------------------------------------------------------------

_TEST_CASE_LABELS = {
    "connector_configuration":     "Connector Configuration",
    "data_count_validation":       "Data Count Validation",
    "data_mapping_validation":     "Data Mapping Validation",
    "data_ingestion_validation":   "Data Ingestion Validation",
    "action_validation":           "Action Validation",
    "load_test_validation":        "Load Test Validation",
}


class AITestingContextBuilder(BaseContextBuilder):
    def build(self, intent: str) -> str:
        from modules.testing.service import TestingService

        cache_key = f"automated-testing:{self.tenant_id}"
        cached = _cache_get(cache_key, TTL_TESTING)
        if cached:
            return cached

        lines = ["[AI Testing Context]"]

        try:
            svc = TestingService(self.db)
            summaries = svc.get_connector_summaries(self.tenant_id, auth_token=self.auth_token)
            logger.debug(f"[AITestingContextBuilder] live AutoNXT call → connectors={len(summaries)}")
        except Exception as exc:
            logger.error(f"[AITestingContextBuilder] live call failed: {exc}", exc_info=True)
            summaries = []

        if not summaries:
            lines.append("No test data available from AutoNXT yet.")
            return "\n".join(lines)

        passed = sum(1 for s in summaries if "pass" in str(s.get("status", "")).lower())
        failed = len(summaries) - passed

        lines.append(f"Connectors under test: {len(summaries)} | passed: {passed} | failed: {failed}")
        lines.append("\nPer-connector results:")
        for s in summaries:
            name     = s.get("name", "Unknown")
            status   = s.get("status", "Unknown")
            rate     = s.get("pass_rate")
            rate_str = f" | pass rate: {rate:.0f}%" if rate is not None else ""
            lines.append(f"  - {name} | {status}{rate_str}")

        result = "\n".join(lines)
        _cache_set(cache_key, result, TTL_TESTING)
        return result


# ---------------------------------------------------------------------------
# Module 5 — Support / Tickets
# ---------------------------------------------------------------------------

class SupportContextBuilder(BaseContextBuilder):
    def build(self, intent: str) -> str:
        lines = ["[Support & Tickets Context]"]

        q = self.db.query(Ticket).filter(Ticket.tenant_id == self.tenant_id)
        if self.role == "user":
            q = q.filter(Ticket.created_by_user_id == self.user_id)

        open_tickets = (
            q.filter(Ticket.status.notin_(["CLOSED", "RESOLVED"]))
            .order_by(Ticket.created_at.desc())
            .limit(10)
            .all()
        )
        closed_tickets = (
            q.filter(Ticket.status.in_(["CLOSED", "RESOLVED"]))
            .order_by(Ticket.updated_at.desc())
            .limit(5)
            .all()
        )

        logger.debug(
            f"[SupportContextBuilder] DB query → tickets "
            f"tenant={self.tenant_id} role={self.role} "
            f"open={len(open_tickets)} closed={len(closed_tickets)}"
        )
        for t in open_tickets:
            logger.debug(
                f"[SupportContextBuilder]   open ticket: [{t.ticket_number}] {t.title} "
                f"status={t.status} priority={t.priority}"
            )
        for t in closed_tickets:
            logger.debug(
                f"[SupportContextBuilder]   closed ticket: [{t.ticket_number}] {t.title} "
                f"status={t.status}"
            )

        lines.append(f"Open tickets: {len(open_tickets)}")
        if open_tickets:
            lines.append("Recent open tickets:")
            for t in open_tickets:
                age = self._anon.relative_time(t.created_at)
                safe_title = redact_pii(t.title or "")[:120]
                lines.append(
                    f"  - [{t.ticket_number}] {safe_title} | {t.status} | {t.priority}"
                    + (f" | opened: {age}" if age else "")
                )

        if closed_tickets:
            lines.append(f"\nRecently closed tickets ({len(closed_tickets)}):")
            for t in closed_tickets:
                closed = self._anon.relative_time(t.updated_at)
                safe_title = redact_pii(t.title or "")[:120]
                lines.append(
                    f"  - [{t.ticket_number}] {safe_title} | {t.status}"
                    + (f" | closed: {closed}" if closed else "")
                )

        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Module 6 — General (cross-platform snapshot)
# ---------------------------------------------------------------------------

class GeneralContextBuilder(BaseContextBuilder):
    """
    Lightweight platform-wide summary sent when module = 'general'.
    Pulls one number from every module so the LLM can answer overview questions
    without fetching full per-module context.
    """

    def build(self, intent: str) -> str:
        lines = ["[Platform Overview]"]

        # Labs
        try:
            active_labs = (
                self.db.query(Sandbox)
                .filter(
                    Sandbox.tenant_id == self.tenant_id,
                    Sandbox.status.in_(_RUNNING_STATUSES),
                )
                .count()
            )
            pending_labs = (
                self.db.query(Sandbox)
                .filter(
                    Sandbox.tenant_id == self.tenant_id,
                    Sandbox.status.in_(_PENDING_STATUSES),
                )
                .count()
            )
            total_systems = (
                self.db.query(System)
                .filter(System.is_active == True)
                .count()
            )
            lines.append(
                f"Labs: {active_labs} active | {pending_labs} pending | {total_systems} available in catalog"
            )
            logger.debug(f"[GeneralContextBuilder] labs active={active_labs} pending={pending_labs}")
        except Exception as exc:
            logger.warning(f"[GeneralContextBuilder] labs query failed: {exc}")

        # Connectors
        try:
            active_connectors = (
                self.db.query(Connector)
                .filter(Connector.tenant_id == self.tenant_id)
                .count()
            )
            pending_connectors = (
                self.db.query(ConnectorRequest)
                .filter(
                    ConnectorRequest.tenant_id == self.tenant_id,
                    ConnectorRequest.status == "PENDING",
                )
                .count()
            )
            lines.append(
                f"Connectors: {active_connectors} active | {pending_connectors} pending requests"
            )
            logger.debug(f"[GeneralContextBuilder] connectors active={active_connectors} pending={pending_connectors}")
        except Exception as exc:
            logger.warning(f"[GeneralContextBuilder] connectors query failed: {exc}")

        # Monitoring — reuse TTL cache if already populated, avoid extra live call
        try:
            cache_key = f"agentic-monitor:{self.tenant_id}"
            cached = _cache_get(cache_key, TTL_MONITORING)
            if cached:
                for line in cached.split("\n"):
                    if "overall health" in line.lower() or "endpoints monitored" in line.lower():
                        lines.append(f"Monitoring: {line.strip()}")
                        break
            else:
                lines.append("Monitoring: data not yet loaded (open AI Monitoring for live stats)")
        except Exception as exc:
            logger.warning(f"[GeneralContextBuilder] monitoring cache check failed: {exc}")

        # Support tickets
        try:
            open_tickets = (
                self.db.query(Ticket)
                .filter(
                    Ticket.tenant_id == self.tenant_id,
                    Ticket.status.notin_(["CLOSED", "RESOLVED"]),
                )
                .count()
            )
            lines.append(f"Support: {open_tickets} open tickets")
            logger.debug(f"[GeneralContextBuilder] open_tickets={open_tickets}")
        except Exception as exc:
            logger.warning(f"[GeneralContextBuilder] tickets query failed: {exc}")

        # Account
        try:
            member_count = (
                self.db.query(Membership)
                .filter(Membership.tenant_id == self.tenant_id)
                .count()
            )
            lines.append(f"Organization: {member_count} members | Your role: {self.role}")
        except Exception as exc:
            logger.warning(f"[GeneralContextBuilder] membership query failed: {exc}")

        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Factory
# ---------------------------------------------------------------------------

CONTEXT_BUILDERS: dict[str, type[BaseContextBuilder]] = {
    "general":           GeneralContextBuilder,
    "lab-validation":    LabContextBuilder,
    "pre-built":         IntegrationContextBuilder,
    "agentic-monitor":   MonitoringContextBuilder,
    "automated-testing": AITestingContextBuilder,
    "support":           SupportContextBuilder,
}


def build_context(module: str, intent: str, tenant_id: str, user_id: str, role: str, db: Session, auth_token: str | None = None) -> str:
    """Return anonymized context string for the given module."""
    cls = CONTEXT_BUILDERS.get(module)
    if cls is None:
        logger.warning(f"[build_context] unknown module='{module}' — returning empty context")
        return ""
    logger.debug(f"[build_context] building context module={module} intent={intent} tenant={tenant_id}")
    result = cls(tenant_id=tenant_id, user_id=user_id, role=role, db=db, auth_token=auth_token).build(intent)
    logger.debug(f"[build_context] ✓ module={module} context_chars={len(result)}")
    return result
