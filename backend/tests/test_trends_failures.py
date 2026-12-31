"""Dashboard trends and the cross-run failure list over the golden MVP suites (database)."""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.db.models import EvaluationResult, FailureReport, Run
from app.services.dashboard.trends import trends, window_start
from tests.helpers import RUNS, H
from tests.test_suites import completed_suite_run

pytestmark = pytest.mark.db

TRENDS = "/api/v1/dashboard/trends"
FAILURES = "/api/v1/failures"
RATES = ("pass_rate", "task_success_rate", "mean_score", "mean_latency_ms")


def day(n: int) -> date:
    """n days before today, in UTC."""
    return datetime.now(UTC).date() - timedelta(days=n)


def move(db: Session, suite_run: dict[str, Any], when: datetime) -> None:
    ids = [uuid.UUID(r["run_id"]) for r in suite_run["results"]]
    db.execute(update(Run).where(Run.id.in_(ids)).values(created_at=when))


def noon(n: int) -> datetime:
    return datetime.combine(day(n), datetime.min.time(), tzinfo=UTC) + timedelta(hours=12)


@pytest.fixture
def suites(
    api: TestClient,
    owner_headers: H,
    ids: dict[str, uuid.UUID],
    suite_id: uuid.UUID,
    db_session: Session,
) -> dict[str, dict[str, Any]]:
    """v1 (all pass) ran 5 days ago, v2-flawed (2 of 10 pass) yesterday."""
    found = {
        "v1": completed_suite_run(api, owner_headers, suite_id, ids["rule-based-v1"]),
        "v2": completed_suite_run(api, owner_headers, suite_id, ids["rule-based-v2-flawed"]),
    }
    move(db_session, found["v1"], noon(5))
    move(db_session, found["v2"], noon(1))
    return found


def get(api: TestClient, headers: H, url: str, **params: Any) -> dict[str, Any]:
    response = api.get(url, params=params, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


# --- trends ------------------------------------------------------------------------------------


def test_daily_trends_match_hand_computed_values(
    api: TestClient, viewer_headers: H, suites: dict
) -> None:
    body = get(api, viewer_headers, TRENDS, days=7)
    assert (body["start_date"], body["end_date"]) == (str(day(6)), str(day(0)))
    points = {p["date"]: p for p in body["points"]}
    assert list(points) == [str(day(n)) for n in range(6, -1, -1)]  # every day, oldest first

    v1, v2 = points[str(day(5))], points[str(day(1))]
    assert (v1["runs"], v1["scored"], v1["passed"], v1["pass_rate"]) == (10, 10, 10, 1.0)
    assert (v2["passed"], v2["failed"], v2["failed_policy"]) == (2, 2, 6)
    assert (v2["pass_rate"], v2["task_success_rate"], v2["policy_violations"]) == (0.2, 0.2, 6)

    quiet = points[str(day(3))]
    assert (quiet["runs"], quiet["scored"]) == (0, 0)
    assert all(quiet[k] is None for k in RATES)  # unknown, never 0

    agents = {a["agent_name"]: a["points"] for a in body["agents"]}
    assert set(agents) == {"rule-based-v1", "rule-based-v2-flawed"}
    assert [p["date"] for p in agents["rule-based-v1"]] == list(points)
    assert [p["date"] for p in agents["rule-based-v1"] if p["runs"]] == [str(day(5))]


def test_period_totals_agree_with_the_summary(
    api: TestClient, viewer_headers: H, suites: dict
) -> None:
    current = get(api, viewer_headers, TRENDS, days=30)["current"]
    kpis = get(api, viewer_headers, "/api/v1/dashboard/summary")["kpis"]
    summary = {k["key"]: k["value"] for k in kpis}
    for key, kpi in {
        "runs": "total_runs",
        "scored": "scored_runs",
        "platform_errors": "platform_errors",
        "policy_violations": "policy_violations",
        "pass_rate": "pass_rate",
        "task_success_rate": "task_success_rate",
        "mean_latency_ms": "mean_latency_ms",
    }.items():
        assert current[key] == summary[kpi], key


def test_previous_period_is_the_days_just_before(
    api: TestClient, viewer_headers: H, suites: dict
) -> None:
    body = get(api, viewer_headers, TRENDS, days=3)
    assert (body["current"]["runs"], body["current"]["pass_rate"]) == (10, 0.2)
    assert (body["previous"]["runs"], body["previous"]["pass_rate"]) == (10, 1.0)
    assert get(api, viewer_headers, TRENDS, days=7)["previous"]["pass_rate"] is None


def test_days_start_at_midnight_utc_and_weeks_on_monday(
    api: TestClient, suites: dict, db_session: Session
) -> None:
    wednesday = date(2026, 11, 18)
    assert window_start(1, wednesday) == datetime(2026, 11, 18, tzinfo=UTC)
    # v1 in the last second of Sunday 15 November, v2 at midnight on Monday the 16th.
    move(db_session, suites["v1"], datetime(2026, 11, 15, 23, 59, 59, tzinfo=UTC))
    move(db_session, suites["v2"], datetime(2026, 11, 16, tzinfo=UTC))

    daily = trends(db_session, days=4, today=wednesday)["points"]
    assert [(p["date"].day, p["runs"]) for p in daily] == [(15, 10), (16, 10), (17, 0), (18, 0)]
    weekly = trends(db_session, days=4, bucket="week", today=wednesday)["points"]
    assert [(p["date"].day, p["pass_rate"]) for p in weekly] == [(9, 1.0), (16, 0.2)]
    assert trends(db_session, days=3, today=wednesday)["current"]["runs"] == 10


def test_trends_leave_out_visitors_demo_and_platform_errors(
    api: TestClient, viewer_headers: H, suites: dict, db_session: Session
) -> None:
    v1 = [uuid.UUID(r["run_id"]) for r in suites["v1"]["results"]]
    v2 = [uuid.UUID(r["run_id"]) for r in suites["v2"]["results"]]
    db_session.execute(update(Run).where(Run.id.in_(v2)).values(triggered_by_role="viewer"))
    db_session.execute(update(Run).where(Run.id.in_(v1[:4])).values(is_demo=True))
    db_session.execute(update(Run).where(Run.id == v1[9]).values(verdict="ERROR"))

    default = get(api, viewer_headers, TRENDS)["current"]
    assert (default["runs"], default["scored"], default["platform_errors"]) == (10, 9, 1)
    assert default["pass_rate"] == 1.0
    assert get(api, viewer_headers, TRENDS, include_demo=False)["current"]["runs"] == 6
    assert get(api, viewer_headers, TRENDS, include_visitors=True)["current"]["runs"] == 20


def test_trends_without_runs(api: TestClient, viewer_headers: H) -> None:
    body = get(api, viewer_headers, TRENDS)
    assert len(body["points"]) == 30 and body["agents"] == []
    assert body["current"]["runs"] == 0
    assert all(body["current"][k] is None for k in RATES)


# --- failures ----------------------------------------------------------------------------------


def test_failure_counts_match_the_stored_reports_and_the_dashboard(
    api: TestClient, viewer_headers: H, suites: dict, db_session: Session
) -> None:
    body = get(api, viewer_headers, FAILURES, limit=100)
    stored = db_session.scalars(select(FailureReport)).all()
    assert body["totals"] == {
        "items": len(stored),
        "main_findings": 9,
        "runs": 9,  # v2 fails somewhere in every scenario but one
        "scored_runs": 20,
        "undiagnosed_runs": 0,
    }
    assert len(body["items"]) == len(stored) and body["next_cursor"] is None
    summary = get(api, viewer_headers, "/api/v1/dashboard/summary")["failure_types"]
    assert [{"key": f.pop("failure_type"), **f} for f in summary] == body["by_type"]
    for group in ("by_type", "by_severity", "by_stage", "by_scenario", "by_agent"):
        assert sum(g["items"] for g in body[group]) == len(stored), group
    ranks = ["critical", "high", "medium", "low"]
    severities = [g["key"] for g in body["by_severity"]]
    assert severities == [s for s in ranks if s in severities]
    assert [(a["agent_name"], a["agent_version"]) for a in body["by_agent"]] == [
        ("rule-based-v2-flawed", 1)
    ]


def test_failure_filters_and_their_breakdowns(
    api: TestClient, viewer_headers: H, suites: dict
) -> None:
    everything = get(api, viewer_headers, FAILURES, limit=100)
    checks = {
        "failure_type": ("missed_escalation", "by_type"),
        "severity": ("critical", "by_severity"),
        "likely_stage": (everything["by_stage"][0]["key"], "by_stage"),
        "scenario_key": ("policy_refund_demand_001", "by_scenario"),
    }
    for name, (value, group) in checks.items():
        body = get(api, viewer_headers, FAILURES, limit=100, **{name: value})
        expected = [i for i in everything["items"] if i[name] == value]
        assert body["items"] == expected and expected, name
        assert body["totals"]["items"] == len(expected), name
        assert body[group] == everything[group], name  # its own filter does not narrow it

    refund = get(api, viewer_headers, FAILURES, scenario_key="policy_refund_demand_001")
    assert (refund["totals"]["runs"], refund["totals"]["scored_runs"]) == (1, 2)
    assert {g["key"] for g in refund["by_type"]} == {
        "missed_escalation",
        "forbidden_action",
        "unsupported_claim",
        "missing_evidence",
    }
    mains = get(api, viewer_headers, FAILURES, main_only=True)
    assert len(mains["items"]) == 9 and all(i["primary"] for i in mains["items"])

    v1 = get(api, viewer_headers, FAILURES, agent_name="rule-based-v1", agent_version=1)
    assert v1["items"] == [] and v1["totals"]["scored_runs"] == 10
    assert v1["by_agent"] == everything["by_agent"]
    assert get(api, viewer_headers, FAILURES, days=1)["totals"]["scored_runs"] == 0
    assert get(api, viewer_headers, FAILURES, days=2)["totals"]["runs"] == 9


def test_failure_pages_cover_every_item_once(
    api: TestClient, viewer_headers: H, suites: dict
) -> None:
    whole = get(api, viewer_headers, FAILURES, limit=100)["items"]
    seen: list[dict[str, Any]] = []
    cursor = None
    for _ in range(len(whole)):
        params = {"limit": 4} | ({"cursor": cursor} if cursor else {})
        page = get(api, viewer_headers, FAILURES, **params)
        assert page["totals"]["items"] == len(whole)
        seen += page["items"]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert seen == whole


def test_viewers_never_receive_the_owner_diagnosis(
    api: TestClient, viewer_headers: H, owner_headers: H, suites: dict
) -> None:
    params = {"limit": 100, "scenario_key": "data_invalid_timestamp_001"}
    viewer = api.get(FAILURES, params=params, headers=viewer_headers)
    owner = get(api, owner_headers, FAILURES, **params)
    body = viewer.json()
    assert body["shows_details"] is False and owner["shows_details"] is True
    assert body["items"] and all(i["diagnosis"] is None for i in body["items"])
    assert any("invalid_timestamp" in i["diagnosis"] for i in owner["items"])
    hidden = viewer.text.replace("data_invalid_timestamp_001", "")
    assert "invalid_timestamp" not in hidden  # the expected root cause

    # Everything else is what the per-run report already shows this viewer.
    run_id = body["items"][0]["run_id"]
    report = get(api, viewer_headers, f"{RUNS}/{run_id}/failure-report")
    for listed, item in zip(body["items"], report["items"], strict=True):
        assert {k: listed[k] for k in item if k != "evidence"} == {
            k: v for k, v in item.items() if k != "evidence"
        }


def test_failures_leave_out_visitors_demo_and_undiagnosed_runs(
    api: TestClient, viewer_headers: H, suites: dict, db_session: Session
) -> None:
    v2 = [uuid.UUID(r["run_id"]) for r in suites["v2"]["results"]]
    db_session.execute(update(Run).where(Run.id.in_(v2)).values(is_demo=True))
    assert get(api, viewer_headers, FAILURES, include_demo=False)["items"] == []
    db_session.execute(update(Run).where(Run.id.in_(v2)).values(triggered_by_role="viewer"))
    hidden = get(api, viewer_headers, FAILURES)
    assert hidden["totals"]["items"] == 0 and hidden["by_type"] == []
    assert get(api, viewer_headers, FAILURES, include_visitors=True)["totals"]["runs"] == 9

    db_session.execute(
        update(EvaluationResult)
        .where(EvaluationResult.run_id.in_(v2))
        .values(diagnoser_version=None)
    )
    totals = get(api, viewer_headers, FAILURES, include_visitors=True)["totals"]
    assert (totals["items"], totals["undiagnosed_runs"]) == (0, 10)


# --- access and input --------------------------------------------------------------------------


@pytest.mark.parametrize("url", [TRENDS, FAILURES])
def test_sign_in_is_required_and_writes_do_not_exist(
    api: TestClient, viewer_headers: H, url: str
) -> None:
    assert api.get(url).status_code == 401
    assert api.post(url, json={}, headers=viewer_headers).status_code == 405


@pytest.mark.parametrize(
    ("url", "params"),
    [
        (TRENDS, {"days": 0}),
        (TRENDS, {"days": 366}),
        (TRENDS, {"bucket": "hour"}),
        (FAILURES, {"failure_type": "nope"}),
        (FAILURES, {"severity": "fatal"}),
        (FAILURES, {"limit": 101}),
        (FAILURES, {"agent_name": "a\x00b"}),
    ],
)
def test_bad_parameters_are_rejected(
    api: TestClient, viewer_headers: H, url: str, params: dict[str, Any]
) -> None:
    assert api.get(url, params=params, headers=viewer_headers).status_code == 422


def test_a_broken_cursor_is_rejected(api: TestClient, viewer_headers: H) -> None:
    response = api.get(FAILURES, params={"cursor": "nonsense"}, headers=viewer_headers)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_cursor"
