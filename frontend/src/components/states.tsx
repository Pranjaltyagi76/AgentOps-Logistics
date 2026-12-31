import { CircleAlert, RotateCw, SearchX, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { isMissing, loadErrorMessage, toApiError } from '@/lib/api'
import { cn } from '@/lib/utils'

/** Placeholder with the outline of a page: heading, a row of tiles and a content block. */
export function PageSkeleton({ tiles = 0, className }: { tiles?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={cn('flex flex-col gap-6', className)}>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-56 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      {tiles ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: tiles }, (_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
        </div>
      ) : null}
      <Skeleton className="h-72 w-full rounded-xl" />
    </div>
  )
}

function StateBody({ icon: Icon, tone, title, children, action, className, ...rest }: {
  icon: LucideIcon
  tone?: 'danger'
  title: string
  children?: ReactNode
  action?: ReactNode
  className?: string
  role?: string
}) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-6 py-12 text-center', className)} {...rest}>
      <span className={cn('flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground', tone === 'danger' && 'bg-danger/12 text-danger')}>
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="flex max-w-md flex-col gap-1">
        <p className="font-medium">{title}</p>
        {children ? <div className="text-sm text-pretty text-muted-foreground">{children}</div> : null}
      </div>
      {action}
    </div>
  )
}

/** Nothing to show. Say why, and offer the next step when there is one. Sits inside a card or table. */
export function EmptyState({ icon = SearchX, ...props }: {
  icon?: LucideIcon
  title: string
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return <StateBody icon={icon} {...props} />
}

/**
 * A request failed. `what` names the thing in lower case ("run", "agents"). An unknown ID offers
 * the way back instead of a retry, which could not help.
 */
export function ErrorState({ error, what, onRetry, retrying = false, back, bare = false }: {
  error: unknown
  what: string
  onRetry?: () => void
  retrying?: boolean
  back?: ReactNode
  /** Without the card, for use inside one. */
  bare?: boolean
}) {
  const err = toApiError(error)
  const missing = isMissing(err)
  const body = (
    <StateBody
      role="alert"
      icon={missing ? SearchX : CircleAlert}
      tone={missing ? undefined : 'danger'}
      title={missing ? `${what.charAt(0).toUpperCase()}${what.slice(1)} not found` : `Could not load ${what}`}
      action={
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onRetry && !missing ? (
            <Button variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
              <RotateCw className={cn(retrying && 'animate-spin')} aria-hidden /> {retrying ? 'Trying again…' : 'Try again'}
            </Button>
          ) : null}
          {back}
        </div>
      }
    >
      {loadErrorMessage(err, what)}
      {err.requestId ? <p className="mt-1 text-xs">Request ID <code>{err.requestId}</code></p> : null}
    </StateBody>
  )
  return bare ? body : <Card className="py-0">{body}</Card>
}
