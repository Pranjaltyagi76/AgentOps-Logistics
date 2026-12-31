import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api, ApiError } from '@/lib/api'
import { getPreference, resetPreferences } from '@/lib/preferences'
import { renderRoutes, signIn } from '@/test/render'

import { SettingsPage, type SettingsStatus } from './SettingsPage'

const status: SettingsStatus = {
  app_version: '0.1.0', environment: 'local',
  gemini: { configured: true, model: 'gemini-3.5-flash', thinking_level: 'minimal', requests_per_minute: 5, request_timeout_s: 20 },
  judge: { enabled: false, model: 'gemini-3.5-flash', prompt_version: 'judge_v1', advisory: true },
  limits: {
    llm_runs_per_day: 4, judge_calls_per_day: 4, concurrent_runs: 2, concurrent_llm_runs: 1, queued_runs: 60,
    run_launches_per_minute: 10, request_body_bytes: 1000000,
  },
  usage_today: { llm_runs: 1, judge_calls: 0 },
  versions: { evaluator: 'eval-v2', diagnoser: 'diag-v1' },
}

describe('settings page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    signIn(null)
    resetPreferences()
  })

  it('shows provider status, limits with today usage and versions', async () => {
    signIn('owner')
    vi.spyOn(api, 'get').mockResolvedValue({ data: status })
    renderRoutes([{ path: '/settings', element: <SettingsPage /> }], '/settings')
    expect(await screen.findByText('Key configured')).toBeInTheDocument()
    expect(screen.getByText('1 of 4 used today')).toBeInTheDocument()
    expect(screen.getByText('eval-v2')).toBeInTheDocument()
    expect(screen.getByText('Off')).toBeInTheDocument()
  })

  it('saves preferences in the browser, also when the server cannot be reached', async () => {
    signIn('viewer')
    vi.spyOn(api, 'get').mockRejectedValue(new ApiError({ code: 'x', message: 'Server broke', status: 500 }))
    renderRoutes([{ path: '/settings', element: <SettingsPage /> }], '/settings')
    const light = within(screen.getByRole('group', { name: 'Theme' })).getByRole('button', { name: 'Light' })
    expect(light).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(light)
    expect(light).toHaveAttribute('aria-pressed', 'true')
    expect(getPreference('theme')).toBe('light')
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(light).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Public demo session')).toBeInTheDocument()
    expect(await screen.findByText('Server broke')).toBeInTheDocument()
  })
})
