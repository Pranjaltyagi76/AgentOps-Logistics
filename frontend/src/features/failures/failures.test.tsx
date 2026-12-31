import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { renderRoutes, signIn } from '@/test/render'

import type { FailurePage, Finding } from './api'
import { FailuresPage } from './FailuresPage'
import { rankFixes } from './fixes'

const finding: Finding = {
  run_id: 'r-1', position: 0, primary: true, failure_type: 'missed_escalation', severity: 'critical', likely_stage: 'decision',
  confidence: 'high', summary: 'Did not escalate', debugging_recommendation: 'Check the escalation SOP', assertion_ids: ['escalation_expected'],
  trace_refs: ['te:4'], diagnosis: null, scenario_key: 'policy_refund_demand_001', scenario_version: 1, agent_name: 'agent-b', agent_version: 2,
  provider: 'rule_based', verdict: 'FAILED_POLICY', is_demo: false, created_at: '2026-11-16T10:00:00Z',
}
const second: Finding = { ...finding, run_id: 'r-2', summary: 'Skipped a lookup', failure_type: 'missing_evidence', severity: 'medium', likely_stage: 'planning', debugging_recommendation: 'Check the prompt' }
const count = (key: string, items: number) => ({ key, items, main_findings: 1, runs: items })
const page: FailurePage = {
  include_demo: true, include_visitors: false,
  totals: { items: 4, main_findings: 2, runs: 2, scored_runs: 8, undiagnosed_runs: 0 },
  by_type: [count('missing_evidence', 3), count('missed_escalation', 1)],
  by_severity: [count('critical', 1), count('medium', 3)],
  by_stage: [count('decision', 1), count('planning', 3)],
  by_scenario: [count('policy_refund_demand_001', 4)],
  by_agent: [{ agent_name: 'agent-b', agent_version: 2, items: 4, main_findings: 2, runs: 2 }],
  items: [finding, second], next_cursor: 'next', shows_details: false,
}

function serve(answer: Partial<FailurePage> = {}) {
  return vi.spyOn(api, 'get').mockImplementation(async (url: string, config?) => {
    if (url === '/failures') {
      const params = config?.params as { cursor?: string }
      return params.cursor ? { data: { ...page, items: [{ ...finding, run_id: 'r-3', summary: 'An older one' }], next_cursor: null } } : { data: { ...page, ...answer } }
    }
    if (url === '/runs/r-1/trace') {
      return { data: { run_id: 'r-1', status: 'completed', events: [{ seq: 4, ref: 'te:4', event_type: 'outcome_submitted', node: null, tool: null, input: null, output: { root_cause: 'hub_congestion', escalation: false }, error: null, evidence_ids: [], duration_ms: null, usage: null, timestamp: '2026-11-16T10:00:00Z' }] } }
    }
    throw new Error(`unexpected GET ${url}`)
  })
}
const open = (path = '/failures') => renderRoutes([{ path: '/failures', element: <FailuresPage /> }], path)
const listing = (params: Record<string, unknown>) => ['/failures', { params: expect.objectContaining({ limit: 25, ...params }) as unknown }] as const

describe('failures page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    signIn(null)
  })

  it('shows the figures, breakdowns in order and suggested fixes', async () => {
    signIn('viewer')
    serve()
    open()
    const figures = await screen.findByRole('group', { name: 'Failure figures' })
    expect(figures).toHaveTextContent('25% of 8 scored runs')
    expect(figures).toHaveTextContent('Planning')
    const stages = within(screen.getByRole('list', { name: 'Likely stage' })).getAllByRole('button')
    expect(stages[0]).toHaveTextContent(/^Planning/) // pipeline order, not by size
    const fixes = await screen.findByRole('list', { name: 'Suggested fixes' })
    expect(within(fixes).getAllByRole('listitem')[0]).toHaveTextContent('Check the escalation SOP') // same count, more severe
    expect(screen.getByText(/hidden for demo viewers/)).toBeInTheDocument()
  })

  it('filters by selecting bars and keeps the filters in the request', async () => {
    signIn('viewer')
    const get = serve()
    open('/failures?days=all&agent=agent-b+v2')
    const types = await screen.findByRole('list', { name: 'Failure types' })
    expect(get).toHaveBeenCalledWith(...listing({ days: undefined, agent_name: 'agent-b', agent_version: 2 }))
    await userEvent.click(within(types).getByRole('button', { name: /^Missing evidence/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Main findings' }))
    expect(get).toHaveBeenCalledWith(...listing({ failure_type: 'missing_evidence', main_only: true, agent_name: 'agent-b' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove filter Missing evidence' }))
    expect(screen.queryByRole('button', { name: /^Remove filter/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true') // the period stays
  })

  it('opens a finding with its cause, fix and cited trace step', async () => {
    signIn('viewer')
    serve()
    open()
    const table = await screen.findByRole('table', { name: 'Findings' })
    await userEvent.click(within(table).getByRole('button', { name: 'Did not escalate' }))
    const drawer = screen.getByRole('dialog', { name: 'Missed escalation' })
    expect(drawer).toHaveTextContent('Check the escalation SOP')
    expect(drawer).toHaveTextContent('choosing the cause and whether to escalate')
    expect(await within(drawer).findByText('hub_congestion')).toBeInTheDocument()
    expect(within(drawer).getByRole('link', { name: /te:4/ })).toHaveAttribute('href', '/runs/r-1#te-4')
    expect(within(drawer).getByRole('link', { name: /Open run/ })).toHaveAttribute('href', '/runs/r-1?tab=failures')
  })

  it('loads more and offers a way out when nothing matches', async () => {
    signIn('viewer')
    serve()
    const { unmount } = open()
    await userEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('An older one')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
    unmount()
    vi.restoreAllMocks()
    serve({ items: [], next_cursor: null, by_type: [], by_stage: [], totals: { ...page.totals, items: 0, runs: 0 } })
    open('/failures?severity=low')
    expect(await screen.findByText('No findings match these filters')).toBeInTheDocument()
  })

  it('ranks fixes by how many runs they would help, then by severity', () => {
    const fixes = rankFixes([second, finding, { ...second, run_id: 'r-4', agent_name: 'agent-c' }])
    expect(fixes.map((f) => [f.recommendation, f.runs])).toEqual([['Check the prompt', 2], ['Check the escalation SOP', 1]])
    expect(fixes[0]!.agents).toEqual(['agent-b v2', 'agent-c v2'])
  })
})
