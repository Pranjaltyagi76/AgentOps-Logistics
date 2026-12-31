"""Dashboard trends: the KPIs of service.py per UTC day or week, by when a run was created.

Same conventions as service.py: visitors' runs count only when asked for, platform errors stay out
of every rate, and a rate with nothing to divide by is None. A day without runs is returned with
0 runs and None for every rate, so a chart shows a gap and not a drop to zero.
"""

from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Literal

from sqlalchemy.orm import Session

from app.services.dashboard.service import SCOPE, SCORED, rounded, rows

Bucket = Literal["day", "week"]

_BUCKET = "date_trunc(:bucket, r.created_at AT TIME ZONE 'UTC')::date"
_MEASURES = (
    "count(*) AS runs, "
    f"count(*) FILTER (WHERE {SCORED}) AS scored, "
    "count(*) FILTER (WHERE r.verdict = 'PASS') AS passed, "
    "count(*) FILTER (WHERE r.verdict = 'FAIL') AS failed, "
    "count(*) FILTER (WHERE r.verdict = 'FAILED_POLICY') AS failed_policy, "
    "count(*) FILTER (WHERE r.verdict = 'ERROR') AS platform_errors, "
    f"count(*) FILTER (WHERE {SCORED} AND r.policy_failed) AS policy_violations, "
    f"avg(CASE WHEN r.verdict = 'PASS' THEN 1.0 ELSE 0.0 END) FILTER (WHERE {SCORED}) "
    "AS pass_rate, "
    "avg(CASE WHEN e.task_success THEN 1.0 ELSE 0.0 END) "
    f"FILTER (WHERE {SCORED} AND e.id IS NOT NULL) AS task_success_rate, "
    f"avg(r.score) FILTER (WHERE {SCORED}) AS mean_score, "
    "avg(r.latency_ms) FILTER (WHERE r.status = 'completed')::float AS mean_latency_ms"
)
_FROM = (
    "FROM runs r LEFT JOIN evaluation_results e ON e.run_id = r.id "
    "AND e.evaluator_version = r.versions_json->>'evaluator' "
    f"WHERE {SCOPE} AND r.created_at >= :start AND r.created_at < :end"
)

POINTS_SQL = f"SELECT {_BUCKET} AS date, {_MEASURES} {_FROM} GROUP BY 1 ORDER BY 1"
AGENT_POINTS_SQL = (
    f"SELECT r.agent_name, r.agent_version, r.provider, {_BUCKET} AS date, {_MEASURES} {_FROM} "
    "GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4"
)
PERIOD_SQL = f"SELECT {_MEASURES} {_FROM}"

_UNITS = {
    "pass_rate": "rate",
    "task_success_rate": "rate",
    "mean_score": "ms",  # 0-100, one decimal
    "mean_latency_ms": "ms",
}
_COUNTS = (
    "runs",
    "scored",
    "passed",
    "failed",
    "failed_policy",
    "platform_errors",
    "policy_violations",
)
_NO_RUNS: dict[str, Any] = {**dict.fromkeys(_COUNTS, 0), **dict.fromkeys(_UNITS)}


def window_start(days: int, today: date | None = None) -> datetime:
    """Midnight UTC of the first of the last `days` days; today is the last of them."""
    today = today or datetime.now(UTC).date()
    return datetime.combine(today - timedelta(days=days - 1), time.min, tzinfo=UTC)


def _measures(row: dict[str, Any]) -> dict[str, Any]:
    return {k: rounded(row[k], _UNITS[k]) if k in _UNITS else row[k] for k in _NO_RUNS}


def _buckets(first: date, last: date, bucket: Bucket) -> list[date]:
    if bucket == "week":
        first -= timedelta(days=first.weekday())  # Monday, as date_trunc('week') does
    step = timedelta(days=7 if bucket == "week" else 1)
    return [first + step * i for i in range((last - first) // step + 1)]


def trends(
    db: Session,
    *,
    days: int = 30,
    bucket: Bucket = "day",
    include_demo: bool = True,
    include_visitors: bool = False,
    today: date | None = None,
) -> dict[str, Any]:
    start = window_start(days, today)
    end = start + timedelta(days=days)
    scope = {"include_demo": include_demo, "include_visitors": include_visitors}
    window = {**scope, "start": start, "end": end}
    dates = _buckets(start.date(), (end - timedelta(days=1)).date(), bucket)

    def series(found: list[dict[str, Any]]) -> list[dict[str, Any]]:
        by_date = {row["date"]: _measures(row) for row in found}
        return [{"date": d, **by_date.get(d, _NO_RUNS)} for d in dates]

    agents: dict[tuple[str, int, str], list[dict[str, Any]]] = {}
    for row in rows(db, AGENT_POINTS_SQL, {**window, "bucket": bucket}):
        key = (row["agent_name"], row["agent_version"], row["provider"])
        agents.setdefault(key, []).append(row)
    previous = {**scope, "start": start - timedelta(days=days), "end": start}
    return {
        "days": days,
        "bucket": bucket,
        "start_date": start.date(),
        "end_date": (end - timedelta(days=1)).date(),
        **scope,
        "current": _measures(rows(db, PERIOD_SQL, window)[0]),
        "previous": _measures(rows(db, PERIOD_SQL, previous)[0]),
        "points": series(rows(db, POINTS_SQL, {**window, "bucket": bucket})),
        "agents": [
            {
                "agent_name": name,
                "agent_version": version,
                "provider": provider,
                "points": series(found),
            }
            for (name, version, provider), found in agents.items()
        ],
        "queries": {"period": PERIOD_SQL, "points": POINTS_SQL, "agents": AGENT_POINTS_SQL},
    }
