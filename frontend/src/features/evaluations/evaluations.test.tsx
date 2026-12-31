import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SuiteRunPage } from '@/features/benchmarks/SuiteRunPage'
import type { Suite, SuiteRunDetail, SuiteRunResult } from '@/features/benchmarks/types'
import type { Verdict } from '@/features/runs/types'
import { api } from '@/lib/api'
import { renderRoutes, signIn } from '@/test/render'

import { EvaluationsPage } from './EvaluationsPage'
import { latestPerVersion, matrixRows, toCell } from './matrix'

const result = (scenario: string, verdict: Verdict | null, score: number | null, repeat = 0): SuiteRunResult => ({
  run_id: `${scenario}-${verdict}-${repeat}`, scenario_key: scenario, scenario_version: 1, repeat_index: repeat,
  status: verdict ? 'completed' : 'queued', verdict, score, gate_failures: [],
  main_failure: verdict === 'FAIL' ? 'missing_evidence' : null, latency_ms: 40, tokens: 0,
})

function run(id: string, agent: string, createdAt: string, results: SuiteRunResult[], extra: Partial<SuiteRunDetail> = {}): SuiteRunDetail {
  return {
    id, suite_id: 'su-1', suite_name: 'mvp-10', agent_config_id: agent, agent_name: agent, agent_version: 1,
    provider: 'rule_based', status: 'completed', repeats: 1, total_runs: results.length,
    progress: { done: results.length, active: 0 }, scenarios: [], evaluator_version: 'eval-v2', metrics: null, flaky: [],
    cancel_requested: false, triggered_by_role: 'viewer', is_demo: false, created_at: createdAt,
    started_at: createdAt, finished_at: createdAt, results, ...extra,
  }
}

const good = run('sr-1', 'agent-a', '2026-11-12T05:00:00Z', [result('hub_001', 'PASS', 100), result('refund_001', 'PASS', 90)])
const bad = run('sr-2', 'agent-b', '2026-11-12T06:00:00Z', [result('hub_001', 'PASS', 95), result('refund_001', 'FAIL', 40)])
const older = run('sr-0', 'agent-b', '2026-11-11T06:00:00Z', [result('hub_001', 'FAIL', 10)])
const active = run('sr-3', 'agent-a', '2026-11-12T07:00:00Z', [], {
  status: 'running', total_runs: 10, progress: { done: 4, active: 6 },
})

const suite: Suite = {
  id: 'su-1', name: 'mvp-10', title: 'MVP set', description: '', status: 'active', tag: null, scenario_keys: null,
  pinned_versions: {}, resolve_problem: null, created_at: '', updated_at: '',
  resolved: ['hub_001', 'refund_001'].map((key) => ({ scenario_key: key, version: 1, title: `Title of ${key}`, category: 'delay' })),
}

function mockGet(runs: SuiteRunDetail[]) {
  return vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/suites') return { data: [suite, { ...suite, id: 'su-2', title: 'Full set' }] }
    if (url === '/suite-runs') return { data: runs }
    const detail = runs.find((r) => url === `/suite-runs/${r.id}`)
    if (detail) return { data: detail }
    if (url === '/agents') return { data: [{ id: 'ag-1', name: 'agent-a', version: 1, provider: 'rule_based' }, { id: 'ag-2', name: 'gemini', version: 1, provider: 'gemini' }] }
    if (url === '/agents/providers') return { data: [{ provider: 'gemini', label: 'Gemini', available: true, configured: true }] }
    if (url === '/scenarios') return { data: { items: [], next_cursor: null, total: 0 } }
    throw new Error(`unexpected GET ${url}`)
  })
}

const routes = [
  { path: '/evaluations', element: <EvaluationsPage /> },
  { path: '/suite-runs/:id', element: <SuiteRunPage /> },
]

describe('evaluations', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    signIn(null)
  })

  it('compares the newest run of each version, scenario by scenario', async () => {
    signIn('viewer')
    mockGet([bad, good, older])
    renderRoutes(routes, '/evaluations')
    const table = await screen.findByRole('table', { name: 'Scenario results' })
    const link = await within(table).findByRole('link', { name: /Fail/ })
    expect(link).toHaveAttribute('href', '/runs/refund_001-FAIL-0')
    expect(within(table).getAllByRole('row')).toHaveLength(3) // header + 2 scenarios

    await userEvent.click(screen.getByRole('button', { name: /Versions differ/ }))
    expect(within(table).queryByText('hub_001')).toBeNull()
    expect(within(table).getByText('refund_001')).toBeInTheDocument()
  })

  it('shows progress and starts a suite run', async () => {
    signIn('viewer')
    mockGet([active])
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: active })
    renderRoutes(routes, '/evaluations')
    expect(await screen.findByText(/4 of 10 runs finished/)).toBeInTheDocument()
    expect(screen.queryByText('Results by scenario')).toBeNull() // nothing completed yet

    await userEvent.click(screen.getByRole('combobox', { name: 'Agent' }))
    expect(await screen.findByRole('option', { name: 'gemini v1 (owner only)' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(screen.getByRole('option', { name: 'agent-a v1' }))
    await userEvent.click(screen.getByRole('button', { name: 'Start 2 runs' }))
    expect(post).toHaveBeenCalledWith('/suites/su-1/runs', { agent_config_id: 'ag-1', repeats: 1 })
    expect(await screen.findByRole('heading', { level: 1, name: 'agent-a v1 on mvp-10' })).toBeInTheDocument()
  })

  it('filters the history and offers a way back when nothing matches', async () => {
    signIn('viewer')
    mockGet([good, { ...older, suite_id: 'su-2', suite_name: 'full-31' }])
    renderRoutes(routes, '/evaluations')
    const table = await screen.findByRole('table', { name: 'Suite runs' })
    await within(table).findByText('agent-b v1')
    const pick = async (filter: string, option: string) => {
      await userEvent.click(screen.getByRole('combobox', { name: filter }))
      await userEvent.click(await screen.findByRole('option', { name: option }))
    }
    await pick('Agent filter', 'agent-b v1')
    expect(within(table).queryByText('agent-a v1')).toBeNull()
    await pick('Suite filter', 'mvp-10')
    expect(screen.getByText('No suite runs match')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(within(table).getByText('agent-a v1')).toBeInTheDocument()
  })

  it('filters the results of a suite run by verdict', async () => {
    signIn('viewer')
    mockGet([bad])
    renderRoutes(routes, '/suite-runs/sr-2')
    const table = await screen.findByRole('table', { name: 'Suite results' })
    expect(screen.getByRole('img', { name: '1 pass, 1 fail' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Fail 1' }))
    expect(within(table).queryByText('hub_001 v1')).toBeNull()
    expect(within(table).getByText('Missing evidence')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Failed policy 0' })).toBeDisabled()
  })

  it('keeps the worst repeat and never counts an unscored run as a pass or a failure', () => {
    const flaky = toCell([result('x', 'PASS', 100), result('x', 'FAILED_POLICY', 50, 1), result('x', 'ERROR', null, 2)])
    expect(flaky).toMatchObject({ passed: 1, scored: 2, worst: { verdict: 'FAILED_POLICY' } })
    expect(toCell([])).toBeNull()
    const rows = matrixRows([good, run('sr-9', 'gemini', '', [result('hub_001', 'ERROR', null)])])
    expect(rows.map((r) => [r.key, r.failing, r.differs])).toEqual([['hub_001', false, false], ['refund_001', false, false]])
    expect(latestPerVersion([older, active, good, bad], 'su-1').map((r) => r.id)).toEqual(['sr-1', 'sr-2'])
  })

  it('preselects the suite a benchmark sent here', async () => {
    signIn('viewer')
    mockGet([])
    renderRoutes(routes, '/evaluations?launch=su-2')
    expect(await screen.findByRole('combobox', { name: 'Suite' })).toBeInTheDocument()
    expect(document.querySelector('#launch-suite')).toHaveTextContent('Full set')
  })
})
