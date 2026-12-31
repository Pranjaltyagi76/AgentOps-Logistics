"""Failure items across runs (failure analysis). Read-only; any signed-in principal."""

import uuid
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import PrincipalDep
from app.db.session import get_db
from app.domain.diagnosis_rules import Confidence, Severity, Stage
from app.domain.taxonomy import FailureType
from app.services.dashboard.failures import FailureFilters, list_failures

router = APIRouter(prefix="/failures", tags=["failures"])


class FailureCounts(BaseModel):
    items: int
    main_findings: int
    runs: int


class FailureTotalsOut(FailureCounts):
    scored_runs: int  # what `runs` is a share of; ignores the filters on items
    undiagnosed_runs: int  # scored by an older version and not diagnosed yet, so not listed


class FailureGroupOut(FailureCounts):
    key: str


class FailureAgentOut(FailureCounts):
    agent_name: str
    agent_version: int


class FailureListItemOut(BaseModel):
    run_id: uuid.UUID
    position: int
    primary: bool
    failure_type: FailureType
    severity: Severity
    likely_stage: Stage
    confidence: Confidence
    summary: str
    debugging_recommendation: str
    assertion_ids: list[str]
    trace_refs: list[str]
    diagnosis: str | None  # owner only: may name expected values
    scenario_key: str
    scenario_version: int
    agent_name: str
    agent_version: int
    provider: str
    verdict: str
    is_demo: bool
    created_at: datetime  # of the run


class FailurePageOut(BaseModel):
    include_demo: bool
    include_visitors: bool
    totals: FailureTotalsOut
    by_type: list[FailureGroupOut]
    by_severity: list[FailureGroupOut]
    by_stage: list[FailureGroupOut]
    by_scenario: list[FailureGroupOut]
    by_agent: list[FailureAgentOut]
    items: list[FailureListItemOut]
    next_cursor: str | None
    shows_details: bool


@router.get("", response_model=FailurePageOut)
def get_failures(
    db: Annotated[Session, Depends(get_db)],
    principal: PrincipalDep,
    days: Annotated[int | None, Query(ge=1, le=365, description="Omit for all time")] = None,
    failure_type: FailureType | None = None,
    severity: Severity | None = None,
    likely_stage: Stage | None = None,
    agent_name: Annotated[str | None, Query(max_length=64, pattern=r"^[^\x00]*$")] = None,
    agent_version: Annotated[int | None, Query(ge=1, le=2**31 - 1)] = None,
    scenario_key: Annotated[str | None, Query(max_length=80, pattern=r"^[^\x00]*$")] = None,
    main_only: Annotated[bool, Query(description="Only each run's main finding")] = False,
    include_demo: bool = True,
    include_visitors: bool = False,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
) -> dict[str, Any]:
    """Failure items, newest run first, with counts by type, severity, stage, scenario and agent.

    Each count list applies every filter except its own.
    """
    filters = FailureFilters(
        days=days,
        failure_type=failure_type.value if failure_type else None,
        severity=severity,
        likely_stage=likely_stage,
        agent_name=agent_name,
        agent_version=agent_version,
        scenario_key=scenario_key,
        main_only=main_only,
        include_demo=include_demo,
        include_visitors=include_visitors,
    )
    return list_failures(db, filters, owner=principal.is_owner, limit=limit, cursor=cursor)
