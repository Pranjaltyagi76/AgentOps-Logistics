import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RequireAuth } from '@/app/auth/guards'
import { api, ApiError } from '@/lib/api'
import { getSession } from '@/lib/session'
import { SLOW_AFTER_MS, watchRequest } from '@/lib/slowRequests'
import { renderRoutes, signIn } from '@/test/render'

import { LoginPage } from './LoginPage'

const routes = [
  { path: '/login', element: <LoginPage /> },
  { path: '/dashboard', element: <p>dashboard page</p> },
  { path: '/compare', element: <RequireAuth><p>compare page</p></RequireAuth> },
]

const token = (role: 'owner' | 'viewer', email: string | null) => ({
  data: { access_token: 'jwt', expires_at: new Date(Date.now() + 60_000).toISOString(), role, email },
})

describe('LoginPage', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    signIn(null)
  })

  it('starts a demo viewer session and continues to the app', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue(token('viewer', null))
    renderRoutes(routes, '/login')

    await userEvent.click(screen.getByRole('button', { name: /demo viewer/i }))

    expect(post).toHaveBeenCalledWith('/auth/demo')
    expect(await screen.findByText('dashboard page')).toBeInTheDocument()
    expect(getSession()?.role).toBe('viewer')
  })

  it('returns to the full link, query included, after signing in', async () => {
    vi.spyOn(api, 'post').mockResolvedValue(token('viewer', null))
    const { router } = renderRoutes(routes, '/compare?baseline=a&candidate=b')

    await userEvent.click(await screen.findByRole('button', { name: /demo viewer/i }))

    expect(await screen.findByText('compare page')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?baseline=a&candidate=b')
  })

  it('signs the owner in with email and password', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue(token('owner', 'owner@example.com'))
    renderRoutes(routes, '/login')

    await userEvent.type(screen.getByLabelText('Email'), 'owner@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'correct-horse-battery')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(post).toHaveBeenCalledWith('/auth/login', {
      email: 'owner@example.com',
      password: 'correct-horse-battery',
    })
    await waitFor(() => expect(getSession()?.role).toBe('owner'))
  })

  it('shows the server error for bad credentials', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(
      new ApiError({ code: 'invalid_credentials', message: 'Email or password is incorrect', status: 401 }),
    )
    renderRoutes(routes, '/login')

    await userEvent.type(screen.getByLabelText('Email'), 'owner@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Email or password is incorrect')).toBeInTheDocument()
    expect(getSession()).toBeNull()
  })

  it('says the backend is waking up while a sign-in request is slow', () => {
    vi.useFakeTimers()
    renderRoutes(routes, '/login')
    expect(screen.queryByText(/waking up/)).toBeNull()

    let done = () => {}
    act(() => {
      done = watchRequest()
    })
    act(() => vi.advanceTimersByTime(SLOW_AFTER_MS))
    expect(screen.getByRole('status')).toHaveTextContent(/waking up/)

    act(() => done())
    expect(screen.queryByText(/waking up/)).toBeNull()
  })
})
