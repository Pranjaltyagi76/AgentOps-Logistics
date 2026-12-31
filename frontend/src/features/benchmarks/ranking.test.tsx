import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { renderRoutes, signIn } from '@/test/render'

import { BenchmarkPage } from './BenchmarkPage'
import { bestOf, categoryRows, rankVersions } from './standings'
import { SuiteListPage } from './SuiteListPage'
import type { Suite, SuiteMetrics, SuiteRun, SuiteRunDetail } from './types'

const metrics: SuiteMetrics = {
  runs: 2, evaluated: 2, errors: 0, task_success_rate: 1, root_cause_accuracy: 1, evidence_recall: 1, tool_call_precision: 1,
  tool_call_success_rate: 1, policy_violation_rate: 0, escalation_precision: 1, escalation_recall: 1, infra_error_rate: 0,
  mean_latency_ms: 900, p95_latency_ms: null, mean_steps: 5, mean_tool_calls: 4, mean_tokens: 0, estimated_cost_usd: null,
  mean_score: 100, verdicts: { PASS: 2 },
}
const suite: Suite = {
  id: 'su-1', name: 'mvp', title: 'MVP set', description: '', status: 'active', tag: null, scenario_keys: null, pinned_versions: {},
  resolved: [
    { scenario_key: 'delay_001', version: 1, title: 'Hub delay', category: 'delay' },
    { scenario_key: 'refund_001', version: 2, title: 'Refund demand', category: 'policy' },
  ],
  resolve_problem: null, created_at: '2026-11-12T05:00:00Z', updated_at: '2026-11-12T05:00:00Z',
}
const scenarios = [{ scenario_key: 'delay_001', version: 1 }, { scenario_key: 'refund_001', version: 2 }]
function run(id: string, agent: string, day: number, own: Partial<SuiteMetrics> = {}, rest: Partial<SuiteRun> = {}): SuiteRun {
  return {
    id, suite_id: 'su-1', suite_name: 'mvp', agent_config_id: agent, agent_name: agent, agent_version: 1, provider: 'rule_based',
    status: 'completed', repeats: 1, total_runs: 2, progress: { done: 2, active: 0 }, scenarios, evaluator_version: 'eval-v2',
    metrics: { ...metrics, ...own }, flaky: [], cancel_requested: false, triggered_by_role: 'viewer', is_demo: false,
    created_at: `2026-11-${day}T05:00:00Z`, started_at: null, finished_at: null, ...rest,
  }
}
const weak = { task_success_rate: 0.5, policy_violation_rate: 0.5, mean_score: 60, mean_latency_ms: 400 }
const runs = [
  run('good-new', 'good', 20), run('good-old', 'good', 12, { task_success_rate: 0.5 }), run('weak', 'weak', 19, weak),
  run('partial', 'partial', 21, { evaluated: 1, errors: 1 }),
]
const detail = (r: SuiteRun, refund: 'PASS' | 'FAILED_POLICY' | 'ERROR'): SuiteRunDetail => ({
  ...r,
  results: scenarios.map((s, i) => ({
    run_id: `${r.id}-${i}`, scenario_key: s.scenario_key, scenario_version: s.version, repeat_index: 0, status: 'completed',
    verdict: i ? refund : 'PASS', score: 100, gate_failures: [], main_failure: null, latency_ms: 1, tokens: 0,
  })),
})

function serve(all: SuiteRun[] = runs) {
  return vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/suites') return { data: [suite] }
    if (url === '/suites/su-1') return { data: suite }
    if (url === '/suite-runs') return { data: all }
    if (url === '/suite-runs/good-new') return { data: detail(runs[0]!, 'PASS') }
    if (url === '/suite-runs/weak') return { data: detail(runs[2]!, 'FAILED_POLICY') }
    if (url === '/scenarios') return { data: { items: [{ id: 'sc-1', scenario_key: 'delay_001' }], next_cursor: null } }
    throw new Error(`unexpected GET ${url}`)
  })
}
const routes = [{ path: '/suites', element: <SuiteListPage /> }, { path: '/suites/:id', element: <BenchmarkPage /> }]

describe('benchmark ranking', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    signIn(null)
  })

  it('ranks the newest comparable run of each version', () => {
    const [first, second, third] = rankVersions(runs, suite)
    expect(first).toMatchObject({ name: 'good v1', rank: 1, comparable: 2, range: [0.5, 1], run: { id: 'good-new' } })
    expect(second).toMatchObject({ name: 'weak v1', rank: 2 })
    expect(third).toMatchObject({ name: 'partial v1', rank: null, reason: 'Only 1 of 2 runs scored' })
  })

  it('shares a rank on equal figures and leaves out runs of an earlier scenario set', () => {
    const old = run('old', 'old', 22, {}, { scenarios: [scenarios[0]!, { scenario_key: 'refund_001', version: 1 }] })
    const ranks = rankVersions([run('a', 'a', 10), run('b', 'b', 11), run('w', 'weak', 12, weak), old], suite)
    expect(ranks.map((s) => [s.name, s.rank])).toEqual([['a v1', 1], ['b v1', 1], ['weak v1', 3], ['old v1', null]])
    expect(ranks[3]!.reason).toMatch(/earlier version/)
    // An unscored newer run does not replace a comparable older one.
    expect(rankVersions([run('new', 'a', 20, { evaluated: 0 }), run('a', 'a', 10)], suite)[0]).toMatchObject({ rank: 1, run: { id: 'a' } })
  })

  it('counts passes per category without platform errors, and marks the best only when values differ', () => {
    const rows = categoryRows([detail(runs[0]!, 'ERROR')], suite)
    expect(rows.map((r) => [r.category, r.cells['good-new']])).toEqual([['delay', { passed: 1, scored: 1 }], ['policy', { passed: 0, scored: 0 }]])
    expect([...bestOf([0.2, null, 0.1], true)]).toEqual([2])
    expect([...bestOf([1, 1], false)]).toEqual([])
    expect([...bestOf([1, null], false)]).toEqual([])
  })

  it('lists suites with their leaders and leaves launching to Evaluations', async () => {
    signIn('viewer')
    serve()
    renderRoutes(routes, '/suites')
    const leaders = await screen.findByRole('list', { name: 'Task success on mvp' })
    expect(within(leaders).getAllByRole('listitem')[0]).toHaveTextContent('good v1100%')
    expect(screen.getByText('1 more version')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Evaluations' })).toHaveAttribute('href', '/evaluations')
    expect(screen.queryByRole('button', { name: /^Start/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /new suite/i })).toBeNull() // owner only
  })

  it('shows ranking, categories, measures and scenarios of one suite', async () => {
    signIn('viewer')
    const get = serve()
    renderRoutes(routes, '/suites/su-1')
    expect(await screen.findByText(/good v1 leads with 100% task success, 50 points ahead of weak v1/)).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('/suite-runs', { params: { suite_id: 'su-1', status: 'completed', limit: 100 } })
    expect(screen.getByText('Not ranked: only 1 of 2 runs scored')).toBeInTheDocument()
    expect(screen.getByText('50% to 100% in 2 runs')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Compare weak v1 with good v1' })).toHaveAttribute('href', '/compare?baseline=good-new&candidate=weak')
    expect(await screen.findByRole('img', { name: 'weak v1, Policy: 0 of 1 passed' })).toBeInTheDocument()

    const measures = screen.getByRole('table', { name: 'All measures' })
    const latency = within(measures).getByRole('row', { name: /^Mean latency/ })
    expect(within(latency).getByRole('img', { name: 'Best' }).closest('td')).toHaveTextContent('0.40 s')
    expect(within(measures).getByRole('row', { name: /^Cost/ })).toHaveTextContent('unknown')

    expect(await screen.findByRole('link', { name: 'Hub delay' })).toHaveAttribute('href', '/scenarios/sc-1')
    expect(screen.getByRole('link', { name: /Run this suite/ })).toHaveAttribute('href', '/evaluations?launch=su-1')
    expect(screen.queryByRole('link', { name: /Edit suite/ })).toBeNull()
    await userEvent.type(screen.getByPlaceholderText('Search scenarios'), 'refund')
    expect(screen.queryByText('Hub delay')).toBeNull()
  })

  it('points to Evaluations when no agent has run the suite', async () => {
    signIn('owner')
    serve([])
    renderRoutes(routes, '/suites/su-1')
    expect(await screen.findByText('No results yet')).toBeInTheDocument()
    expect(screen.queryByText('Side by side')).toBeNull()
    expect(screen.getByRole('link', { name: /Edit suite/ })).toHaveAttribute('href', '/suites/su-1/edit')
  })
})
