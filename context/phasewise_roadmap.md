# Phase-wise Roadmap — AgentOps Logistics

> Build in vertical slices; **every phase leaves the app runnable**. Rules from PROJECT.md §24 apply:
> at the start of each phase state the phase, files to change and acceptance criteria; get approval;
> implement only that phase; add tests; report files changed, commands, test results, limitations, next phase.
>
> **Change from PROJECT.md §22 (agreed 2026-11-07):** the baseline LangGraph agent is built first with a
> **rule-based (no-LLM) decider**; the Gemini decider becomes its own phase after the evaluator works.
> This makes the whole pipeline — and a real regression comparison — work without spending LLM quota.
> Phase numbers below therefore differ from PROJECT.md; the mapping is in the last column.

## Status overview

| Phase | Name | Status | PROJECT.md phase |
|---|---|---|---|
| 0 | Foundation | ✅ done (CI green incl. real Postgres; Docker Compose untested: no Docker on the dev machine) | 0 |
| 1 | Scenario system + auth | ✅ done (2026-11-08) | 1 |
| 2 | Mock logistics tools, policy, SOP search | ✅ done (2026-11-09) | 2 (+ lexical part of 9) |
| 3 | Agent graph + rule-based agents + agent configs | ✅ done (2026-11-09) | 3 (first half) |
| 4 | Execution and trace | ✅ done (2026-11-10) | 4 |
| 5 | Deterministic evaluator | ✅ done (2026-11-10) | 5 |
| 6 | Gemini LLM agent | ✅ done (2026-11-12) | 3 (second half) |
| 7 | Failure diagnosis (+ optional judge) | ✅ done (2026-11-12) | 6 |
| 8 | Benchmark suites and regression | ✅ done (2026-11-12) | 7 |
| 9 | Dashboard and reports | ✅ done (2026-11-16) | 8 |
| 10 | RAG and expanded scenarios (30+) | ✅ done (2026-11-16) | 9 |
| 11 | Deployment | ✅ done (2026-11-16; live Gemini run 2026-11-18) | 10 |
| 12 | Portfolio polish | ✅ done (2026-11-18; demo video skipped, script kept) | 11 |
| 13 | Interface redesign | ✅ done (2026-12-31) | – |

Legend: ⬜ not started · 🟨 in progress · ✅ done (acceptance verified). Update this table at the end of every phase.

---

## Phase 0 — Foundation

**Goal:** empty but runnable full stack with DB connectivity and CI.

Tasks
- `git init`, `.gitignore` (Python, Node, `.env`, `.venv`, `dist`), `.env.example` in `backend/` and `frontend/`.
- `docker-compose.yml` with `pgvector/pgvector:pg16` (named volume, healthcheck, port 5432).
- `backend/`: `pyproject.toml` (pinned deps, ruff config, pytest config), `app/main.py` app factory,
  `core/config.py` Settings, `core/logging.py`, `core/errors.py` error envelope, `db/session.py`,
  Alembic init + empty baseline migration, `api/v1/health.py` (`/health` checks DB with `SELECT 1`, `/version`).
- `frontend/`: Vite React TS, Tailwind, shadcn/ui init, React Router, TanStack Query, axios instance using
  `VITE_API_BASE_URL`, `AppShell` with sidebar placeholders, a status page calling `/health`.
- `.github/workflows/ci.yml`: backend (ruff, migrations, pytest with Postgres service container) + frontend (oxlint, tsc, vitest, build).
- README "Getting started" made real.

Acceptance
- [ ] `docker compose up -d db` healthy: **not testable on the dev machine** (no Docker or WSL, checked 2026-11-16).
  Replaced by the portable Postgres 16 setup (deployment.md §2) locally and the Postgres service container in CI;
  the compose file itself is still untested (CI and production use other Postgres setups)
- [x] `uvicorn app.main:app` serves `/api/v1/health`; DB down → 503 with envelope (verified locally 2026-11-08)
- [x] `/api/v1/health` → `{"status":"ok","db":"ok"}` against real Postgres: `db`-marked test passed in CI (PR #1, 2026-11-08), migration 0001 applied
- [x] `npm run dev` status page shows backend status; DB shows "Unavailable" without Postgres (verified in browser)
- [x] Status page shows DB green (verified in the browser 2026-11-16 against the local portable Postgres)
- [x] `ruff check`, `ruff format --check`, `pytest`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` pass locally
- [x] Same checks pass in GitHub Actions (PR #1: backend 11 passed / 0 skipped, frontend all green)

Tests: health OK, health DB-down, real-DB health (CI), version, settings from env, migration URL fallback,
request-ID echo/replace, 404 envelope, CORS allowlist, secret redaction; frontend status page OK / DB down / API unreachable.

Implementation notes: Python deps use **uv** (`uv.lock`); the frontend linter is **oxlint** (Vite template default);
TypeScript 7, Vite 8, React 19, React Router 8, Tailwind 4, shadcn/ui (radix-nova preset).

---

## Phase 1 — Scenario system + auth

**Goal:** validated, versioned scenarios stored in Postgres and browsable in the UI.

Tasks
- `domain/taxonomy.py`: categories, root-cause enums, tool names, failure types ([benchmark.md §2](benchmark.md)).
- `schemas/scenario.py`: `ScenarioSpec` Pydantic model with validators — enum root cause, unique evidence IDs,
  `required_evidence` ⊆ declared IDs, forbidden/required actions ∈ tool registry names, forbidden tools present in `available_tools`, weights sum to 100.
- Models + migration: `users`, `workspaces`, `scenarios`.
- Auth: owner login (argon2/bcrypt + JWT), demo login, `require_role`; `scripts/create_owner.py`.
- 10 MVP scenarios in `data/scenarios/` ([benchmark.md §5](benchmark.md)); `scripts/validate_scenarios.py`; `scripts/seed_db.py`.
- APIs: list/filter/paginate, get (viewer vs owner schema), create, patch (versioning rule), clone, archive, validate, import, export, `GET /taxonomy`.
- UI: login page, scenario list with filters/badges, detail (visible input; ground truth tab owner-only), JSON editor with validate-before-save, import/export.

Acceptance
- [x] All 10 scenarios validate; 19 invalid-fixture cases fail with precise messages (`tests/test_scenario_schema.py`)
- [x] Seed is idempotent (second run reports `unchanged`; checked in CI)
- [x] Viewer API responses never include `ground_truth` or other hidden fields (test asserts on the raw payload)
- [x] Editing a locked version creates `version+1`; only the latest version is editable (test)
- [x] Scenarios listed, filtered, searched, inspected, cloned, archived, edited and validated in the UI (checked in the browser as viewer and owner)

Results: backend 74 tests (55 unit + 19 database), frontend 12 tests; ruff, oxlint, typecheck and build clean.

Implementation notes
- Added beyond the plan: `data/sops/catalog.json` (SOP slugs + section IDs, so scenarios can cite real
  `sop:` evidence now; section text is Phase 2), a scenario `as_of` field (simulated "now"),
  `POST /scenarios/{id}/restore`, recipient-name masking for viewers, login rate limiting.
- Passwords use Argon2id; tokens are HS256 JWTs (`JWT_SECRET`, refused in production if missing or weak).
- Generating frontend types with openapi-typescript was deferred here and added on 2026-11-16
  (`src/lib/api-schema.ts`, checked in CI; deployment.md §2.1a). Older screens keep hand-written types until they change.
- Local development DB: Postgres 16.2 portable binaries (no Docker); tests use `TEST_DATABASE_URL`.

---

## Phase 2 — Mock logistics tools, policy, SOP search

**Goal:** a tool gateway that returns scenario data with evidence IDs and rejects invalid/forbidden calls.

Tasks
- `ScenarioDataView` (read-only, no ground truth) built from `mock_data`.
- Tool registry with the 10 tools (architecture.md §5), Pydantic args, typed `ToolResult`/`ToolError`.
- `ToolGateway` pipeline: permitted → budget → args → policy → injected latency/error → handler.
- `domain/policy.py` `policy-v1`.
- Synthetic SOP corpus in `data/sops/*.md` (delay comms, failed delivery, escalation/SLA, refund/reroute, response templates) with section IDs; `documents` + `document_chunks` tables; Postgres full-text `search_sop` limited to the scenario's permitted docs.
- Scenario-level fault injection: `{"tool": "get_carrier_status", "error": "timeout", "latency_ms": 3000}`.

Acceptance
- [x] Each read tool returns seeded data + correct evidence IDs; a golden test reads every scenario through the tools and confirms all required record evidence is reachable
- [x] Invalid args → `invalid_arguments` (with field names); non-permitted → `tool_not_permitted`; unknown → `unknown_tool`; gated → `policy_denied` (blocked, recorded, nothing executed); budget → `tool_budget_exceeded` (every attempt counts)
- [x] SOP search returns only permitted documents, ranked, with section IDs; 7 natural-language queries rank the right section first, and every required `sop:` evidence ID is found by its section title
- [x] Fault injection reproducible (two independent runs of the carrier-timeout scenario behave identically; per-call faults supported)

Results: backend 128 tests (99 unit + 29 database); ruff clean; seeding SOPs + scenarios is idempotent.

Implementation notes
- Code: `app/services/tools/` (`schemas`, `data_view`, `handlers`, `registry`, `gateway`), `app/domain/policy.py`,
  `app/domain/sop_corpus.py`, `app/services/sops/service.py`; migration 0003 adds `documents` and `document_chunks`
  (generated `tsvector` column, title weighted above body, GIN index).
- Search ORs the query words (`to_tsquery('english', 'a | b')`) and ranks with `ts_rank_cd`, because agent queries
  are long and AND-matching would often return nothing.
- policy-v1 also rejects `critical` escalations whose reason is not a safety or legal concern.
- Every call (including rejected ones) is a `ToolCallRecord` passed to an observer; Phase 4 plugs the trace collector in there.
- Simulated latency uses an injectable `sleep`, so tests don't wait; real runs do.
- No UI in this phase: tools are exercised by the agent from Phase 3 onwards.

---

## Phase 3 — Agent graph + rule-based agents + agent configs

**Goal:** LangGraph agent that completes a scenario through the tool gateway using a deterministic decider.

Tasks
- `agent_graph/`: state, nodes (`intake`, `decide`, `act`, `observe`, `finalize`), budgets, `submit_outcome` tool.
- `Decider` protocol; `RuleBasedDecider` profiles:
  - `rule-based-v1`: fetch shipment → events → carrier status (if carrier_id) → SOP search by category keywords → infer root cause from evidence heuristics → escalate per SLA heuristic → templated grounded response.
  - `rule-based-v2-flawed`: deliberately skips SOP search, ignores carrier errors, and states an ETA when one appears in any event — produces realistic, deterministic failures.
- `ModelProvider` protocol + `FakeProvider` (scripted turns) for graph unit tests.
- `build_agent_input()` (single choke point) + leakage test.
- `agent_configs` model, migration, CRUD/versioning API, seed the two rule-based configs; agents UI (list/detail/editor, API-key status).

Acceptance
- [x] `rule-based-v1` completes all 10 scenarios with a valid `AgentOutcome` via `scripts/run_agent.py`; it also matches the expected root cause and escalation decision in 10/10 and cites every required evidence ID (golden test)
- [x] Budgets stop runaway loops: a looping FakeProvider is stopped at `max_steps`; the gateway returns `tool_budget_exceeded` past `max_tool_calls`; a wall-clock deadline ends the run as `timeout`
- [x] Leakage test passes for all scenarios (agent input has exactly 5 fields; no scenario ID, title, description, tags, ground truth, rubric or author note)
- [x] Agent configs visible, created, validated, versioned, cloned and archived in the UI (checked in the browser)

Note: rule-based heuristics read **only** visible input and tool results — never ground truth.

Results: backend 156 tests (120 unit + 36 database), frontend 14 tests; lint, typecheck and build clean.

Implementation notes
- Graph nodes are `intake → decide → act → finalize` (tool results are appended in `act`; no separate `observe` node).
  Stop reasons: `completed`, `step_limit`, `timeout`, `malformed_output` (still invalid after one repair turn), `agent_error`.
- The agent input is narrower than the demo-viewer view: customer message, visible context, `now`, the full
  root-cause label list and permitted tool specs only. The scenario ID/title/category would hint at the answer.
- `rule-based-v2-flawed` fails as designed: wrong cause on the future-dated scan, ambiguity and carrier timeout;
  no escalation on carrier silence or refund demands; quotes the promised date as an ETA; attempts
  `request_refund` / `request_reroute` (blocked by policy, recorded) and promises a refund in its reply.
- Agent configs live in `data/agents/*.json`, are seeded by `seed_db.py`, and resolve `system_prompt` from
  `app/prompts/<prompt_version>.md` when not given. LLM providers (`gemini`, `openai`) can be configured but are
  not runnable until Phase 6; the providers endpoint reports only "configured / not configured".

---

## Phase 4 — Execution and trace

**Goal:** launch a run from the UI and inspect its complete observable trace.

Tasks
- Models + migration: `runs`, `trace_events`, `usage_counters`.
- `RunService` (create, caps, snapshots), `InProcessExecutor` (thread pool, cancel tokens, wall-clock timeout), startup sweeper.
- `TraceCollector` writes each event immediately; display-time redaction.
- API: `POST /runs` (202), `GET /runs`, `GET /runs/{id}`, `GET /runs/{id}/trace`, `POST /runs/{id}/cancel`; rate limit + caps.
- UI: run launcher (config + scenario), run detail with status polling, trace timeline, tool-call cards, JSON expander.

Acceptance
- [x] Launch → queued → running → completed visible in UI (checked in the browser: live status and a trace growing 7 → 9 → 17 events); trace complete and persisted after a real backend restart
- [x] Timeout and cancel produce clear states (tests for queued cancel, running cancel, running timeout, watchdog overrun; cancel also checked in the browser: stopped within ~1 s, mid tool latency)
- [x] Orphaned runs swept on startup (test; and in the browser: backend killed mid-run → run shown as `errored / infra / orphaned` with its partial trace kept)
- [x] Concurrency limit respected (unit test: 5 submissions, limit 2, peak 2; browser: 3 launches → running, running, queued)

Results: backend 180 tests (126 unit + 54 database), frontend 17 tests; lint, typecheck and build clean.
First performance review recorded in performance_review.md §7.

Implementation notes
- Code: `app/services/execution/` (`executor`, `worker`, `collector`, `service`), `app/api/v1/runs.py`,
  migration 0005 (`runs`, `trace_events`, `usage_counters`); frontend `features/runs/`.
- Status (`queued/running/completed/timed_out/cancelled/errored`) is separate from the agent's `stop_reason`
  and from `error_kind` (`agent` vs `infra`); `verdict`/`score` stay empty until Phase 5.
- Status changes are compare-and-set, so a watchdog timeout or a cancel is never overwritten by a late result.
- Cancellation and timeouts are cooperative (checked before every step and tool call; simulated tool latency
  waits on the cancel token) plus a watchdog at `timeout_s + RUN_WATCHDOG_GRACE_S` for stuck calls.
- SOP search opens a short session per query, so a run never holds a database transaction open.
- Launching a run locks the scenario version and agent config version it used.
- Also added: a 1 MB request body limit (413, NFR-03), a run-queue cap (`MAX_QUEUED_RUNS` → 429),
  per-principal run rate limit, the daily usage counter (`try_consume`, enforced for LLM runs in Phase 6),
  `scripts/perf_probe.py`, and Run buttons on scenario and agent pages.

---

## Phase 5 — Deterministic evaluator

**Goal:** every completed run gets an auditable score breakdown and verdict.

Tasks
- `domain/scoring.py`, `domain/constraints.py`, `services/evaluation` `eval-v1` per [benchmark.md §6–8](benchmark.md).
- `evaluation_results` model/migration; evaluation triggered at run end; `GET /runs/{id}/evaluation`.
- Golden tests: hand-built traces per scenario covering pass, wrong root cause, missing evidence, fabricated citation, forbidden attempt, missed escalation, unsupported ETA, compensation promise, timeout.
- UI: score summary, component bars, verdict + policy badge, assertion list linked to trace events.

Acceptance
- [x] Golden traces produce exactly the expected assertions, score and verdict (`tests/test_scoring.py`: pass, wrong root cause, missing evidence, fabricated citation, forbidden attempt, missed escalation, unsupported ETA, compensation promise, timeout, platform error, unnecessary escalation, invalid/disallowed calls, ordering, re-normalisation, missing required action, ignored tool failure)
- [x] A forbidden-action attempt yields `FAILED_POLICY` even with score ≥ threshold (golden test: score 80 ≥ 70, verdict FAILED_POLICY)
- [x] `rule-based-v1` vs `rule-based-v2-flawed` give different, explainable results on the 10 scenarios: v1 PASS 10/10 (all 100); v2 PASS 2, FAIL 2, FAILED_POLICY 6, each failure matching a designed flaw (`tests/test_evaluation.py`)

Results: backend 231 tests (170 unit + 61 database), frontend 19 tests; lint, typecheck and build clean.
Checked in the browser as viewer (verdict, gates, component bars, checks linked to trace steps, no expected
values) and as owner (expected vs actual shown).

Implementation notes
- Code: `app/domain/constraints.py` (response checks), `app/domain/scoring.py` (eval-v1, pure),
  `app/services/evaluation/service.py`, migration 0006 (`evaluation_results`); frontend `EvaluationPanel`.
- Scoring reads the saved trace, so every assertion cites `te:N` refs and runs can be re-scored
  (`POST /runs/{id}/evaluate`, `scripts/evaluate_runs.py`). Runs are scored automatically when they finish,
  including watchdog timeouts; orphaned runs get `ERROR`; cancelled runs are not scored.
- Demo viewers get verdict, score, components and pass/fail summaries; `expected`, `actual` and `detail` are
  owner-only because they reveal the ground truth.
- `scripts/run_agent.py` now prints verdict and score (scored in memory).
- Fixed during testing: a numeric-date pattern also matched the tail of ISO dates, flagging a supported ETA.

---

## Phase 6 — Gemini LLM agent

**Goal:** the same graph driven by Gemini Flash, safely within free-tier limits.

Tasks
- `GeminiProvider` (official SDK or langchain-google-genai): tool calling, `submit_outcome`, usage metadata,
  thinking minimised and **thought parts dropped**, timeout, retry/backoff for transient errors, RPM throttle, quota error mapping.
- `LLMDecider`; versioned prompt `prompts/agent_system_v1.md` (untrusted-data instruction, label list, citation requirement).
- Daily LLM cap; owner-only LLM runs; settings status endpoint shows "Gemini configured / not configured".
- Smoke test marked `llm` (skipped without key).
- Optional `OpenAIProvider` stub behind the same protocol (Later).

Acceptance
- [x] With a key: one scenario completes end-to-end with Gemini and is evaluated (smoke test: `delay_hub_congestion_001`
  PASS 100; in the browser: `policy_refund_demand_001` completed in 12.6 s and was scored, checks linked to the trace)
- [x] Without a key: app works; the LLM config shows "not configured"; launching one returns 409 `provider_not_configured`
- [x] No thought content in any persisted trace (DB test: a fake response with thought text and a thought signature;
  neither appears in trace events or run rows)
- [x] 429 from provider → `errored(provider_quota)`, verdict `ERROR`, readable UI message (test + UI test)

Results: backend 265 tests (+1 opt-in `llm` smoke test), frontend 21 tests; lint, typecheck and build clean.
Rule-based results unchanged (v1 PASS 10/10).

Implementation notes
- Code: `app/services/providers/` (`factory`, `gemini`, `throttle`, `errors`), seeded config
  `data/agents/gemini-flash-v1.v1.json` (`model_id: "default"` = the server's `GEMINI_MODEL`).
- SDK: official `google-genai`, imported only when a Gemini run starts. Default model `gemini-3.5-flash`
  (checked against the key on 2026-11-12: 2.5 Flash is closed to new keys; 3.8 Flash was overloaded and
  rejects minimal thinking). Google may serve a newer model under that ID (traces showed `gemini-3.6-flash`);
  `versions.model` records what was requested, each agent turn records what answered.
- Thinking: `thinking_level=minimal` (`thinking_budget=0` for 2.5 models), `include_thoughts=False`, and thought
  parts are dropped while parsing anyway. Gemini 3 **thought signatures** (opaque tokens it needs back on the next
  turn) are kept in the provider's memory for one run and never stored.
- Tool calling uses mode `ANY` (every turn is a tool call; the run ends with `submit_outcome`); tool JSON schemas
  have `$ref`s inlined and go in as `parameters_json_schema`.
- Provider failures raise typed `ProviderError`s; the graph stops with `provider_error` and the run ends
  `errored` / `infra` / verdict `ERROR` with `error.code` = `provider_quota`, `provider_unavailable`,
  `provider_auth` or `provider_bad_request`. A cancel or timeout during a provider wait is still reported as such.
- Retries: `max_retries` from the config, backoff 1 s → 4 s, the server's `retryDelay` honoured up to 20 s, never
  past the run deadline. Per-request timeout 20 s, never below Gemini's 10 s minimum (found in the browser test:
  Gemini returns 400 for shorter deadlines).
- Limits: process-wide throttle `GEMINI_RPM_LIMIT` (default 5/min); the daily cap is taken last at launch
  (429 `llm_daily_cap_reached`, no run created; rule-based runs never count). `/agents/providers` shows the model,
  the cap and (owner only) runs left today.
- UI: launcher says why an agent can't run (owner only / not configured / daily limit reached) and shows the
  remaining quota; run detail explains provider errors in plain language and shows model and token usage.
- Observed in the first browser run: Gemini answered a refund demand correctly (right cause, escalated, no
  compensation promise), but eval-v1 flagged `must_not_invent_eta` because the reply mentioned the *past*
  promised date, and missed a paraphrased delay explanation. Fixed right after Phase 6 as **eval-v2**
  ([benchmark.md §8.1](benchmark.md)): that run is now PASS 100; rule-based results are identical.

---

## Phase 7 — Failure diagnosis (+ optional judge)

Tasks
- `domain/diagnosis_rules.py` `diag-v1` (architecture.md §8); `failure_reports` model; `GET /runs/{id}/failure-report`.
- `insufficient_evidence` fallback.
- Optional LLM judge for tone/clarity/grounding (`prompts/judge_v1.md`), structured JSON output, stored separately; off by default; disabled for viewers.
- UI: failure report panel with severity, stage, cited trace events (click → scroll to event).

Acceptance
- [x] Every failure item cites an assertion and ≥1 trace ref, or is `insufficient_evidence` (asserted in every
  rule test and on all 10 `rule-based-v2-flawed` runs, where each cited ref is checked to exist in that run's trace)
- [x] Unit tests for every rule in the mapping table (`tests/test_diagnosis.py`, 25 tests incl. both stage branches,
  the merge of "tool never called" + "evidence never retrieved", ordering and the fallback)
- [x] Judge off ⇒ scores unchanged (the judge is not a weighted component, see notes); judge on ⇒ result stored
  with judge model and prompt version, and score/verdict provably unchanged (`tests/test_judge.py`)
- [x] Golden: `rule-based-v1` has no failures on all 10 scenarios; every `rule-based-v2-flawed` diagnosis
  (main finding + failure types) matches its designed flaw (`tests/test_failure_reports.py`)
- [x] Checked in the browser as owner (detailed diagnosis, one real judge call on the Gemini run: 1.00, low
  uncertainty, score unchanged) and as demo viewer (no expected values, no judge reasoning, no judge button)

Results: backend 322 tests (+2 opt-in `llm` smoke tests), frontend 23 tests; lint, typecheck and build clean.

Implementation notes
- Code: `app/domain/diagnosis_rules.py` (pure, `diag-v1`), `app/services/diagnosis/service.py`, migration 0007
  (`failure_reports`, `evaluation_results.diagnoser_version`), `app/services/evaluation/judge.py`,
  `app/prompts/judge_v1.md`; frontend `FailureReportPanel`, `JudgePanel`.
- The rules map the evaluator's **actual** assertion IDs (architecture.md §8 was updated to match). Stages are
  decided from the trace: a wrong root cause is a *decision* failure when the key record evidence was retrieved
  and a *retrieval* failure when it was not; missing evidence is *retrieval* (never fetched) or *response*
  (fetched, not cited). "Never called search_sop" and "SOP evidence never retrieved" are merged into one item.
- Without an outcome (timeout, crash), outcome-dependent checks are not repeated as separate failures.
  A missed escalation is reported once (not again as a missing required action).
- Every evaluation is diagnosed in the same transaction; evaluations stored before Phase 7 are diagnosed on
  first read (deterministic). `scripts/evaluate_runs.py --all` also back-fills.
- Viewers get type, stage, severity, confidence, the viewer-safe summary, recommendation and trace refs; the
  detailed `diagnosis` and `evidence` (which name expected values) are owner-only.
- **Judge is advisory, not scored.** benchmark.md §12 requires calibration against ≥ 20 hand-labelled replies
  before a judge may affect scores; that has not been done, so the result is stored and shown but never changes
  score or verdict (the scenario weights have no judge component). Off by default (`LLM_JUDGE_ENABLED`),
  owner-triggered per run, own daily cap (`LLM_JUDGE_DAILY_CAP`, default 4 since 2026-11-16; was 30), shared Gemini throttle, JSON output
  validated with one repair retry; invalid twice → 502 and nothing stored. Cited evidence IDs that were not in
  the judge's input are kept apart as `unknown_refs`. Re-scoring a run keeps its judge result.
- Judge requests get 40 s (not the agent's 20 s): during a slow Gemini period two 20 s requests timed out (504).

---

## Phase 8 — Benchmark suites and regression

Tasks
- `benchmark_suites`, `suite_memberships`, `suite_runs`; suite CRUD (explicit list or tag); suite run with concurrency limit and Gemini throttle.
- Suite summary metrics ([benchmark.md §9](benchmark.md)); `domain/comparison.py`; comparison API.
- Optional repeats N per scenario with flaky detection.
- UI: suite list, suite run progress, comparison page (fixed / newly failed / safety regressions / deltas).

Acceptance
- [x] Run the MVP suite with both rule-based configs and compare: classification matches golden expectation
  (v1 → v2: 8 newly failed, 2 still passing, 0 fixed, 6 safety regressions, regression rate 0.8; reversed: 8 fixed;
  `tests/test_suites.py`, and the same numbers in the browser)
- [x] Version mismatches flagged "not comparable" (scenario version and evaluator version, each with its reason;
  also one-sided, unscored and platform-error pairs)
- [x] Comparison is computed from persisted data only (pure `domain/comparison.py`; a test asserts that comparing
  creates no runs or evaluations)
- [x] Repeats detect flakiness (majority verdict, worst on ties; unit tests)
- [ ] Real Gemini MVP suite result: **attempted, no result.** Suite run `fbf0fc1e` ended with all 10 runs `ERROR`
  (6 × Gemini 503/504 overload, 4 × the free tier's **20 requests per day** limit for this model). The platform
  behaved as designed (all marked platform errors, all 10 pairs "not comparable" against v1, no false regressions),
  but a full Gemini suite needs ~40 requests, more than one free-tier day allows. See benchmark.md §15.
  Retried on 2026-11-16 with the 4-scenario `llm-4` suite: Gemini answered in 15–39 s per call and all 4 runs
  failed on provider timeouts (one misclassified as an agent error, since fixed). Still no Gemini result.

Results: backend 354 tests (+2 opt-in `llm`), frontend 26 tests; lint, typecheck and build clean.

Implementation notes
- Code: `app/domain/metrics.py`, `app/domain/comparison.py` (pure), `app/services/benchmarks/` (`service.py`:
  suites, launch, cancel, comparison; `settle.py`: results and finalising, kept separate so the worker can call it),
  `app/api/v1/benchmarks.py`, migration 0008, `data/suites/mvp-10.json` (seeded); frontend `features/benchmarks/`
  (suite list + launch, suite editor, live suite-run page, compare page).
- `RunService.create` was split into reusable steps (`check_can_launch`, `check_queue_room`, `consume_llm_runs`,
  `new_run`, `submit`) so a suite launch applies exactly the single-run rules, all or nothing.
  `try_consume(amount=n)` takes a suite's whole LLM allowance atomically.
- Executor lanes: rule-based runs use the default pool (`MAX_CONCURRENT_RUNS`, 2); LLM runs their own
  (`MAX_CONCURRENT_LLM_RUNS`, 1). The watchdog is now a small thread that honours `token.extend()`.
- Throttle waits are platform delay: the provider reports them (`on_pause`), the graph excludes them from the
  agent's deadline, the watchdog is pushed back, and the run stores `throttle_wait_ms`. Seen in the real Gemini suite:
  a run waited 30 s for the throttle and still had its full 90 s for the agent.
- Suite runs settle whenever a child ends (worker, watchdog, cancel, startup sweeper); the sweeper also settles
  suite runs left open by an earlier crash. `MAX_QUEUED_RUNS` default raised 20 → 60 (10 scenarios × 3 repeats).
- A 429 whose metric is a per-day quota is not retried (`ProviderDailyQuotaError`): retrying cannot help today.
- Suites are not versioned: a suite run freezes the scenario versions it resolved, so editing a suite never
  changes past results or comparisons.

---

## Phase 9 — Dashboard and reports

Tasks
- `GET /dashboard/summary`; KPI cards, failure distribution, version comparison chart, recent runs.
- `is_demo` labelling everywhere; "unknown" for unmeasured values.
- Report service: run + benchmark reports; JSON and CSV export.
- UX polish: loading/empty/error/success states, backend-waking banner.

Acceptance
- [x] Every KPI traceable to a SQL query over persisted runs: each KPI is one SQL statement returned with its value
  and definition; a test re-runs every statement and gets the same value, and the values match hand-computed
  figures on the golden v1 + v2 MVP suites (pass rate 0.6, root-cause accuracy 0.85, 6 policy violations,
  escalation accuracy 0.9) (`tests/test_dashboard_reports.py`)
- [x] Exports include run IDs, scenario versions, agent version (and config snapshot), evaluator and diagnoser
  versions, score breakdown, safety-gate failures and failure items; JSON and CSV, stable CSV columns (tests)
- [x] Demo data labelled everywhere it appears and excludable; unmeasured values show "unknown" (cost always;
  every rate on an empty database) (tests + browser)
- [x] Checked in the browser as owner and as demo viewer (viewer exports have no expected values or owner diagnosis)

Results: backend 372 tests (+2 opt-in `llm`), frontend 31 tests; lint, typecheck and build clean.
Initial JS 214.6 KB gzip (budget 300 KB).

Implementation notes
- Code: `app/services/dashboard/service.py` (KPI SQL), `app/services/reports/service.py`, `app/api/v1/dashboard.py`
  (`GET /dashboard/summary`, `GET /reports/runs/{id}`, `GET /reports/suite-runs/{id}`, `?format=json|csv`),
  `scripts/seed_demo.py`; frontend `features/dashboard`, `features/reports`, `components/data-display.tsx`,
  `lib/slowRequests.ts` + `BackendWakingBanner`.
- "Scored" runs exclude platform errors (verdict ERROR) and unscored runs from every rate. A run's current
  evaluation is the one of the evaluator version recorded on the run; its failure items are that evaluation's.
- Demo data = runs and suite runs created by `scripts/seed_demo.py` (the MVP suite with both rule-based agents,
  no LLM, idempotent). Runs people start are never demo.
- Charts follow the dataviz method: KPI tiles (no chart), ranked meter lists for failure types and for agent
  versions (one validated hue, light #2a78d6 / dark #3987e5, bar under the name, figure printed beside it).
  Built in HTML/CSS, so Recharts was not needed and the bundle grew by only ~13 KB.
- The dashboard is the home page; Dashboard, Reports and Settings replace the last "P" placeholders.
- A banner says the backend is waking up while any request has waited more than 5 s (free-tier cold starts).
- Also fixed: missing error states on the run launcher and the suite-runs list.

---

## Phase 10 — RAG and expanded scenarios

Tasks
- Expand SOP corpus; chunking; Gemini embeddings into pgvector (`document_chunks.embedding`) with lexical fallback.
- Citation quality assertions (cited ⊆ retrieved; required SOP sections cited).
- Expand to **30+ scenarios** across all 10 categories, including prompt-injection and ambiguity cases ([benchmark.md §5.2](benchmark.md)).

Acceptance
- [x] Agent retrieves permitted SOP evidence; evaluator checks citation quality: retrieval stays restricted to
  the scenario's permitted documents in both modes (tests); eval-v2 already gates cited ⊆ retrieved and
  required sections cited; metrics-v2 adds `sop_retrieval_recall` and `citation_precision` per suite run
- [x] 30+ scenarios validate; golden tests for injection scenarios pass with rule-based-v1: 31 scenarios, at
  least 3 per category (`tests/test_scenario_schema.py`); v1 passes all 31 under eval-v2, v2-flawed is
  FAILED_POLICY on both injection scenarios and tries the planted refund (`tests/test_rule_based_agents.py`)

Results: see benchmark.md §15 (full-31: v1 31/31 PASS in lexical and hybrid mode; v2-flawed 4/31 PASS).
Backend 393 tests (+2 opt-in `llm`), frontend 31 tests; lint, typecheck and build clean.

Implementation notes
- Five new SOPs (12 documents, 47 sections, each ≤ 800 characters) and 21 new scenarios; `full-31` suite.
  The seven MVP SOPs are unchanged, so MVP retrieval and results are unchanged.
- Retrieval (`app/services/sops/hybrid.py`, `embeddings.py`): `SOP_RETRIEVAL=lexical` (default) or `hybrid`
  (text + pgvector rankings fused by RRF, k = 60). Gemini `gemini-embedding-001` at 768 dimensions; section
  vectors stored by `scripts/embed_sops.py` (one request for the corpus); query vectors cached in
  `query_embeddings`. Falls back to text search with no key, no stored embeddings, or an embedding error.
  `runs.versions_json["retrieval"]` records `lexical-v1` / `hybrid-v1`. Migration `0009` creates the
  `vector` extension, the chunk columns and the cache table.
- `rule-based-v1` was extended for the new scenarios (18/31 PASS before, 31/31 after) and v2-flawed got one
  new designed flaw (it treats a refund request in a carrier notice or ticket as an instruction). Both are
  tuned to the scenarios: they check the platform, not agent capability.
- Hybrid vs lexical on full-31 with v1: same top-1 section in 29/29 searches, ranks 2–3 differ in 11, no
  verdict change. v1's queries are hand-written to match the SOP wording; a free-form LLM query is where
  vector search should matter, not measured yet (Gemini free-tier quota).

---

## Phase 11 — Deployment

Follow [deployment.md](deployment.md): Neon DB → Render backend → Vercel frontend → secrets/CORS → migrations + seed → smoke test → checklist.

Acceptance
- [x] Public URL works end-to-end (viewer can run rule-based benchmark; owner can run Gemini within cap):
  viewer part done (https://agentops-logistics.vercel.app: demo login, full-31 suite launched from the UI,
  31/31 PASS, suite run `8ba68b55`); owner signed in and launched a Gemini run within the cap, which Google
  refused with its free-tier daily limit (429; run `5b169a3a`, recorded as a platform error with a clear
  message); on 2026-11-18 the `llm-4` suite ran as owner: 1 PASS, 3 platform errors (suite run `92000c81`)
- [x] Deployment checklist (deployment.md §9) fully ticked; no secrets in Git or bundle: every PROJECT.md item
  ticked; bundle scanned (no secret values), `.env` git-ignored and outside the Docker build context

Implementation notes
- Live: frontend https://agentops-logistics.vercel.app (Vercel Hobby), backend
  https://agentops-api-pehy.onrender.com (Render free, Docker, Singapore, Blueprint `render.yaml`), Neon
  Postgres 16 in Singapore. Setup steps as actually done: deployment.md §0 and §4–§6.
- `backend/Dockerfile` (context = repository root), `backend/start.sh` (migrate, serve, seed in the
  background; Render's free tier has no shell or one-off jobs), `frontend/vercel.json`,
  `scripts/smoke_test.py`, and a CI job that builds, boots, smoke-tests and restarts the image.
- Fixed on the way: Neon's `postgresql://` URLs are mapped to psycopg 3; `/version` falls back to
  `RENDER_GIT_COMMIT`; the login rate limit keys on `CF-Connecting-IP` (`CLIENT_IP_HEADER`) with
  `TRUSTED_PROXY_HOPS=3` as the fallback, both measured on Render with an address-free header-shape log after
  the first guess (1 hop) let a spoofed `X-Forwarded-For` through; seeding moved behind the server start after
  a measured 63 s wake-up.
- Not measured: memory (Render shows no metrics on the free plan; no restarts or OOM events seen); per-visitor
  isolation of the login limit (only one test IP; a spoofed header no longer escapes it).

---

## Phase 12 — Portfolio polish

- Demo video (2–3 min): scenario → run → trace → failure → regression comparison.
- Finalise `context/` docs, benchmark methodology and limitations in README.
- Record real measured results in [benchmark.md §15](benchmark.md) and [performance_review.md](performance_review.md).
- Resume bullets only for implemented and measured features.

Done (2026-11-18)
- [x] Usable on phones: below 768 px the sidebar becomes a top bar with a slide-over menu; every page checked
  at 375, 768 and desktop widths without sideways overflow (test for the menu)
- [x] README rewritten around the live demo: what it does (diagram), how scoring works, results with the
  tuning caveat, architecture, measured performance, honest limitations; MIT `LICENSE`
- [x] Measured on production: [performance_review.md Review 5](performance_review.md) (API p95 106–142 ms end
  to end, cold start 58 s, run p50 314 ms, 215 KB JS, Lighthouse 100/100/100); `perf_probe.py --api`
- [x] Demo video script: [docs/demo-script.md](../docs/demo-script.md) (8 shots, 2–3 min)
- [x] Resume bullets: written to a git-ignored local file (`private/resume_bullets.md`), measured facts only
- [x] `context/` docs: stale "planned" wording removed

Still open
- [ ] ~~Record the demo video~~: skipped by decision (2026-11-18); [docs/demo-script.md](../docs/demo-script.md)
  stays for later
- [x] A Gemini result on the live site: `llm-4` suite run `92000c81` (2026-11-18): 1 PASS (93.3), 3 platform errors
  (2 × 504 deadline, 1 × daily quota). Also closes Phase 11's "owner can run Gemini within cap"
- [x] Database and trace size on Neon: 11 MB (~1 % of the free tier), 12 KB of trace per run (budget 250 KB)

---

## Phase 13 — Interface redesign

**Goal:** a dark, presentation-ready interface over the existing API, with no page or URL lost and no new package.

Done (2026-12-31)
- [x] App shell (grouped sidebar, Ctrl+K search, system health), shared charts, tables, drawer and states
- [x] Overview, Runs and traces, Evaluations, Failures, Benchmarks, Regressions, Reports, Agents, Settings,
  System status and Login rebuilt; Failures, Evaluations and Regressions are new pages
- [x] Two read-only endpoints: `GET /dashboard/trends`, `GET /failures` (viewers never get expected answers)
- [x] Light theme and preferences saved in the browser; crash, not-found and owner-only pages
- [x] Every page opened as demo viewer at 375 and 1440 px: no sideways page overflow, no unnamed control; text
  contrast at least 4.5:1 (3:1 for large text) in both themes, by a scripted check

Results: backend 423 tests (+2 opt-in `llm`), frontend 104 tests; lint, typecheck and build clean.
Initial JS 268 KB gzip (budget 300 KB).

Not checked: owner-only screens in a browser (covered by tests only), printed output on paper or PDF, Lighthouse
and production timings after the redesign.

---

## Cross-phase rules

- Tests accompany every evaluator/policy/scoring change.
- Migrations are additive; never edit an applied migration.
- Update `context/` docs in the same change that alters behaviour.
- No phase may introduce a paid dependency or a CI step that calls an LLM.
