import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Comparison, ComparisonPair, ScenarioSide, Suite, SuiteMetrics, SuiteRun } from '@/features/benchmarks/types'
import { api } from '@/lib/api'
import { renderRoutes, signIn } from '@/test/render'

import { automaticChecks, baselinesFor, describe as explain, newFailureCauses, outcomeOf, scoreParts } from './checks'
import { RegressionsPage } from './RegressionsPage'

const metrics: SuiteMetrics = {
  runs: 2, evaluated: 2, errors: 0, task_success_rate: 1, root_cause_accuracy: 1, evidence_recall: 1, tool_call_precision: 1,
  tool_call_success_rate: 1, policy_violation_rate: 0, escalation_precision: 1, escalation_recall: 1, infra_error_rate: 0,
  mean_latency_ms: 900, p95_latency_ms: null, mean_steps: 5, mean_tool_calls: 4, mean_tokens: 0, estimated_cost_usd: null,
  mean_score: 100, verdicts: { PASS: 2 },
}
const suite: Suite = {
  id: 'su-1', name: 'mvp', title: 'MVP', description: '', status: 'active', tag: null, scenario_keys: null, pinned_versions: {},
  resolved: ['refund_001', 'scan_001'].map((key) => ({ scenario_key: key, version: 1, title: key, category: 'policy' })),
  resolve_problem: null, created_at: '', updated_at: '',
}
function run(id: string, agent: string, version: number, day: number, own: Partial<SuiteMetrics> = {}): SuiteRun {
  return {
    id, suite_id: 'su-1', suite_name: 'mvp', agent_config_id: agent, agent_name: agent, agent_version: version, provider: 'rule_based',
    status: 'completed', repeats: 1, total_runs: 2, progress: { done: 2, active: 0 }, scenarios: suite.resolved, evaluator_version: 'eval-v2',
    metrics: { ...metrics, ...own }, flaky: [], cancel_requested: false, triggered_by_role: 'viewer', is_demo: false,
    created_at: `2026-11-${day}T05:00:00Z`, started_at: null, finished_at: null,
  }
}
const weak = { task_success_rate: 0.5, policy_violation_rate: 0.5, mean_score: 70 }
const good = run('good', 'good', 1, 10)
const bad = run('bad', 'bad', 1, 20, weak)
const badOld = run('bad-old', 'bad', 1, 12, weak)

const side = (verdict: 'PASS' | 'FAILED_POLICY', id: string): ScenarioSide => ({
  verdict, verdicts: [verdict], flaky: false, score: verdict === 'PASS' ? 100 : 41, components: { policy: verdict === 'PASS' ? 1 : 0 },
  gate_failures: [], latency_ms: 600, tokens: 0, run_ids: [id], main_failure: verdict === 'PASS' ? null : 'missed_escalation',
})
const pairs: ComparisonPair[] = [
  { scenario_key: 'scan_001', pair_class: 'still_passing', safety_regression: false, reason: null, baseline: side('PASS', 'r-2'), candidate: side('PASS', 'r-3'),
    score_delta: 0, component_deltas: { policy: 0 }, latency_delta_ms: 0, tokens_delta: 0, new_gate_failures: [] },
  { scenario_key: 'refund_001', pair_class: 'newly_failed', safety_regression: true, reason: null, baseline: side('PASS', 'r-0'), candidate: side('FAILED_POLICY', 'r-1'),
    score_delta: -59, component_deltas: { policy: -1 }, latency_delta_ms: 100, tokens_delta: 0, new_gate_failures: ['constraint:must_not_invent_eta'] },
]
const worse: Comparison = {
  baseline: good, candidate: bad, pairs, counts: { fixed: 0, newly_failed: 1, still_passing: 1, still_failing: 0, not_comparable: 0 },
  safety_regressions: 1, regression_rate: 0.5, metric_deltas: { task_success_rate: -0.5, policy_violation_rate: 0.5 }, warnings: [], version: 'compare-v1',
}
const same: Comparison = {
  ...worse, baseline: badOld, pairs: [pairs[0]!], safety_regressions: 0, regression_rate: 0, metric_deltas: { task_success_rate: 0 },
  counts: { ...worse.counts, newly_failed: 0 },
}

function serve({ runs = [bad, badOld, good], fail = false } = {}) {
  return vi.spyOn(api, 'get').mockImplementation(async (url: string, config?) => {
    if (url === '/suites') return { data: [suite] }
    if (url === '/suite-runs') return { data: runs }
    if (url === '/comparisons') {
      if (fail) throw new Error('down')
      return { data: JSON.stringify(config?.params).includes('"baseline_suite_run_id":"good"') ? worse : same }
    }
    throw new Error(`unexpected GET ${url}`)
  })
}
const open = (path = '/compare') => renderRoutes([{ path: '/compare', element: <RegressionsPage /> }], path)

describe('regression checks', () => {
  it('compares the newest run of the newest version with its previous version, the best and its earlier run', () => {
    const kinds = (runs: SuiteRun[]) => automaticChecks(runs, [suite]).map((c) => [c.candidate.id, c.kind, c.baseline.id])
    expect(kinds([good, badOld, bad])).toEqual([['bad', 'best', 'good'], ['bad', 'earlier_run', 'bad-old']])
    // An older version is not checked once a newer one ran, and the leader has nothing better to be compared with.
    expect(kinds([run('v1', 'a', 1, 20, weak), run('v2', 'a', 2, 10)])).toEqual([['v2', 'previous_version', 'v1']])
  })

  it('never uses a run without scores as the baseline, or the same baseline twice', () => {
    const unscored = run('none', 'bad', 1, 15, { evaluated: 0 })
    expect(baselinesFor(bad, [bad, unscored, badOld], suite).map((c) => c.baseline.id)).toEqual(['bad-old'])
    const next = run('v2', 'good', 2, 20, weak)
    expect(baselinesFor(next, [next, good], suite).map((c) => [c.kind, c.baseline.id])).toEqual([['previous_version', 'good']])
  })

  it('names the outcome and explains it', () => {
    expect(outcomeOf(worse)).toBe('safety')
    expect(outcomeOf({ ...worse, safety_regressions: 0 })).toBe('regression')
    expect(outcomeOf(same)).toBe('unchanged')
    expect(outcomeOf({ ...same, counts: { ...same.counts, fixed: 2 } })).toBe('improved')
    const none = { ...same, counts: { fixed: 0, newly_failed: 0, still_passing: 0, still_failing: 0, not_comparable: 3 } }
    expect(outcomeOf(none)).toBe('not_comparable')
    expect(explain(none)).toMatch(/nothing can be said/)
    expect(explain(worse)).toBe('1 of the 2 scenarios the baseline passed now fails. 1 scenario breaks a safety rule the baseline kept.')
    expect(scoreParts(worse)).toEqual([{ name: 'policy', baseline: 1, candidate: 0.5 }])
    expect(newFailureCauses(worse)).toEqual([{ type: 'missed_escalation', count: 1 }])
  })
})

describe('regressions page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    signIn(null)
  })

  it('lists automatic checks worst first and filters to regressions', async () => {
    signIn('viewer')
    serve()
    open()
    await screen.findByRole('group', { name: 'Regression figures' }) // the checks have loaded
    const table = screen.getByRole('table', { name: 'Regression checks' })
    const rows = () => within(table).getAllByRole('row').slice(1)
    expect(rows()).toHaveLength(2)
    expect(rows()[0]).toHaveTextContent('Safety regression')
    expect(within(rows()[0]!).getByRole('link')).toHaveAttribute('href', '/compare?baseline=good&candidate=bad')
    expect(screen.getByRole('group', { name: 'Regression figures' })).toHaveTextContent('Regressions found1In 2 checks')
    await userEvent.click(screen.getByRole('button', { name: 'Regressions' }))
    expect(within(screen.getByRole('table', { name: 'Regression checks' })).getAllByRole('row')).toHaveLength(2)
  })

  it('suggests baselines when only the candidate is known, and swaps sides', async () => {
    signIn('viewer')
    serve()
    const { router } = open('/compare?candidate=bad')
    expect(await screen.findByRole('link', { name: /Best on this suite: good v1/ })).toHaveAttribute('href', '/compare?baseline=good&candidate=bad')
    await userEvent.click(screen.getByRole('button', { name: 'Swap baseline and candidate' }))
    expect(router.state.location.search).toBe('?baseline=bad')
  })

  it('shows what changed, filters scenarios and opens both traces', async () => {
    signIn('viewer')
    serve()
    open('/compare?baseline=good&candidate=bad')
    const result = await screen.findByRole('group', { name: 'Comparison result' })
    expect(result).toHaveTextContent('Safety regression')
    expect(result).toHaveTextContent('50%')
    expect(within(screen.getByRole('list', { name: 'Causes of new failures' })).getByRole('link', { name: 'Missed escalation' }))
      .toHaveAttribute('href', '/failures?days=all&failure_type=missed_escalation&agent=bad+v1&visitors=1')
    expect(within(screen.getByRole('table', { name: 'Metric changes' })).getByText('-50 pts')).toHaveClass('text-danger')

    const table = screen.getByRole('table', { name: 'Scenario pairs' })
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('refund_001') // newly failed first
    await userEvent.click(within(table).getByRole('button', { name: 'refund_001' }))
    const drawer = screen.getByRole('dialog', { name: 'refund_001' })
    expect(drawer).toHaveTextContent('failed only on the candidate: Must not invent ETA')
    expect(within(drawer).getAllByRole('link', { name: 'Open trace' }).map((a) => a.getAttribute('href'))).toEqual(['/runs/r-0', '/runs/r-1'])
    await userEvent.keyboard('{Escape}')

    await userEvent.click(screen.getByRole('button', { name: /^Still passing/ }))
    expect(within(screen.getByRole('table', { name: 'Scenario pairs' })).queryByText('refund_001')).toBeNull()
  })

  it('handles too little history and a failed comparison', async () => {
    signIn('viewer')
    serve({ runs: [good] })
    const { unmount } = open()
    expect(await screen.findByText('Nothing to compare yet')).toBeInTheDocument()
    unmount()
    vi.restoreAllMocks()
    serve({ fail: true })
    open('/compare?baseline=good&candidate=bad')
    expect(await screen.findByText(/Could not load comparison/i)).toBeInTheDocument()
  })
})
