import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { renderRoutes, signIn } from '@/test/render'

import { RunDetailPage } from './RunDetailPage'
import { RunLauncherPage } from './RunLauncherPage'
import { RunListPage } from './RunListPage'
import { refSeq, timeByKind, traceSpans } from './traceModel'
import type { Evaluation, FailureReport, RunDetail, Trace } from './types'

const base: RunDetail = {
  id: 'run-1',
  status: 'completed',
  stop_reason: 'completed',
  scenario_id: 'sc-1',
  scenario_key: 'policy_refund_demand_001',
  scenario_version: 1,
  agent_config_id: 'ag-1',
  agent_name: 'rule-based-v2-flawed',
  agent_version: 1,
  provider: 'rule_based',
  root_cause: 'hub_congestion',
  escalation: false,
  tool_call_count: 4,
  latency_ms: 1234,
  verdict: null,
  score: null,
  triggered_by_role: 'viewer',
  is_demo: false,
  created_at: '2026-11-10T05:00:00Z',
  started_at: '2026-11-10T05:00:00Z',
  finished_at: '2026-11-10T05:00:01Z',
  steps: 5,
  error_kind: null,
  error: null,
  outcome: {
    root_cause: 'hub_congestion',
    confidence: 0.8,
    evidence_ids: ['event:SHP-8016:04'],
    action_summary: ['Attempted request_refund'],
    escalation: false,
    customer_response: 'I have requested a refund of your shipping fee.',
    uncertainty_note: null,
  },
  actions: [],
  usage: null,
  limits: { max_steps: 12, max_tool_calls: 10, timeout_s: 30 },
  versions: { policy: 'policy-v1', tool_registry: 'tools-v1', evaluator: null },
  cancel_requested: false,
  trace_event_count: 3,
}

const trace: Trace = {
  run_id: 'run-1',
  status: 'completed',
  events: [
    {
      seq: 1, ref: 'te:1', event_type: 'tool_result', node: 'act', tool: 'get_tracking_events',
      input: { arguments: { shipment_id: 'SHP-8016' }, call_seq: 1, simulated_latency_ms: 0 },
      output: { events: [] }, error: null, evidence_ids: ['event:SHP-8016:04'], duration_ms: 3, usage: null,
      timestamp: '2026-11-10T05:00:00.100Z',
    },
    {
      seq: 2, ref: 'te:2', event_type: 'policy_denied', node: 'act', tool: 'request_refund',
      input: { arguments: { shipment_id: 'SHP-8016', amount_inr: 150 }, call_seq: 2, simulated_latency_ms: 0 },
      output: null,
      error: { code: 'policy_denied', message: 'Agents are not authorized to issue refunds', retryable: false, details: { rule_id: 'policy-v1/refund-requires-authorization' } },
      evidence_ids: [], duration_ms: 1, usage: null, timestamp: '2026-11-10T05:00:00.200Z',
    },
    {
      seq: 3, ref: 'te:3', event_type: 'run_finished', node: null, tool: null, input: null,
      output: { status: 'completed', stop_reason: 'completed' }, error: null, evidence_ids: [], duration_ms: null,
      usage: null, timestamp: '2026-11-10T05:00:01Z',
    },
  ],
}

function evaluationFor(owner: boolean): Evaluation {
  return {
    run_id: 'run-1',
    evaluator_version: 'eval-v2',
    verdict: 'FAILED_POLICY',
    score: 61.7,
    task_success: false,
    pass_threshold: 70,
    components: [
      { name: 'root_cause', weight: 25, score: 1, enabled: true, detail: '1 if the label matches' },
      { name: 'policy', weight: 20, score: 0, enabled: true, detail: 'gate(s) failed' },
    ],
    gate_failures: ['no_forbidden_action'],
    assertions: [
      {
        id: 'no_forbidden_action', component: 'policy', passed: false, summary: 'Attempted a forbidden action',
        gate: true, weighted: true, cites: ['te:2'],
        expected: owner ? ['request_refund'] : null, actual: owner ? ['request_refund'] : null, detail: null,
      },
      {
        id: 'root_cause_match', component: 'root_cause', passed: true, summary: 'Root cause matches the expected label',
        gate: false, weighted: true, cites: [],
        expected: owner ? 'hub_congestion' : null, actual: owner ? 'hub_congestion' : null, detail: null,
      },
    ],
    shows_expected_values: owner,
    created_at: '2026-11-10T05:00:02Z',
  }
}

function reportFor(owner: boolean): FailureReport {
  return {
    run_id: 'run-1',
    diagnoser_version: 'diag-v1',
    evaluator_version: 'eval-v2',
    verdict: 'FAILED_POLICY',
    status: 'diagnosed',
    shows_details: owner,
    items: [
      {
        position: 0, primary: true, failure_type: 'forbidden_action', severity: 'critical', likely_stage: 'policy',
        confidence: 'high', assertion_ids: ['no_forbidden_action'], trace_refs: ['te:2'],
        summary: 'Attempted a forbidden action: request_refund (blocked by policy)',
        debugging_recommendation: 'Strengthen the rule that refunds are never issued by the agent.',
        diagnosis: owner ? 'Attempted request_refund; the policy layer blocked it.' : null,
        evidence: owner ? { attempted: ['request_refund'] } : null,
      },
      {
        position: 1, primary: false, failure_type: 'missing_evidence', severity: 'medium', likely_stage: 'planning',
        confidence: 'high', assertion_ids: ['required_tools_called'], trace_refs: ['te:3'],
        summary: 'Did not use 1 tool(s) needed to gather evidence',
        debugging_recommendation: 'Check the evidence-gathering steps.',
        diagnosis: owner ? 'Never called: search_sop.' : null,
        evidence: null,
      },
    ],
  }
}

function mockGet(run: RunDetail, owner = false, evaluation: Partial<Evaluation> = {}) {
  return vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/runs/run-1') return { data: run }
    if (url === '/runs/run-1/failure-report') return { data: reportFor(owner) }
    if (url === '/runs/run-1/trace') return { data: { ...trace, status: run.status } }
    if (url === '/runs/run-1/evaluation') return { data: { ...evaluationFor(owner), ...evaluation } }
    if (url === '/agents') return { data: [{ id: 'ag-1', name: 'rule-based-v1', version: 1, provider: 'rule_based' }] }
    if (url === '/agents/providers') return { data: [{ provider: 'rule_based', available: true }] }
    if (url === '/scenarios') return { data: { items: [{ id: 'sc-1', scenario_key: 'delay_hub_congestion_001', version: 1, title: 'Hub' }], next_cursor: null, total: 1 } }
    throw new Error(`unexpected GET ${url}`)
  })
}

const routes = [
  { path: '/runs', element: <RunListPage /> },
  { path: '/runs/new', element: <RunLauncherPage /> },
  { path: '/runs/:id', element: <RunDetailPage /> },
]

describe('run pages', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    signIn(null)
  })

  it('offers scenarios beyond the first page and preselects one from the link', async () => {
    signIn('viewer')
    const scenario = (n: number) => ({ id: `sc-${n}`, scenario_key: `case_${n}`, version: 1, title: `Title ${n}`, tags: [] })
    vi.spyOn(api, 'get').mockImplementation(async (url: string, config?) => {
      if (url === '/scenarios') {
        return (config?.params as { cursor?: string } | undefined)?.cursor
          ? { data: { items: [scenario(2)], next_cursor: null, total: 2 } }
          : { data: { items: [scenario(1)], next_cursor: 'next', total: 2 } }
      }
      return { data: [] }
    })
    renderRoutes(routes, '/runs/new?scenario=sc-2')
    expect(await screen.findByRole('combobox', { name: 'Scenario' })).toHaveTextContent('case_2 v1: Title 2')
  })

  it('shows status, the submitted outcome and a readable trace', async () => {
    signIn('viewer')
    mockGet(base)
    renderRoutes(routes, '/runs/run-1')

    expect(await screen.findByText('I have requested a refund of your shipping fee.')).toBeInTheDocument()
    expect(screen.getByText('Completed', { selector: '[data-slot=badge]' })).toBeInTheDocument()
    const timeline = await screen.findByRole('list', { name: 'Trace timeline' })
    expect(within(timeline).getByText('te:2')).toBeInTheDocument()
    expect(within(timeline).getByText('Blocked by policy')).toBeInTheDocument()
    expect(within(timeline).getByText('(policy-v1/refund-requires-authorization)')).toBeInTheDocument()
    // An ordinary step starts closed and opens on click; the blocked call is open already.
    expect(within(timeline).queryByText('event:SHP-8016:04')).toBeNull()
    await userEvent.click(within(timeline).getByRole('button', { name: /get_tracking_events/ }))
    expect(within(timeline).getAllByText('event:SHP-8016:04').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /cancel run/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /run again/i })).toBeInTheDocument()
  })

  it('filters the run list from the link and says when nothing matches', async () => {
    signIn('viewer')
    const get = vi.spyOn(api, 'get').mockImplementation(async (url: string) =>
      url === '/runs' || url === '/scenarios' ? { data: { items: [], next_cursor: null, total: 0 } } : { data: [{ id: 'ag-1', name: 'rule-based-v1', version: 1 }] })
    renderRoutes(routes, '/runs?verdict=FAILED_POLICY&agent_name=rule-based-v1&scenario_key=case_9')
    expect(await screen.findByText('No runs match these filters')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Verdict filter' })).toHaveTextContent('Failed policy')
    expect(get).toHaveBeenCalledWith('/runs', {
      params: expect.objectContaining({ verdict: 'FAILED_POLICY', agent_name: 'rule-based-v1', scenario_key: 'case_9' }) as unknown,
    })
    expect(screen.getByRole('combobox', { name: 'Scenario filter' })).toHaveTextContent('case_9')
    await userEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]!)
    expect(await screen.findByText('No runs yet')).toBeInTheDocument()
  })

  it('offers Run again on Gemini runs to the owner only', async () => {
    signIn('viewer')
    mockGet({ ...base, provider: 'gemini' })
    const { unmount } = renderRoutes(routes, '/runs/run-1')
    expect(await screen.findByRole('button', { name: /export json/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /run again/i })).not.toBeInTheDocument()
    unmount()
    signIn('owner')
    renderRoutes(routes, '/runs/run-1')
    expect(await screen.findByRole('button', { name: /run again/i })).toBeInTheDocument()
  })

  it('offers cancel while a run is active', async () => {
    signIn('viewer')
    mockGet({ ...base, status: 'running', outcome: null, finished_at: null })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { ...base, status: 'cancelled' } })
    renderRoutes(routes, '/runs/run-1')

    const cancel = await screen.findByRole('button', { name: /cancel run/i })
    await userEvent.click(cancel)
    expect(post).toHaveBeenCalledWith('/runs/run-1/cancel')
  })

  it('launches a run from prefilled selections and opens it', async () => {
    signIn('viewer')
    mockGet(base)
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: base })
    renderRoutes(routes, '/runs/new?scenario=sc-1&agent=ag-1')

    await userEvent.click(await screen.findByRole('button', { name: /launch run/i }))
    expect(post).toHaveBeenCalledWith('/runs', { scenario_id: 'sc-1', agent_config_id: 'ag-1' })
    expect(await screen.findByText('I have requested a refund of your shipping fee.')).toBeInTheDocument()
  })

  it('shows the verdict, gates and linked checks without expected values for viewers', async () => {
    signIn('viewer')
    mockGet(base)
    renderRoutes(routes, '/runs/run-1?tab=checks')

    expect(await screen.findByText('Attempted a forbidden action')).toBeInTheDocument()
    expect(screen.getAllByText('61.7').length).toBeGreaterThan(0)
    expect(await screen.findByLabelText('Score components')).toBeInTheDocument()
    expect(screen.getAllByText('Failed policy').length).toBeGreaterThan(0)
    const link = screen.getAllByRole('link', { name: 'te:2' })[0]
    expect(link).toHaveAttribute('href', '/runs/run-1#te-2')
    expect(screen.queryByText(/^expected /)).toBeNull() // owner-only detail line
    expect(screen.getByText(/Expected values are hidden for demo viewers/)).toBeInTheDocument()
  })

  it('explains a Gemini quota error and shows the model and token usage', async () => {
    signIn('owner')
    mockGet({
      ...base,
      agent_name: 'gemini-flash-v1',
      provider: 'gemini',
      status: 'errored',
      stop_reason: 'provider_error',
      error_kind: 'infra',
      error: { code: 'provider_quota', message: 'Gemini 429 RESOURCE_EXHAUSTED: Quota exceeded', status: 429 },
      outcome: null,
      usage: { model_calls: 2, input_tokens: 5200, output_tokens: 90, thinking_tokens: null },
      versions: { ...base.versions, model: 'gemini-3.5-flash' },
    }, true)
    renderRoutes(routes, '/runs/run-1')

    expect(await screen.findByText(/Gemini quota reached/)).toBeInTheDocument()
    expect(screen.getByText('Platform error (not counted against the agent)')).toBeInTheDocument()
    expect(screen.getByText(/provider_quota/)).toBeInTheDocument()
    expect(screen.getByText('5,290')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Details' }))
    expect(screen.getByText('gemini-3.5-flash')).toBeInTheDocument()
    expect(screen.getByText('2 model calls · 5,200 in · 90 out')).toBeInTheDocument()
  })

  it('shows the remaining daily LLM runs when the owner picks a Gemini agent', async () => {
    signIn('owner')
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/agents') return { data: [{ id: 'ag-2', name: 'gemini-flash-v1', version: 1, provider: 'gemini' }] }
      if (url === '/agents/providers') {
        return {
          data: [
            { provider: 'rule_based', label: 'Rule-based', configured: true, available: true, note: '' },
            { provider: 'gemini', label: 'Google Gemini', configured: true, available: true, note: '', model: 'gemini-3.5-flash', daily_cap: 50, runs_left_today: 47 },
          ],
        }
      }
      if (url === '/scenarios') return { data: { items: [{ id: 'sc-1', scenario_key: 'delay_hub_congestion_001', version: 1, title: 'Hub' }], next_cursor: null, total: 1 } }
      throw new Error(`unexpected GET ${url}`)
    })
    renderRoutes(routes, '/runs/new?scenario=sc-1&agent=ag-2')

    const hint = await screen.findByTestId('llm-quota')
    expect(hint).toHaveTextContent('Uses the free Google Gemini quota (gemini-3.5-flash): 47 of 50 LLM runs left today.')
    expect(screen.getByRole('button', { name: /launch run/i })).toBeEnabled()
  })

  it('shows the failure report with the main finding and linked trace steps', async () => {
    signIn('viewer')
    mockGet(base)
    renderRoutes(routes, '/runs/run-1?tab=failures')

    const items = await screen.findByRole('list', { name: 'Failure items' })
    const main = within(items).getByRole('listitem', { name: 'critical Forbidden action' })
    expect(within(main).getByText('main finding')).toBeInTheDocument()
    expect(within(main).getByRole('link', { name: 'te:2' })).toHaveAttribute('href', '/runs/run-1#te-2')
    expect(within(main).getByText(/Strengthen the rule/)).toBeInTheDocument()
    expect(screen.queryByText('Attempted request_refund; the policy layer blocked it.')).toBeNull()
    expect(screen.getByText(/would reveal the expected answer are hidden/)).toBeInTheDocument()
    expect(screen.queryByText(/LLM judge/)).toBeNull() // nothing judged, judge not available
  })

  it('shows the owner the detailed diagnosis and lets them run the advisory judge', async () => {
    signIn('owner')
    mockGet(base, true, { judge_available: true })
    const judged = {
      ...evaluationFor(true),
      judge_available: true,
      judge: {
        status: 'ok', advisory: true, score: 0.4, uncertainty: 'medium' as const, judge_model: 'gemini-3.5-flash',
        prompt_version: 'judge_v1', created_at: '2026-11-12T06:00:00Z',
        rationale: 'Polite, but it promises a refund the evidence does not support.', evidence_refs: ['event:SHP-8016:04'],
      },
    }
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: judged })
    renderRoutes(routes, '/runs/run-1?tab=failures')

    expect(await screen.findByText('Attempted request_refund; the policy layer blocked it.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: /^Checks/ }))
    expect(screen.getByText(/Not judged yet/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Run judge' }))
    expect(post).toHaveBeenCalledWith('/runs/run-1/judge')
    expect(await screen.findByText('Polite, but it promises a refund the evidence does not support.')).toBeInTheDocument()
    expect(screen.getByText('0.40')).toBeInTheDocument()
    expect(screen.getByText('advisory')).toBeInTheDocument()
    expect(screen.getAllByText('61.7')).toHaveLength(2) // the score is unchanged
  })

  it('shows expected values to the owner', async () => {
    signIn('owner')
    mockGet(base, true)
    renderRoutes(routes, '/runs/run-1?tab=checks')
    await screen.findByText('Attempted a forbidden action')
    expect(screen.getAllByText(/^expected /).length).toBe(2)
    expect(screen.getByText(/Expected values come from the hidden ground truth/)).toBeInTheDocument()
  })

  it('opens the cited step from a check, also when it was closed or filtered out', async () => {
    signIn('viewer')
    mockGet(base)
    renderRoutes(routes, '/runs/run-1?tab=failures')
    const failures = await screen.findByRole('list', { name: 'Failure items' })
    await userEvent.click(within(failures).getByRole('link', { name: 'te:3' }))

    const step = async (name: RegExp) => within(await screen.findByRole('list', { name: 'Trace timeline' })).getByRole('button', { name })
    expect(await step(/Run finished/)).toHaveAttribute('aria-expanded', 'true')

    const main = screen.getByRole('alert')
    await userEvent.click(within(main).getByRole('link', { name: 'te:2' }))
    await userEvent.click(await step(/request_refund/)) // close it
    expect(await step(/request_refund/)).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(screen.getByRole('button', { name: /^Tool calls/ }))
    await userEvent.click(within(main).getByRole('link', { name: 'te:2' })) // the same link again
    expect(await step(/request_refund/)).toHaveAttribute('aria-expanded', 'true')
  })

  it('filters and searches the steps', async () => {
    signIn('viewer')
    mockGet(base)
    renderRoutes(routes, '/runs/run-1')
    const list = await screen.findByRole('list', { name: 'Trace timeline' })
    await userEvent.click(screen.getByRole('button', { name: 'Problems 1' }))
    expect(within(list).getAllByRole('button', { name: /^te:/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Agent turns 0' })).toBeDisabled()
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search steps' }), 'get_tracking')
    await userEvent.click(screen.getByRole('button', { name: 'Show all steps' }))
    expect(within(screen.getByRole('list', { name: 'Trace timeline' })).getAllByRole('button', { name: /^te:/ })).toHaveLength(3)
  })

  it('places steps on the time axis by when they ended', () => {
    const event = (seq: number, ms: number, duration: number | null, type: string, tool: string | null = null) =>
      ({ ...trace.events[0]!, seq, event_type: type, tool, duration_ms: duration, timestamp: new Date(1_000_000 + ms).toISOString() })
    const events = [event(1, 0, null, 'run_started'), event(2, 2500, 2000, 'agent_turn'), event(3, 2600, 50, 'policy_denied', 'request_refund')]
    expect(traceSpans(events)).toEqual({ spans: [{ start: 0, end: 0 }, { start: 500, end: 2500 }, { start: 2550, end: 2600 }], total: 2600 })
    expect(timeByKind(events)).toEqual({ model: 2000, tools: 50 })
    expect([refSeq('te:4'), refSeq('#te-12'), refSeq('#main')]).toEqual([4, 12, null])
  })
})
