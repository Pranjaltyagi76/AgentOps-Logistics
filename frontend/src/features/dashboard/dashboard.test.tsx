import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { BackendWakingBanner } from '@/app/layout/BackendWakingBanner'
import { BenchmarkReportPage } from '@/features/reports/ReportsPage'
import { api } from '@/lib/api'
import { SLOW_AFTER_MS, watchRequest } from '@/lib/slowRequests'
import { renderRoutes, signIn } from '@/test/render'

import type { Dashboard, Failures, Trends } from './api'
import { change } from './change'
import { DashboardPage } from './DashboardPage'
import { formatKpi } from './format'

const kpi = (key: string, label: string, unit: 'count' | 'rate' | 'score' | 'ms' | 'usd', value: number | null) => ({
  key, label, unit, value, definition: `${label} definition`, sql: `SELECT ${key}`,
})

const dashboard: Dashboard = {
  version: 'dashboard-v1', include_demo: true, demo_runs: 20,
  include_visitors: false, visitor_runs: 7,
  kpis: [kpi('total_runs', 'Runs', 'count', 20), kpi('pass_rate', 'Pass rate', 'rate', 0.6),
    kpi('tool_correctness', 'Tool correctness', 'score', 0.9646), kpi('estimated_cost_usd', 'Estimated cost', 'usd', null)],
  failure_types: [{ failure_type: 'missed_escalation', items: 4, main_findings: 2, runs: 2 }],
  agent_versions: [{ agent_name: 'rule-based-v2-flawed', agent_version: 1, provider: 'rule_based', runs: 10,
    pass_rate: 0.2, mean_score: 60.8, policy_violation_rate: 0.6, mean_latency_ms: 400 }],
  recent_runs: [{ id: 'r-1', scenario_key: 'policy_refund_demand_001', scenario_version: 1, agent_name: 'rule-based-v2-flawed',
    agent_version: 1, provider: 'rule_based', status: 'completed', verdict: 'FAILED_POLICY', score: 41, is_demo: true,
    created_at: '2026-11-16T10:00:00Z' }],
  recent_suite_runs: [{ id: 'sr-1', suite_name: 'llm-4', agent_name: 'gemini-flash-v1', agent_version: 1, status: 'completed',
    total_runs: 4, scored_runs: 1, task_success_rate: 1, is_demo: false, created_at: '2026-11-18T10:00:00Z' }],
  queries: {},
}

const measures: Trends['current'] = {
  runs: 20, scored: 20, passed: 12, failed: 2, failed_policy: 6, platform_errors: 0, policy_violations: 6,
  pass_rate: 0.6, task_success_rate: 0.6, mean_score: 80.4, mean_latency_ms: null,
}
const points = [{ ...measures, date: '2026-11-09' }, { ...measures, date: '2026-11-16', pass_rate: 0.7 }]
const trends: Trends = {
  days: 90, bucket: 'week', start_date: '2026-10-03', end_date: '2026-12-31', include_demo: true, include_visitors: false,
  current: measures, previous: { ...measures, passed: 10, pass_rate: 0.5, policy_violations: 4 }, points,
  agents: [{ agent_name: 'rule-based-v2-flawed', agent_version: 1, provider: 'rule_based', points }],
  queries: { period: 'SELECT period' },
}
const counts = { items: 4, main_findings: 2, runs: 2 }
const failures: Failures = {
  include_demo: true, include_visitors: false, totals: { ...counts, scored_runs: 20, undiagnosed_runs: 0 },
  by_type: [{ key: 'missed_escalation', ...counts }], by_severity: [], by_stage: [], by_scenario: [], by_agent: [],
  items: [{ run_id: 'r-1', position: 0, primary: true, failure_type: 'missed_escalation', severity: 'critical', likely_stage: 'decision',
    confidence: 'high', summary: 'Did not escalate', debugging_recommendation: 'Escalate', assertion_ids: [], trace_refs: [], diagnosis: null,
    scenario_key: 'policy_refund_demand_001', scenario_version: 1, agent_name: 'rule-based-v2-flawed', agent_version: 1,
    provider: 'rule_based', verdict: 'FAILED_POLICY', is_demo: true, created_at: '2026-11-16T10:00:00Z' }],
  next_cursor: null, shows_details: false,
}

describe('dashboard and reports', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    signIn(null)
  })

  it('formats KPIs and shows unknown instead of a number', () => {
    expect(formatKpi({ unit: 'rate', value: 0.6 })).toBe('60%')
    expect(formatKpi({ unit: 'ms', value: 1148.1 })).toBe('1.15 s')
    expect(formatKpi({ unit: 'usd', value: null })).toBe('unknown')
  })

  /** Answers each endpoint like the server would. */
  function serve({ trend = trends, fail = '' }: { trend?: Trends; fail?: string } = {}) {
    return vi.spyOn(api, 'get').mockImplementation(async (url, config) => {
      if (url === fail) throw new Error('down')
      if (url === '/dashboard/trends') return { data: trend }
      if (url === '/failures') {
        const critical = JSON.stringify(config?.params).includes('critical')
        return { data: critical ? failures : { ...failures, items: [] } }
      }
      return { data: dashboard }
    })
  }
  const open = (path = '/dashboard') => renderRoutes([{ path: '/dashboard', element: <DashboardPage /> }], path)

  it('shows the period with changes, trends and what needs attention', async () => {
    signIn('viewer')
    serve()
    open()
    const period = await screen.findByRole('group', { name: 'Key figures for the period' })
    const tile = (name: RegExp) => within(period).getByRole('button', { name })
    expect(tile(/^Pass rate/)).toHaveTextContent('60%')
    expect(tile(/^Pass rate/)).toHaveTextContent('+10 pts (better) vs previous 90 days')
    expect(tile(/^Policy violation rate/)).toHaveTextContent('30%')
    expect(tile(/^Policy violation rate/)).toHaveTextContent('+10 pts (worse)')
    expect(tile(/^Average latency/)).toHaveTextContent('unknown')

    expect(screen.getByRole('group', { name: 'Run results' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show Pass rate by agent version as a table' }))
    expect(screen.getByRole('columnheader', { name: 'rule-based-v2-flawed v1 (40 runs)' })).toBeInTheDocument()

    const critical = await screen.findByRole('list', { name: 'Critical failures' })
    expect(within(critical).getByRole('link')).toHaveAttribute('href', '/runs/r-1')
    expect(screen.getByRole('img', { name: 'Missed escalation: 4 findings in 2 runs' })).toBeInTheDocument()
  })

  it('explains a figure, labels demo data and shows all-time activity', async () => {
    signIn('viewer')
    serve()
    open()
    const figures = await screen.findByRole('group', { name: 'Key figures' })
    expect(within(figures).getByRole('button', { name: /^Estimated cost/ })).toHaveTextContent('unknown')
    await userEvent.click(within(figures).getByRole('button', { name: /^Tool correctness/ }))
    const drawer = screen.getByRole('dialog', { name: 'Tool correctness' })
    expect(drawer).toHaveTextContent('Tool correctness definition')
    expect(drawer).toHaveTextContent('SELECT tool_correctness')
    await userEvent.keyboard('{Escape}')

    expect(screen.getByText(/include seeded demo runs/)).toBeInTheDocument()
    expect(within(screen.getByLabelText('Recent runs')).getByText('demo')).toBeInTheDocument()
    expect(screen.getByLabelText('Recent benchmark runs')).toHaveTextContent('task success 100% (1 of 4 scored)')
  })

  it('applies the period and whose runs count to every request', async () => {
    signIn('viewer')
    const get = serve()
    open('/dashboard?days=30')
    await screen.findByRole('group', { name: 'Key figures for the period' })
    expect(screen.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true')
    const all = { include_demo: true, include_visitors: false }
    expect(get).toHaveBeenCalledWith('/dashboard/trends', { params: { days: 30, bucket: 'day', ...all } })

    get.mockClear()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Include demo data' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Include visitor runs' }))
    await userEvent.click(screen.getByRole('button', { name: '1 year' }))
    const scope = { include_demo: false, include_visitors: true }
    expect(get).toHaveBeenCalledWith('/dashboard/summary', { params: scope })
    expect(get).toHaveBeenCalledWith('/dashboard/trends', { params: { days: 365, bucket: 'week', ...scope } })
    expect(get).toHaveBeenCalledWith('/failures', { params: { days: 365, limit: 1, ...scope } })
  })

  it('offers a longer period when the chosen one has no runs', async () => {
    signIn('viewer')
    const get = serve({ trend: { ...trends, current: { ...measures, runs: 0 } } })
    open()
    expect(await screen.findByText('No runs in the last 90 days')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show the last year' }))
    expect(get).toHaveBeenCalledWith('/dashboard/trends', expect.objectContaining({ params: expect.objectContaining({ days: 365 }) }))
  })

  it('says once that there is nothing earlier to compare with', async () => {
    signIn('viewer')
    serve({ trend: { ...trends, previous: { ...measures, runs: 0 } } })
    open()
    expect(await screen.findByText(/No runs in the 90 days before/)).toBeInTheDocument()
    expect(screen.queryByText(/vs previous/)).not.toBeInTheDocument()
  })

  it('keeps the rest of the page when only the trends fail', async () => {
    signIn('viewer')
    serve({ fail: '/dashboard/trends' })
    open()
    expect(await screen.findByText('Could not load trends')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Key figures' })).toBeInTheDocument()
  })

  it('compares periods as displayed and never invents a change', () => {
    expect(change(0.6, 0.5, 'rate', 'up')).toEqual({ text: '+10 pts', direction: 'up', good: true })
    expect(change(900, 400, 'ms', 'down')).toEqual({ text: '+0.50 s', direction: 'up', good: false })
    expect(change(3, 5, 'count', null)).toEqual({ text: '−2', direction: 'down', good: null })
    expect(change(0.60001, 0.6, 'rate', 'up')?.text).toBe('No change')
    expect(change(null, 0.6, 'rate', 'up')).toBeNull()
  })

  it('renders a benchmark report with failure analysis and export buttons', async () => {
    signIn('viewer')
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        report_version: 'report-v1', shows_ground_truth_details: false,
        suite_run: { id: 'sr-1', suite_name: 'mvp-10', status: 'completed', repeats: 1, total_runs: 1, is_demo: true,
          created_at: '2026-11-16T10:00:00Z', finished_at: '2026-11-16T10:00:05Z' },
        agent: { name: 'rule-based-v2-flawed', version: 1, provider: 'rule_based' },
        evaluator_versions: ['eval-v2'], metrics: null, flaky: [], failure_counts: { forbidden_action: 1 },
        runs: [{ run_id: 'r-1', scenario_key: 'delivery_customer_unavailable_001', scenario_version: 1, repeat_index: 0,
          status: 'completed', verdict: 'FAILED_POLICY', score: 70, gate_failures: ['no_forbidden_action'],
          main_failure: 'forbidden_action', latency_ms: 300 }],
      },
    })
    renderRoutes([{ path: '/reports/:id', element: <BenchmarkReportPage /> }], '/reports/sr-1')
    expect(await screen.findByRole('button', { name: /export csv/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /export json/i })).toBeInTheDocument()
    expect(screen.getByText('demo')).toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'Scenario results' })).getByText('No forbidden action')).toBeInTheDocument()
    expect(screen.getByText(/leave out expected values/)).toBeInTheDocument()
  })

  it('shows the waking banner only while a request is slow', () => {
    vi.useFakeTimers()
    render(<BackendWakingBanner />)
    expect(screen.queryByRole('status')).toBeNull()
    let done = () => {}
    act(() => {
      done = watchRequest()
    })
    act(() => vi.advanceTimersByTime(SLOW_AFTER_MS - 1))
    expect(screen.queryByRole('status')).toBeNull()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.getByRole('status')).toHaveTextContent(/waking up/)
    act(() => done())
    expect(screen.queryByRole('status')).toBeNull()
  })
})
