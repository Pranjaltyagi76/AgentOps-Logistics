import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api, ApiError } from '@/lib/api'
import { renderRoutes, signIn } from '@/test/render'

import { AppShell } from './AppShell'

function renderShell(path = '/dashboard') {
  return renderRoutes(
    [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { path: 'dashboard', element: <p>dashboard page</p> },
          { path: 'runs', element: <p>runs page</p> },
          { path: 'runs/:id', element: <p>run detail page</p> },
          { path: 'agents/new', element: <p>new agent page</p> },
          { path: 'suite-runs/:id', element: <p>suite run page</p> },
        ],
      },
    ],
    path,
  )
}

const run = {
  id: '11111111-1111-4111-8111-111111111111', scenario_key: 'delay_hub_congestion_001', agent_name: 'rule-based-v1',
  agent_version: 1, status: 'completed', verdict: 'PASS', created_at: '2026-12-01T10:00:00Z',
}

function mockApi(overrides: Record<string, () => unknown> = {}) {
  const responses: Record<string, () => unknown> = {
    '/health': () => ({ status: 'ok', db: 'ok' }),
    '/runs': () => ({ items: [run], next_cursor: null }),
    '/scenarios': () => ({ items: [], next_cursor: null, total: 0 }),
    ...overrides,
  }
  return vi.spyOn(api, 'get').mockImplementation(async (url: string) => ({ data: responses[url]?.() ?? [] }))
}

describe('app shell', () => {
  beforeEach(() => {
    mockApi()
  })
  afterEach(() => {
    signIn(null)
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('opens the mobile menu, closes it on Escape and after navigating', () => {
    signIn('viewer')
    renderShell()
    expect(screen.getByText('dashboard page')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()

    const toggle = screen.getByRole('button', { name: 'Open menu' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    const menu = screen.getByRole('dialog', { name: 'Menu' })
    expect(within(menu).getByRole('link', { name: 'Runs' })).toBeInTheDocument()
    expect(within(menu).getByText('Demo viewer')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Close menu' }).length).toBeGreaterThan(0)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name: 'Runs' }))
    expect(screen.getByText('runs page')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
  })

  it('marks the section a detail page belongs to and collapses the sidebar', () => {
    signIn('viewer')
    const { unmount } = renderShell('/suite-runs/abc')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Evaluations' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Runs' })).not.toHaveAttribute('aria-current')
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    unmount()

    renderShell()
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Runs' })).toBeInTheDocument()
  })

  it('opens the search with Ctrl+K, finds a run by words of its scenario and opens it', async () => {
    signIn('viewer')
    renderShell()
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
    const input = screen.getByRole('combobox', { name: 'Search' })
    expect(screen.queryByRole('option', { name: 'New agent' })).not.toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'hub delay' } })
    expect(await screen.findByRole('option', { name: /delay_hub_congestion_001/ })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(await screen.findByText('run detail page')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('moves through results with the arrow keys and offers owner actions to owners only', () => {
    signIn('owner')
    renderShell()
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    const input = screen.getByRole('combobox', { name: 'Search' })
    fireEvent.change(input, { target: { value: 'new' } })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: 'New agent' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText('new agent page')).toBeInTheDocument()
  })

  it('says when nothing matches or a source failed, and opens a pasted run ID', async () => {
    mockApi({ '/runs': () => { throw new ApiError({ code: 'x', message: 'x', status: 500 }) } })
    signIn('viewer')
    renderShell()
    fireEvent.keyDown(document, { key: 'k', metaKey: true })
    const input = screen.getByRole('combobox', { name: 'Search' })
    fireEvent.change(input, { target: { value: 'zzz' } })
    expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument()
    expect(await screen.findByText(/Some results could not be loaded/)).toBeInTheDocument()
    fireEvent.change(input, { target: { value: run.id } })
    fireEvent.click(screen.getByRole('option', { name: `Open run ${run.id}` }))
    expect(await screen.findByText('run detail page')).toBeInTheDocument()
  })

  it.each([
    [null, 'API unreachable'],
    [503, 'Database down'],
  ])('shows a failed health check (status %s) as "%s"', async (status, label) => {
    mockApi({ '/health': () => { throw new ApiError({ code: 'x', message: 'x', status }) } })
    signIn('viewer')
    renderShell()
    expect(await screen.findByRole('link', { name: `System health: ${label}` })).toBeInTheDocument()
  })
})
