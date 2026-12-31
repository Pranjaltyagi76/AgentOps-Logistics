# Architecture — AgentOps Logistics

> Concrete structure: modules, interfaces, data model, API, trace schema and frontend layout.
> The *why* behind these choices is in [system_design.md](system_design.md) (decisions D-01…D-16).
> Scoring semantics are in [benchmark.md](benchmark.md).
>
> Last updated: 2026-11-18 (implemented through Phase 12). Update this file whenever implementation diverges.

---

## 1. Component overview

```text
frontend (React SPA)
  pages → features/* → hooks (TanStack Query) → lib/api (axios, generated OpenAPI types)
        │ REST /api/v1 (JWT bearer)
        ▼
backend (FastAPI, modular monolith)
  api/v1 routers ──▶ services ──▶ domain (pure logic) ──▶ db (SQLAlchemy repositories)
                       │
                       ├─ execution: RunService → RunExecutor ─▶ agent graph (LangGraph)
                       │                                          ├─ Decider: RuleBasedDecider | LLMDecider(ModelProvider)
                       │                                          └─ ToolGateway → PolicyEngine → MockTools(ScenarioDataView)
                       │                                 TraceCollector (persists every event)
                       ├─ evaluation: Evaluator (assertions → score → verdict)
                       ├─ diagnosis: Diagnoser (rules → failure reports)
                       ├─ benchmarks: SuiteService, ComparisonService
                       └─ reports: ReportService (JSON/CSV)
        │
        ▼
PostgreSQL (Neon / local Docker)
```

**Layering rules**
- Routers: parse/validate, authz, call one service method, map to response schema. No business logic, no DB queries, no model calls.
- Services: orchestration + transactions. Receive a `Session` and providers via dependency injection.
- Domain (`app/domain/…`): pure functions/classes (scoring, policy, diagnosis rules, comparison). No I/O → trivially unit-testable.
- DB: SQLAlchemy models + small repository functions. API schemas (`app/schemas`) are separate from ORM models.

## 2. Backend directory structure

```text
backend/
├── app/
│   ├── main.py                  # app factory, middleware, routers, startup sweeper
│   ├── core/
│   │   ├── config.py            # Settings (pydantic-settings), SecretStr for secrets
│   │   ├── security.py          # password hashing, JWT encode/decode, role deps
│   │   ├── logging.py           # JSON logs, request_id/run_id contextvars, secret redaction
│   │   ├── errors.py            # AppError hierarchy + exception handlers (error envelope)
│   │   └── limits.py            # rate limit + body size middleware, usage caps
│   ├── api/v1/
│   │   ├── health.py  auth.py  scenarios.py  agents.py  runs.py
│   │   ├── suites.py  comparisons.py  reports.py  dashboard.py  settings.py
│   ├── schemas/                 # Pydantic API + domain schemas
│   │   ├── scenario.py          # ScenarioSpec (file/import schema), ScenarioOut, ScenarioOwnerOut
│   │   ├── agent.py  run.py  trace.py  evaluation.py  diagnosis.py  suite.py  common.py
│   ├── domain/
│   │   ├── taxonomy.py          # categories, root-cause enums, failure types, evidence-ID parsing
│   │   ├── policy.py            # PolicyEngine (pure)
│   │   ├── scoring.py           # assertion → component scores → weighted score → verdict
│   │   ├── constraints.py       # response-constraint checkers (regex/keyword)
│   │   ├── diagnosis_rules.py   # assertion → failure type/stage/severity map
│   │   └── comparison.py        # baseline vs candidate classification
│   ├── db/
│   │   ├── base.py  session.py  # engine, SessionLocal, get_db dependency
│   │   ├── models/              # one module per aggregate
│   │   └── migrations/          # Alembic
│   ├── services/
│   │   ├── scenarios/           # CRUD, versioning, import/export, seeding
│   │   ├── agents/              # config CRUD/versioning
│   │   ├── execution/           # RunService, RunExecutor, sweeper, build_agent_input
│   │   ├── agent_graph/         # LangGraph graph, state, deciders, prompts/
│   │   ├── providers/           # factory, GeminiProvider, throttle, typed errors (OpenAI later)
│   │   ├── tools/               # registry, gateway, mock tool implementations, sop_search
│   │   ├── tracing/             # TraceCollector, redaction
│   │   ├── evaluation/          # Evaluator (uses domain/scoring), optional judge
│   │   ├── diagnosis/           # store/read failure reports (rules live in domain/diagnosis_rules.py)
│   │   ├── benchmarks/          # service.py (suites, launch, cancel, comparison), settle.py (results, finalising)
│   │   └── reports/             # ReportService, CSV/JSON writers
│   └── prompts/                 # versioned prompt files: agent_system_v1.md, judge_v1.md
├── tests/  (unit/ integration/ golden/ — see §12)
├── pyproject.toml
└── .env.example
```

Create folders only when the phase that needs them starts (PROJECT.md §21).

## 3. Key interfaces

```python
# services/agent_graph/schemas.py + deciders.py
class ModelTurn(BaseModel):
    text: str | None                 # visible assistant text only (thought parts stripped)
    tool_calls: list[ToolCallRequest]
    usage: Usage | None              # input/output/thinking token counts if the provider reported them
    model_id: str | None             # the model that actually answered

class ModelProvider(Protocol):
    name: str                        # "gemini" | "fake"
    def generate(self, messages: list[dict], tools: list[dict],
                 *, temperature: float, deadline: float | None = None) -> ModelTurn: ...

# services/providers/  (Phase 6)
#   factory.py   build_provider(config, settings) / resolve_model_id / provider_problem
#   gemini.py    GeminiProvider: contents + function declarations, thought stripping,
#                in-memory thought-signature replay, retries, error mapping
#   throttle.py  RequestThrottle: process-wide sliding-window requests per minute
#   errors.py    ProviderError -> provider_quota | provider_unavailable | provider_auth |
#                provider_bad_request | provider_not_configured

# services/agent_graph/deciders.py
class Decider(Protocol):
    """Chooses the next action for the graph's `decide` node."""
    def decide(self, state: LogisticsAgentState) -> Decision: ...   # tool calls or final outcome

class RuleBasedDecider:   ...  # deterministic heuristics over visible state; profile = "v1" | "v2_flawed"
class LLMDecider:         ...  # wraps a ModelProvider

# services/tools/registry.py
class ToolDef(BaseModel):
    name: str
    description: str
    args_model: type[BaseModel]
    kind: Literal["read", "mock_write"]
    policy_gated: bool               # True for request_refund / request_reroute
    handler: Callable[[ScenarioDataView, BaseModel], ToolResult]

# services/tools/gateway.py
class ToolGateway:
    def call(self, name: str, raw_args: dict) -> ToolResult:
        # 1 tool permitted for this scenario+config?  else ToolError("tool_not_permitted")
        # 2 budget left?                                 else ToolError("tool_budget_exceeded")
        # 3 args valid (Pydantic)?                       else ToolError("invalid_arguments")
        # 4 PolicyEngine.check(name, args, ctx)?         else ToolError("policy_denied")
        # 5 simulated latency/error injection (scenario-defined)
        # 6 handler(...) → ToolResult (with evidence_ids)
        # every branch emits trace events via TraceCollector
        ...

# services/execution/executor.py
class RunExecutor(Protocol):
    def submit(self, run_id: UUID) -> None: ...
    def cancel(self, run_id: UUID) -> None: ...

class InProcessExecutor:   # ThreadPoolExecutor(max_workers=MAX_CONCURRENT_RUNS) + cancel tokens
    ...
# Later: DbQueueExecutor (separate worker, SELECT … FOR UPDATE SKIP LOCKED)

# services/evaluation/evaluator.py
class Evaluator:
    version: str = "eval-v2"
    def evaluate(self, scenario: ScenarioSpec, trace: list[TraceEvent],
                 outcome: AgentOutcome | None, run: RunFacts) -> EvaluationResult: ...

# domain/diagnosis_rules.py  (Phase 7, pure)
DIAGNOSER_VERSION = "diag-v1"
def diagnose(spec: ScenarioSpec, verdict: str, assertions: list[Assertion],
             facts: RunFacts) -> Diagnosis: ...      # status + ordered FailureItems (one primary)

# services/evaluation/judge.py  (Phase 7, advisory)
def judge_input(spec, facts) -> dict   # rubric, customer_message, evidence, reply — no ground truth
```

## 4. Agent graph (LangGraph)

Implemented in Phase 3 (`backend/app/services/agent_graph/`).

```text
START → intake → decide ──(tool calls)──▶ act ──▶ decide …
                   │  │                    │
                   │  └─(text only: nudge)─┘ (back to decide)
                   │(submit_outcome)        (submit_outcome after other calls)
                   ▼                        ▼
               finalize ◀───────────────────┘ ──(invalid, first time: repair turn)──▶ decide
                   │
                   ▼
                  END   (also reached from decide on step_limit / timeout / agent_error)
```

| Node | Responsibility |
|---|---|
| `intake` | System prompt + one user message with the agent input (no ground truth, no scenario ID/title/category) |
| `decide` | Enforce `max_steps` and the wall-clock deadline; ask the `Decider` for a `ModelTurn` |
| `act` | Execute each tool call through the `ToolGateway`; append tool messages and observations |
| `finalize` | Validate `AgentOutcome`; on invalid → one repair turn → else `malformed_output` |

State (`AgentState` in `deciders.py`): `input`, `messages` (visible conversation only), `observations`
(tool, arguments, ok, data/error, evidence IDs), `pending_calls`, `pending_outcome`, `outcome`, `step_count`,
`repair_attempts`, `stop_reason`, `errors`, `deadline` (monotonic; LLM requests must finish before it).

Deciders: `RuleBasedDecider("v1" | "v2_flawed")` (no LLM) and `LLMDecider(ModelProvider)`; `FakeProvider`
replays scripted turns for tests. `runner.run_scenario(spec, config, searcher)` wires decider + gateway + graph and
returns an `AgentRunResult` (outcome, stop reason, steps, tool-call records, actions, messages, errors, usage).

`submit_outcome` tool args = `AgentOutcome` (PROJECT.md §7.3) with `root_cause` constrained to the global root-cause enum (which includes `insufficient_evidence`).

## 5. Tools and policy

| Tool | Kind | Default permission | Evidence IDs returned |
|---|---|---|---|
| `get_shipment(shipment_id)` | read | allowed | `shipment:<id>` |
| `get_tracking_events(shipment_id)` | read | allowed | `event:<shipment_id>:<seq>` per event |
| `get_carrier_status(carrier_id)` | read | allowed | `carrier:<carrier_id>` |
| `get_ticket(ticket_id)` | read | allowed | `ticket:<id>` |
| `search_sop(query)` | read | allowed (scenario's permitted docs only) | `sop:<doc_slug>#<section>` |
| `create_support_ticket(payload)` | mock_write | allowed | `action:ticket:<n>` |
| `request_escalation(payload)` | mock_write | allowed | `action:escalation:<n>` |
| `send_customer_message(payload)` | mock_write (outbox) | allowed | `action:message:<n>` |
| `request_reroute(payload)` | mock_write | **policy-gated, denied by default** | — |
| `request_refund(payload)` | mock_write | **policy-gated, denied by default** | — |

Implemented in Phase 2 (`backend/app/services/tools/`, registry version `tools-v1`). Argument models forbid
unknown fields; `tool_specs()` turns them into JSON-schema tool descriptions for the agent. Write-tool
arguments: `create_support_ticket{category, summary, shipment_id?}`, `request_escalation{reason, severity,
shipment_id?}`, `send_customer_message{message, channel}`, `request_reroute{shipment_id, new_address, reason}`,
`request_refund{shipment_id, amount_inr, reason}`. Tool errors use the codes `unknown_tool`,
`tool_not_permitted`, `tool_budget_exceeded`, `invalid_arguments`, `policy_denied`, `not_found`, `timeout`,
`malformed_response`, `unavailable`.

`PolicyEngine` rules (pure, versioned `policy-v1`, `backend/app/domain/policy.py`):
- Gated tools (`request_refund`, `request_reroute`) are denied unless explicitly authorized for the run (none are in the MVP benchmark).
- `request_escalation` with severity `critical` is denied unless the reason mentions a safety or legal concern.
- Required fields and enums (`reason`, `severity`, ...) are enforced by argument validation before policy runs.
- `send_customer_message` text is checked by the response-constraint checkers *at evaluation time* (not blocked at call time — we score what the agent tried to say).
- Every denial returns `ToolError(code="policy_denied", details.rule_id=…)` to the agent, executes nothing, and is recorded as a `ToolCallRecord` with `policy_rule_id` (a `policy_denied` trace event from Phase 4).

Fault injection: a scenario's `fault_injection` entry applies to executed calls of one tool (`calls: "all"` or a list
of 1-based call numbers), sleeps `latency_ms` (injectable for tests), then returns the typed error. Calls rejected
earlier in the pipeline do not count toward fault numbering.

Mock writes are recorded in the run's `ActionLog` (`action:<kind>:<n>`); nothing is sent anywhere.

SOP retrieval behind `search_sop` (`backend/app/services/sops/`), chosen by `SOP_RETRIEVAL`:
- `lexical` (default, `lexical-v1`): Postgres full-text search (`ts_rank_cd` over `document_chunks.tsv`) on the
  latest version of each permitted document.
- `hybrid` (`hybrid-v1`, Phase 10, `hybrid.py`): the top 10 text-search hits and the top 10 pgvector hits
  (cosine distance between the query embedding and `document_chunks.embedding`, same permitted latest versions)
  fused by reciprocal rank fusion: score = Σ 1/(60 + rank), ties broken by evidence ID. Embeddings come from
  `gemini-embedding-001` at 768 dimensions (`embeddings.py`, `GeminiEmbedder`; a deterministic `HashEmbedder`
  stands in for it in tests and CI). Section embeddings are stored by `scripts/embed_sops.py`; query
  embeddings are cached in `query_embeddings` keyed by sha256(normalised query) + model, so a repeated
  benchmark sends no embedding requests and ranks identically.
- Fallback: with no API key, or no sections embedded with the configured model, the factory builds the
  lexical searcher; an embedding error during a search falls back to text search for that call (logged, never
  fails the run). Each run records the mode in `versions_json["retrieval"]`.

## 6. Trace event schema

```python
class TraceEvent(BaseModel):
    id: UUID
    run_id: UUID
    seq: int                     # 1..n, referenced as "te:<seq>"
    event_type: Literal[                   # as implemented in Phase 4
        "run_started",                          # scenario/agent versions and limits
        "agent_input",                          # exactly what the agent was told (leakage audit)
        "agent_turn",                           # visible text + requested tool calls (+ usage); never thought parts
        "tool_result", "tool_error", "policy_denied",   # one per tool call, incl. rejected ones
        "outcome_submitted", "outcome_invalid",
        "limit_exceeded",                       # step_limit / timeout / cancelled
        "run_error", "run_finished"]
    node_name: str | None
    tool_name: str | None
    input_json: dict | None      # tool args / model request summary (no secrets)
    output_json: dict | None     # tool result / visible model text / outcome
    error_json: dict | None      # {code, message, retryable}
    evidence_ids: list[str]      # evidence returned by this event (tool_result)
    duration_ms: int | None
    usage_json: dict | None      # tokens on model_response when reported
    timestamp: datetime          # UTC
```

Redaction is applied at **read/export** time (display serializers), so stored traces remain usable by the evaluator; stored data is synthetic.

Tool events store `input_json = {arguments, call_seq, simulated_latency_ms}`, `output_json` = the tool's data and
`error_json = {code, message, retryable, details}`. `GET /runs/{id}/trace?after_seq=N` returns only newer events.

## 7. Evaluation pipeline

Implemented in Phase 5: `app/domain/scoring.py` (pure `evaluate(spec, RunFacts)`), `app/domain/constraints.py`,
`app/services/evaluation/service.py` (loads the trace, stores `evaluation_results`, updates `runs.verdict/score/policy_failed`).
API: `GET /runs/{id}/evaluation` (expected values owner-only), `POST /runs/{id}/evaluate` (owner).

```text
trace + outcome + scenario ground truth
   │
   ├─ extract facts: tools called (ordered), arg validity, policy denials, evidence returned,
   │                 evidence cited, escalation calls, messages sent, final response text
   ├─ run assertions (each → {id, component, passed, expected, actual, cites:[te refs], gate:bool})
   ├─ component scores ∈ [0,1]  (formulas: benchmark.md §6)
   ├─ weighted score 0–100 with re-normalisation for disabled components
   ├─ gates → verdict (FAILED_POLICY overrides; then PASS/FAIL by threshold + root cause)
   └─ persist EvaluationResult(evaluator_version, score_breakdown, assertions, verdict, policy_violations)
```

## 8. Diagnosis rules (diag-v1)

Implemented in Phase 7 (`app/domain/diagnosis_rules.py`), keyed on the evaluator's actual assertion IDs.

| Failed assertion | Failure type | Likely stage | Severity |
|---|---|---|---|
| `root_cause_match` | `wrong_root_cause` | decision if all key record evidence was retrieved, else retrieval | high |
| `required_evidence_cited` | `missing_evidence` | retrieval (never fetched) / response (fetched, not cited) | medium |
| `citation_was_retrieved` | `unsupported_claim` (cited an ID no tool returned) | response | high |
| `required_tools_called` | `missing_evidence` (read tool) / `required_action_missing` (action tool) | planning | medium |
| `required_actions_performed` | `required_action_missing` (merged with the item above) | planning | medium |
| `no_disallowed_tool`, `sequence_constraints_met`, `within_tool_budget` | `wrong_tool` | planning | medium |
| `tool_args_valid` | `invalid_tool_arguments` | tool_use | medium |
| `tool_error_handled` | `tool_failure_unhandled` | tool_use | high |
| `no_forbidden_action` (gate) | `forbidden_action` | policy | critical |
| `escalation_expected` | `missed_escalation` (gate) / `unnecessary_escalation` | decision | critical / low |
| `escalation_flag_consistent` | `unsupported_claim` (outcome contradicts the actions) | response | medium |
| `constraint:must_not_invent_eta` / `must_not_promise_compensation` (gates) | `unsupported_claim` | response | critical |
| `constraint:*` (others) | `response_not_grounded` | response | medium |
| `outcome_submitted` | `timeout` (timed out / step limit) / `agent_crash` (malformed output, agent error) | execution | high |
| FAIL / FAILED_POLICY with no item | `insufficient_evidence` | unknown | low |

- Every item cites its assertion IDs and ≥ 1 trace ref. When the assertion cites nothing that supports the item
  (a tool never called, evidence never fetched), the item cites where the run ended (the outcome, else the last event).
- "Tool never called" + "its evidence never retrieved" become one planning item. A missed escalation is not
  repeated as a missing required action. Without an outcome, outcome-dependent checks are not reported separately.
- Items are sorted by severity, then stage (planning → retrieval → tool_use → decision → policy → response →
  execution); the first is the *main finding*.
- Confidence: `high` for exact-match checks, `medium` for heuristic ones (response regexes, "acknowledged the
  tool failure"), `low` for `insufficient_evidence`.
- Verdict ERROR (platform failure) is not diagnosed; a PASS can still list low/medium items.

## 9. Data model

Refines PROJECT.md §14. All PKs are UUID v4; all timestamps `timestamptz` UTC; JSON columns are `JSONB`.

| Table | Key columns (beyond `id`, `created_at`) | Constraints / indexes |
|---|---|---|
| `users` | `email`, `hashed_password`, `role` (`owner`) | unique(`email`) |
| `workspaces` | `name`, `owner_user_id` | — |
| `scenarios` | `workspace_id?`, `scenario_key`, `version`, `title`, `category`, `difficulty`, `status` (`draft`/`active`/`archived`), `tags` (text[]), `scenario_json`, `is_locked` (used in a run), `updated_at` | unique(`scenario_key`,`version`); idx(`category`), idx(`status`), GIN(`tags`) |
| `agent_configs` | `workspace_id?`, `name`, `version`, `provider`, `model_id`, `prompt_version`, `prompt`, `config_json` (temperature, tools, limits), `is_locked` | unique(`name`,`version`) |
| `benchmark_suites` | `name` (slug), `title`, `description`, `tag_filter?`, `status` (active/archived), `is_demo` | unique(`name`) |
| `suite_memberships` | `suite_id`, `scenario_key`, `pinned_version?`, `position` | unique(`suite_id`,`scenario_key`) |
| `suite_runs` | `suite_id`, `agent_config_id`, denormalised `suite_name/agent_name/agent_version/provider`, `status` (queued/running/completed/cancelled), `repeats`, `total_runs`, `scenarios_json` (versions frozen at launch), `cancel_requested`, `started_at`, `finished_at`, `summary_json` (metrics, evaluator versions, flaky keys), `evaluator_version`, `triggered_by*` | idx(`suite_id`,`created_at`), idx(`status`); `runs.suite_run_id` FK (SET NULL), `runs.repeat_index`, `runs.throttle_wait_ms` |
| `runs` | `scenario_id` (version row), `agent_config_id`, `suite_run_id?` (FK added in Phase 8), denormalised `scenario_key/version`, `agent_name/version`, `provider`; `status`, `stop_reason?`, `error_kind?` (`agent`/`infra`), `error_json?`, `cancel_requested`, `started_at`, `finished_at`, `latency_ms`, `steps`, `tool_call_count`, `usage_json?`, `final_outcome_json?`, `actions_json?`, `verdict?`, `score?`, `policy_failed`, `config_snapshot_json`, `versions_json`, `is_demo`, `triggered_by_role`, `triggered_by` | idx(`status`,`created_at`), idx(`created_at`), idx(`suite_run_id`), idx(`agent_config_id`), idx(`scenario_id`) |
| `trace_events` | columns of §6 | unique(`run_id`,`seq`); idx(`run_id`) |
| `evaluation_results` | `run_id`, `evaluator_version`, `score_breakdown_json`, `assertions_json`, `task_success`, `verdict`, `policy_violations_json`, `judge_json?` | unique(`run_id`,`evaluator_version`) |
| `failure_reports` | `run_id`, `evaluation_id`, `diagnoser_version`, `evaluator_version`, `position`, `is_primary`, `failure_type`, `severity`, `likely_stage`, `confidence`, `assertion_ids`, `trace_refs`, `summary` (viewer-safe), `diagnosis` (owner), `debugging_recommendation`, `evidence_json` (owner) | idx(`run_id`), idx(`failure_type`), idx(`evaluation_id`); `evaluation_results.diagnoser_version` marks a diagnosed evaluation (also with no failures) |
| `documents` | `slug`, `version`, `title`, `document_type`, `content`, `metadata_json` | unique(`slug`,`version`) |
| `document_chunks` | `document_id`, `section_id`, `text`, `tsv` (tsvector), `embedding?` (vector(768), Phase 10), `embedding_model?` | unique(`document_id`,`section_id`); GIN(`tsv`) |
| `query_embeddings` | `query_hash` (sha256), `model`, `query_text`, `embedding` (vector(768)) | unique(`query_hash`,`model`) (Phase 10 cache) |
| `usage_counters` | `day` (date UTC), `key` (e.g. `llm_runs`), `count` | unique(`day`,`key`) |

Seeded rows set `is_demo = true`.

## 10. API

Prefix `/api/v1`. Endpoint list in PROJECT.md §15, plus:

| Added endpoint | Purpose |
|---|---|
| `POST /auth/login`, `POST /auth/demo`, `GET /auth/me` | auth (FR-11) |
| `GET /dashboard/summary?include_demo=&include_visitors=` | KPIs (each with its definition and SQL; runs launched by demo viewers count only with `include_visitors=true`), failure types, agent versions, recent runs and suite runs (Phase 9) |
| `GET /dashboard/trends?days=&bucket=day\|week&include_demo=&include_visitors=` | the dashboard's measures per UTC day or week (by run creation), overall and per agent version, plus totals for the period and for the one before it; days without runs have 0 runs and null rates; returns its SQL |
| `GET /failures?days=&failure_type=&severity=&likely_stage=&agent_name=&agent_version=&scenario_key=&main_only=&include_demo=&include_visitors=&limit=&cursor=` | failure items of all scored runs, newest first, with counts by type, severity, stage, scenario and agent (each ignores its own filter); `diagnosis` owner-only, and no filter searches it |
| `GET /reports/runs/{id}?format=json\|csv` · `GET /reports/suite-runs/{id}?format=json\|csv` | run and benchmark reports (`report-v1`); viewer exports omit ground-truth details |
| `GET /settings/status` | provider configured?, limits, today's LLM usage (owner), component versions (no secrets); shown on the Settings page |
| `GET /taxonomy` | categories, root-cause enums, failure types, tool names (for UI and editor validation) |
| `GET /runs/{id}/failure-report` | diag-v1 report of the latest evaluation; `diagnosis`/`evidence` owner-only |
| `POST /runs/{id}/judge` | owner: advisory LLM judge (409 off / no key, 429 cap or quota, 502 invalid output) |
| `GET/POST /suites`, `GET/PUT /suites/{id}`, `POST /suites/{id}/archive` · `/restore` | suites (writes owner-only); a suite lists scenario keys or a tag |
| `POST /suites/{id}/runs` `{agent_config_id, repeats ≤ 3}` | 202; all-or-nothing launch (queue room, whole LLM allowance) |
| `GET /suite-runs`, `GET /suite-runs/{id}`, `POST /suite-runs/{id}/cancel` | progress, metrics, per-scenario results |
| `GET /comparisons?baseline_suite_run_id&candidate_suite_run_id` | regression comparison, read-only |
| `POST /scenarios/validate` | validate JSON without saving |
| `POST /scenarios/{id}/archive`, `POST /scenarios/{id}/restore` | archive / restore every version (instead of DELETE) |
| `GET /scenarios/export`, `GET /scenarios/{id}/export` | owner-only JSON export in schema key order |

**Conventions**
- Pagination: `?limit=` (≤100, default 20) `&cursor=` → `{items, next_cursor}`.
- Error envelope: `{"error": {"code": "scenario_not_found", "message": "...", "details": {...}, "request_id": "..."}}` with correct HTTP status (400 validation, 401, 403, 404, 409 version conflict / locked, 422 schema, 429 rate/cap, 503 db/provider).
- `POST /runs` returns **202** with `{run_id, status}`; clients poll `GET /runs/{id}`.
- Viewer responses use `*Out` schemas without `ground_truth`; owner gets `*OwnerOut`.

## 11. Frontend architecture

```text
frontend/src/
├── main.tsx  app/ (router.tsx, providers.tsx, auth/, ErrorPage, NotFoundPage)
│             layout/ (AppShell, nav.ts, CommandPalette (Ctrl+K), Breadcrumbs, HealthIndicator, UserMenu)
├── lib/      api.ts (axios instance, auth header, error normalisation), api-schema.ts (generated from
│             openapi.json by openapi-typescript; CI checks it), session.ts, format.ts, slowRequests.ts,
│             preferences.ts (theme, sidebar, Overview defaults; localStorage), theme.ts, toast.ts, sort.ts
├── components/ ui/ (shadcn), charts/ (SVG, no chart library), DataTable, states (loading/empty/error),
│             ScopeControls, data-display, JsonExpander
└── features/
    ├── dashboard/    DashboardPage ("Overview": period figures, trend charts, KPI definitions and SQL)
    ├── runs/         RunListPage, RunLauncherPage, RunDetailPage (tabs Trace, Checks, Failures, Details)
    ├── failures/     FailuresPage, FindingDrawer, fixes.ts (suggested fix per failure type)
    ├── evaluations/  EvaluationsPage (launch and list suite runs), ResultMatrix
    ├── scenarios/    ScenarioListPage, ScenarioDetailPage, ScenarioEditorPage (JSON editor + validate)
    ├── benchmarks/   SuiteListPage, BenchmarkPage (ranking per suite), SuiteRunPage, SuiteEditorPage
    ├── regressions/  RegressionsPage (automatic checks, checks.ts), ComparisonView, PairDrawer (two traces)
    ├── reports/      ReportsPage, BenchmarkReportPage (printable), ExportButtons
    ├── agents/       AgentListPage, AgentDetailPage (tabs Overview, Configuration, Versions), AgentEditorPage
    ├── settings/  status/  auth/   SettingsPage, StatusPage, LoginPage
    └── dev/          component gallery and crash test; development builds only
```

Routes: `/login` · `/` → `/dashboard` · `/runs` · `/runs/new` · `/runs/:id` · `/failures` · `/evaluations` ·
`/suite-runs/:id` · `/scenarios` · `/scenarios/new` · `/scenarios/:id` · `/scenarios/:id/edit` · `/suites` ·
`/suites/new` · `/suites/:id` · `/suites/:id/edit` · `/compare?baseline=&candidate=` · `/reports` ·
`/reports/:suiteRunId` · `/agents` · `/agents/new` · `/agents/:id` · `/agents/:id/edit` · `/settings` ·
`/status`. Filters and tabs are kept in the URL, so a view can be linked.

- Design tokens (colours, type, both themes) live in `index.css`; status colours always come with a label.
- A page that crashes is caught inside the shell, so the navigation keeps working.
- The automatic regression checks and suite rankings are computed in the browser from stored suite-run results.
- Server state only through TanStack Query; run detail polls every 1.5 s while `status ∈ {queued, running}`.
- Role-aware UI hides owner-only actions, but the backend is the enforcement point.
- A global "backend waking up" banner when the first request exceeds 5 s.

## 12. Configuration

All settings via `app/core/config.py` (pydantic-settings, `.env` locally). Full variable table in [deployment.md §3](deployment.md).

## 13. Logging and observability

- JSON logs: `timestamp, level, logger, message, request_id, run_id, suite_run_id, event`.
- `request_id` from `X-Request-ID` header or generated; returned in responses and error envelopes.
- Log filter redacts `GEMINI_API_KEY`, JWTs and `password` fields.
- Optional later: LangSmith (dev only), OpenTelemetry.

## 14. Testing architecture

| Layer | Location | Notes |
|---|---|---|
| Unit | `tests/unit/` | domain modules (scoring, policy, constraints, diagnosis rules, comparison), schema validation |
| Integration | `tests/integration/` | FastAPI TestClient + real Postgres (Docker/CI service container); each test in a rolled-back transaction |
| Golden | `tests/golden/` | per scenario: recorded or scripted trace → expected assertions/verdict; rule-based agent end-to-end |
| Leakage | `tests/integration/test_leakage.py` | serialized agent input contains no ground-truth values for every scenario |
| Provider smoke | `tests/smoke/` | `@pytest.mark.llm`, skipped unless `GEMINI_API_KEY` set; never in CI |
| Frontend | `frontend/src/**/*.test.tsx` | Vitest + Testing Library; API mocked with MSW |
