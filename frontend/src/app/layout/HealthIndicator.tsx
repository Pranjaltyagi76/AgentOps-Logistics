import { Link } from 'react-router'

import { checkStates, useHealth, type CheckState } from '@/features/status/api'
import { cn } from '@/lib/utils'

const POLL_MS = 60_000

function describe(api: CheckState, db: CheckState): { label: string; dot: string } {
  if (api === 'loading') return { label: 'Checking', dot: 'bg-muted-foreground animate-pulse' }
  if (api === 'unreachable') return { label: 'API unreachable', dot: 'bg-danger' }
  if (db !== 'ok') return { label: 'Database down', dot: 'bg-danger' }
  return { label: 'Operational', dot: 'bg-success' }
}

/** Live result of GET /health; opens System status. Below lg only the dot shows, unless there is a problem. */
export function HealthIndicator() {
  const health = useHealth(POLL_MS)
  const { api, db } = checkStates(health)
  const { label, dot } = describe(api, db)
  const problem = api === 'unreachable' || db === 'down'
  return (
    <Link
      to="/status"
      aria-label={`System health: ${label}`}
      title={`System health: ${label}`}
      className={cn(
        'flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60',
        problem && 'bg-danger/12 text-danger hover:text-danger',
      )}
    >
      <span className={cn('size-2 rounded-full', dot)} aria-hidden />
      <span className={cn('hidden', problem ? 'sm:inline' : 'lg:inline')}>{label}</span>
    </Link>
  )
}
