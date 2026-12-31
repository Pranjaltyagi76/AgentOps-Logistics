import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { renderRoutes, signIn } from '@/test/render'

import { RequireOwner } from './auth/guards'
import { ErrorPage } from './ErrorPage'
import { NotFoundPage } from './NotFoundPage'

function routes(message: string) {
  const Crash = (): never => {
    throw new Error(message)
  }
  return [{
    errorElement: <ErrorPage />,
    children: [
      { path: '/broken', element: <Crash /> },
      { path: '/dashboard', element: <p>overview page</p> },
      { path: '*', element: <NotFoundPage /> },
    ],
  }]
}

describe('error pages', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('explains a crash, keeps the details at hand and recovers on another page', async () => {
    renderRoutes(routes('x is undefined'), '/broken')
    expect(await screen.findByRole('heading', { name: 'This page crashed' })).toBeInTheDocument()
    expect(screen.getByText(/x is undefined/)).toHaveTextContent('Page: /broken')
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Go to the overview' }))
    expect(await screen.findByText('overview page')).toBeInTheDocument()
    expect(screen.queryByText('This page crashed')).not.toBeInTheDocument()
  })

  it('asks for a reload when the code of a page is gone after an update', async () => {
    renderRoutes(routes('Failed to fetch dynamically imported module: /assets/a.js'), '/broken')
    expect(await screen.findByRole('heading', { name: 'Reload to continue' })).toBeInTheDocument()
    expect(screen.queryByText('Technical details')).not.toBeInTheDocument()
  })

  it('names the address that does not exist', () => {
    renderRoutes(routes(''), '/no/such/page')
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByText('/no/such/page')).toBeInTheDocument()
  })

  it('shows owner-only pages to the owner and explains them to viewers', () => {
    const routes = [{ path: '/agents/new', element: <RequireOwner><p>agent editor</p></RequireOwner> }]
    signIn('viewer')
    const viewer = renderRoutes(routes, '/agents/new')
    expect(screen.getByRole('heading', { name: 'Owner access required' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Overview' })).toHaveAttribute('href', '/dashboard')
    expect(screen.queryByText('agent editor')).not.toBeInTheDocument()
    viewer.unmount()

    signIn('owner')
    renderRoutes(routes, '/agents/new')
    expect(screen.getByText('agent editor')).toBeInTheDocument()
    signIn(null)
  })
})
