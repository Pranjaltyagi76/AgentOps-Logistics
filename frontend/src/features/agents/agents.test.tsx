import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { renderRoutes, signIn } from '@/test/render'

import { AgentDetailPage } from './AgentDetailPage'
import { AgentListPage } from './AgentListPage'
import { diffConfigs, diffLines } from './diff'
import type { AgentDetail, AgentSummary, ProviderStatus } from './types'

const summary: AgentSummary = {
  id: 'ag1',
  name: 'rule-based-v1',
  version: 1,
  description: 'Rule-based baseline (no LLM).',
  provider: 'rule_based',
  model_id: 'v1',
  status: 'active',
  is_locked: false,
  tool_count: 10,
  updated_at: '2026-11-09T05:00:00Z',
}

const providers: ProviderStatus[] = [
  { provider: 'rule_based', label: 'Rule-based (no LLM)', configured: true, available: true, note: 'Always available.' },
  { provider: 'gemini', label: 'Google Gemini', configured: false, available: false, note: 'Arrives in Phase 6.' },
]

function detail(canEdit: boolean): AgentDetail {
  return {
    ...summary,
    created_at: '2026-11-09T05:00:00Z',
    can_edit: canEdit,
    versions: [{ id: 'ag1', version: 1, status: 'active', is_locked: false, created_at: '2026-11-09T05:00:00Z' }],
    config: {
      name: 'rule-based-v1',
      version: 1,
      description: summary.description,
      provider: 'rule_based',
      model_id: 'v1',
      temperature: 0,
      prompt_version: 'agent_system_v1',
      system_prompt: 'You are a customer support agent.',
      tools: ['get_shipment', 'request_refund'],
      max_steps: 12,
      max_tool_calls: 10,
      timeout_s: 30,
      max_retries: 0,
    },
  }
}

const performance = {
  agent_name: 'rule-based-v1', agent_version: 1, provider: 'rule_based', runs: 20,
  pass_rate: 0.85, mean_score: 91.5, policy_violation_rate: 0.1, mean_latency_ms: 1500,
}
const noFailures = { items: [], next_cursor: null, by_type: [], totals: { scored_runs: 20 } }

function mockApi(agent: AgentDetail, other: Record<string, unknown> = {}) {
  return vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/agents') return { data: [summary] }
    if (url === '/agents/providers') return { data: providers }
    if (url === '/agents/ag1') return { data: agent }
    if (url in other) return { data: other[url] }
    if (url === '/dashboard/summary') return { data: { agent_versions: [performance] } }
    if (url === '/failures') return { data: noFailures }
    if (url === '/runs') return { data: { items: [], next_cursor: null } }
    if (url === '/suites' || url === '/suite-runs') return { data: [] }
    throw new Error(`unexpected GET ${url}`)
  })
}

const routes = [
  { path: '/agents', element: <AgentListPage /> },
  { path: '/agents/:id', element: <AgentDetailPage /> },
]

describe('agent pages', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    signIn(null)
  })

  it('lists agents and provider status without exposing keys', async () => {
    signIn('viewer')
    mockApi(detail(false))
    renderRoutes(routes, '/agents')

    const row = (await screen.findByRole('link', { name: 'rule-based-v1' })).closest('tr')!
    expect(within(row).getByText('Rule-based')).toBeInTheDocument()
    // Profile "v1" and version "v1" are both shown.
    expect(within(row).getAllByText('v1')).toHaveLength(2)
    expect(await within(row).findByText('85%')).toBeInTheDocument()
    expect(await screen.findByText(/API key not configured/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /new agent/i })).not.toBeInTheDocument()
  })

  it('shows config details; only the owner can edit', async () => {
    signIn('viewer')
    mockApi(detail(false))
    const { unmount } = renderRoutes(routes, '/agents/ag1?tab=configuration')
    expect(await screen.findByText('You are a customer support agent.')).toBeInTheDocument()
    expect(screen.getByText('request_refund')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /edit/i })).not.toBeInTheDocument()
    unmount()

    vi.restoreAllMocks()
    signIn('owner')
    mockApi(detail(true))
    renderRoutes(routes, '/agents/ag1')
    expect(await screen.findByRole('link', { name: /edit/i })).toBeInTheDocument()
  })
  it('shows how the version performs, and says so when it was never run', async () => {
    signIn('viewer')
    mockApi(detail(false), {
      '/failures': { ...noFailures, by_type: [{ key: 'missed_escalation', items: 4, runs: 3 }] },
    })
    const { unmount } = renderRoutes(routes, '/agents/ag1')
    const results = await screen.findByRole('group', { name: 'Agent results' })
    expect(within(results).getByText('85%')).toBeInTheDocument()
    expect(within(results).getByText('Of 20 scored runs')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Missed escalation' })).toHaveAttribute(
      'href', '/failures?days=all&visitors=1&agent=rule-based-v1+v1&failure_type=missed_escalation')
    expect(await screen.findByRole('link', { name: /^Run$/ })).toHaveAttribute('href', '/runs/new?agent=ag1')
    unmount()

    vi.restoreAllMocks()
    mockApi(detail(false), { '/dashboard/summary': { agent_versions: [] } })
    renderRoutes(routes, '/agents/ag1')
    expect(await screen.findByText('No scored runs yet')).toBeInTheDocument()
  })

  it('lists versions and compares two of them', async () => {
    signIn('viewer')
    const versions = [
      { id: 'ag2', version: 2, status: 'active', is_locked: false, created_at: '2026-11-10T05:00:00Z' },
      ...detail(false).versions,
    ]
    const v1 = { ...detail(false), versions }
    const v2: AgentDetail = {
      ...v1, id: 'ag2', version: 2,
      config: { ...v1.config, version: 2, max_steps: 6, tools: ['get_shipment', 'search_sop'], system_prompt: 'You are a careful agent.' },
    }
    mockApi(v1, { '/agents/ag2': v2 })
    renderRoutes(routes, '/agents/ag1?tab=versions')
    expect(await screen.findByText(/This is an older version/)).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Agent versions' })
    expect(await within(table).findByText('Not run')).toBeInTheDocument()

    fireEvent.click(within(table).getByRole('link', { name: 'Compare v1 with v2' }))
    const changes = await screen.findByRole('table', { name: 'Changed settings' })
    expect(within(changes).getAllByRole('row')).toHaveLength(2) // header and max steps
    expect(within(changes).getByRole('row', { name: 'Max steps 6 12' })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Prompt changes' })).getByText('You are a careful agent.')).toBeInTheDocument()
  })

  it('lets the owner archive an agent', async () => {
    signIn('owner')
    mockApi(detail(true))
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    renderRoutes(routes, '/agents/ag1')
    fireEvent.click(await screen.findByRole('button', { name: 'Archive' }))
    await vi.waitFor(() => expect(post).toHaveBeenCalledWith('/agents/ag1/archive'))
  })
})

describe('configuration differences', () => {
  it('keeps unchanged lines and marks the rest', () => {
    expect(diffLines('a\nb\nc', 'a\nx\nc\nd').map((l) => `${l.kind}:${l.text}`)).toEqual([
      'same:a', 'removed:b', 'added:x', 'same:c', 'added:d',
    ])
    expect(diffLines('', 'a')).toEqual([{ kind: 'added', text: 'a' }])
  })

  it('ignores the name, version, description and tool order', () => {
    const a = detail(false).config
    const same = diffConfigs(a, { ...a, name: 'other', version: 3, description: 'x', tools: a.tools.toReversed() })
    expect(same).toEqual({ fields: [], toolsAdded: [], toolsRemoved: [], prompt: null })
    const changed = diffConfigs(a, { ...a, timeout_s: 60, tools: ['get_shipment'] })
    expect(changed.fields).toEqual([{ label: 'Timeout', before: '30 s', after: '60 s' }])
    expect(changed.toolsRemoved).toEqual(['request_refund'])
  })
})
