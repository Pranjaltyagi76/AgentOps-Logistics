"""Failure items across runs, with counts to filter by (failure analysis).

Covers the same runs and reports as the dashboard's failure types: scored runs in scope, and the
current failure report of each. Every breakdown applies all filters except its own, so choosing one
failure type still shows how many items the others have.

Demo viewers get the fields the per-run report already gives them. `diagnosis` can name expected
values, so it is not even read for them, and no filter looks inside it: a filter that did would
let a viewer guess the hidden text from the counts.
"""

import base64
import binascii
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.services.dashboard.service import CURRENT, SCORED, rows
from app.services.dashboard.trends import window_start

_RUNS = f"FROM runs r {CURRENT} WHERE {SCORED}"
_ITEMS = (
    f"FROM runs r {CURRENT} JOIN failure_reports f ON f.evaluation_id = e.id "
    f"AND f.diagnoser_version = e.diagnoser_version WHERE {SCORED}"
)
_COUNTS = (
    "count(*) AS items, count(*) FILTER (WHERE f.is_primary) AS main_findings, "
    "count(DISTINCT r.id) AS runs"
)
_SEVERITY_ORDER = "array_position(ARRAY['critical','high','medium','low'], f.severity::text)"

# Filter name -> condition. Values are always bound parameters.
_RUN_FILTERS = {
    "since": "r.created_at >= :since",
    "agent_name": "r.agent_name = :agent_name",
    "agent_version": "r.agent_version = :agent_version",
    "scenario_key": "r.scenario_key = :scenario_key",
}
_ITEM_FILTERS = {
    "failure_type": "f.failure_type = :failure_type",
    "severity": "f.severity = :severity",
    "likely_stage": "f.likely_stage = :likely_stage",
    "main_only": "f.is_primary",
}


@dataclass(frozen=True)
class FailureFilters:
    days: int | None = None  # None = all time
    failure_type: str | None = None
    severity: str | None = None
    likely_stage: str | None = None
    agent_name: str | None = None
    agent_version: int | None = None
    scenario_key: str | None = None
    main_only: bool = False
    include_demo: bool = True
    include_visitors: bool = False

    def params(self) -> dict[str, Any]:
        """Bound values of the filters that are on."""
        values = {
            "since": window_start(self.days) if self.days else None,
            "failure_type": self.failure_type,
            "severity": self.severity,
            "likely_stage": self.likely_stage,
            "agent_name": self.agent_name,
            "agent_version": self.agent_version,
            "scenario_key": self.scenario_key,
            "main_only": self.main_only or None,
        }
        return {k: v for k, v in values.items() if v is not None}


def _where(conditions: dict[str, str], active: dict[str, Any], *skip: str) -> str:
    return "".join(f" AND {sql}" for k, sql in conditions.items() if k in active and k not in skip)


def _encode_cursor(row: dict[str, Any]) -> str:
    raw = f"{row['created_at'].isoformat()}|{row['run_id']}|{row['position']}"
    return base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")


def _decode_cursor(cursor: str) -> dict[str, Any]:
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
        created, run_id, position = raw.split("|")
        return {
            "c_created": datetime.fromisoformat(created),
            "c_run": uuid.UUID(run_id),
            "c_position": int(position),
        }
    except (binascii.Error, UnicodeDecodeError, ValueError) as exc:
        raise AppError("Invalid cursor", code="invalid_cursor") from exc


def list_failures(
    db: Session,
    filters: FailureFilters,
    *,
    owner: bool,
    limit: int = 25,
    cursor: str | None = None,
) -> dict[str, Any]:
    active = filters.params()
    params = {
        "include_demo": filters.include_demo,
        "include_visitors": filters.include_visitors,
        **active,
    }
    all_filters = {**_RUN_FILTERS, **_ITEM_FILTERS}
    where = _where(all_filters, active)

    def breakdown(columns: str, *own: str, order: str = "items DESC, 1") -> list[dict[str, Any]]:
        return rows(
            db,
            f"SELECT {columns}, {_COUNTS} {_ITEMS}{_where(all_filters, active, *own)} "
            f"GROUP BY {', '.join(str(i + 1) for i in range(columns.count(',') + 1))} "
            f"ORDER BY {order}",
            params,
        )

    after = ""
    page = dict(params, page_size=limit + 1)
    if cursor:
        page |= _decode_cursor(cursor)
        after = (
            " AND ((r.created_at, r.id) < (:c_created, :c_run) OR "
            "(r.created_at = :c_created AND r.id = :c_run AND f.position > :c_position))"
        )
    items = rows(
        db,
        "SELECT r.id AS run_id, f.position, f.is_primary AS primary, f.failure_type, f.severity, "
        "f.likely_stage, f.confidence, f.summary, f.debugging_recommendation, f.assertion_ids, "
        f"f.trace_refs, {'f.diagnosis' if owner else 'NULL'} AS diagnosis, r.scenario_key, "
        "r.scenario_version, r.agent_name, r.agent_version, r.provider, r.verdict, r.is_demo, "
        f"r.created_at {_ITEMS}{where}{after} "
        "ORDER BY r.created_at DESC, r.id DESC, f.position LIMIT :page_size",
        page,
    )
    run_where = _where(_RUN_FILTERS, active)
    checked = rows(
        db,
        "SELECT count(*) AS scored_runs, "
        "count(*) FILTER (WHERE e.diagnoser_version IS NULL) AS undiagnosed_runs "
        f"{_RUNS}{run_where}",
        params,
    )[0]
    return {
        "include_demo": filters.include_demo,
        "include_visitors": filters.include_visitors,
        "totals": {**rows(db, f"SELECT {_COUNTS} {_ITEMS}{where}", params)[0], **checked},
        "by_type": breakdown("f.failure_type AS key", "failure_type"),
        "by_severity": breakdown("f.severity AS key", "severity", order=f"min({_SEVERITY_ORDER})"),
        "by_stage": breakdown("f.likely_stage AS key", "likely_stage"),
        "by_scenario": breakdown("r.scenario_key AS key", "scenario_key"),
        "by_agent": breakdown(
            "r.agent_name, r.agent_version", "agent_name", "agent_version", order="1, 2"
        ),
        "items": items[:limit],
        "next_cursor": _encode_cursor(items[limit - 1]) if len(items) > limit else None,
        "shows_details": owner,
    }
