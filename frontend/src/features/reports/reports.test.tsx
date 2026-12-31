import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Toaster } from '@/components/Toaster'
import { api, ApiError } from '@/lib/api'
import { renderRoutes, signIn } from '@/test/render'

import { ReportsPage } from './ReportsPage'

const run = (id: string, suite: string) => ({
  id, suite_name: suite, agent_name: 'rule-based-v1', agent_version: 1, status: 'completed', repeats: 1, total_runs: 4, is_demo: false,
  created_at: '2026-12-01T10:00:00Z', metrics: { task_success_rate: 1, runs: 4, evaluated: 4 },
})

describe('reports', () => {
  beforeEach(() => signIn('viewer'))
  afterEach(() => {
    vi.restoreAllMocks()
    signIn(null)
  })

  it('filters by suite and says when an export fails', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/suite-runs') return { data: [run('a', 'full-31'), run('b', 'llm-4')] }
      throw new ApiError({ code: 'x', message: 'Export broke', status: 500 })
    })
    renderRoutes([{ path: '/reports', element: <><ReportsPage /><Toaster /></> }], '/reports')
    const table = await screen.findByRole('table', { name: 'Reports' })
    await within(table).findByText('llm-4')
    fireEvent.click(screen.getByRole('button', { name: 'full-31' }))
    expect(within(table).queryByText('llm-4')).not.toBeInTheDocument()

    fireEvent.click(within(table).getByRole('button', { name: 'Export benchmark-full-31-a as CSV' }))
    await waitFor(() => expect(screen.getByText('Export broke')).toBeInTheDocument())
  })
})
