"""Aggregates all v1 routers under the /api/v1 prefix."""

from fastapi import APIRouter

from app.api.v1 import (
    agents,
    auth,
    benchmarks,
    dashboard,
    failures,
    health,
    runs,
    scenarios,
    settings_status,
    taxonomy,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(taxonomy.router)
api_router.include_router(scenarios.router)
api_router.include_router(agents.router)
api_router.include_router(runs.router)
api_router.include_router(benchmarks.router)
api_router.include_router(settings_status.router)
api_router.include_router(dashboard.router)
api_router.include_router(failures.router)
