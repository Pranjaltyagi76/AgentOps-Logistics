import { Lock } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router'

import { PageMessage } from '@/app/PageMessage'
import { Button } from '@/components/ui/button'

import { useAuth } from './context'

/** Sends signed-out visitors to /login, remembering where they were going. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const location = useLocation()
  if (!session) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}${location.hash}` }} />
  return <>{children}</>
}

/** UI guard only; the API enforces the owner role independently. */
export function RequireOwner({ children }: { children: ReactNode }) {
  const { isOwner } = useAuth()
  if (!isOwner) {
    return (
      <PageMessage icon={Lock} title="Owner access required" actions={<Button asChild variant="outline"><Link to="/dashboard">Go to Overview</Link></Button>}>
        Demo viewers can look at everything here but not change it. Sign in as the owner to edit.
      </PageMessage>
    )
  }
  return <>{children}</>
}
