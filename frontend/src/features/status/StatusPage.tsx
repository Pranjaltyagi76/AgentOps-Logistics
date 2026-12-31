import { CheckCircle2, CircleAlert, Loader2, RefreshCw, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { API_BASE_URL, toApiError } from '@/lib/api'
import { cn } from '@/lib/utils'

import { checkStates, useHealth, useHealthChecks, useVersion, type CheckState, type HealthCheck } from './api'

const CHECK_EVERY_MS = 15_000

const BADGE: Record<CheckState, ReactNode> = {
  loading: <Badge variant="secondary"><Loader2 className="animate-spin" aria-hidden /> Checking</Badge>,
  ok: <Badge variant="success"><CheckCircle2 aria-hidden /> OK</Badge>,
  down: <Badge variant="danger"><XCircle aria-hidden /> Unavailable</Badge>,
  unreachable: <Badge variant="danger"><CircleAlert aria-hidden /> Unreachable</Badge>,
}

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' })
const duration = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`)
const passed = (c: HealthCheck) => c.api === 'ok' && c.db === 'ok'

function StatusRow({ label, state, hint }: { label: string; state: CheckState; hint: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div>
        <p className="font-medium">{label}</p>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      {BADGE[state]}
    </div>
  )
}

function summary(api: CheckState, db: CheckState): { title: string; text: string; tone: string; icon: ReactNode } {
  if (api === 'loading') {
    return { title: 'Checking', text: 'Asking the API how it is doing.', tone: 'bg-muted text-muted-foreground', icon: <Loader2 className="size-6 animate-spin" aria-hidden /> }
  }
  const down = 'bg-danger/12 text-danger'
  if (api === 'unreachable') {
    return { title: 'The API is not answering', text: 'If it was idle it may be waking up, which takes a minute or two on free hosting. Otherwise check your connection.', tone: down, icon: <CircleAlert className="size-6" aria-hidden /> }
  }
  if (db !== 'ok') {
    return { title: 'The database is down', text: 'The API answers but cannot read or store anything until its database is back.', tone: down, icon: <XCircle className="size-6" aria-hidden /> }
  }
  return { title: 'Everything is working', text: 'The API answers and its database is connected.', tone: 'bg-success/12 text-success', icon: <CheckCircle2 className="size-6" aria-hidden /> }
}

function RecentChecks() {
  const checks = useHealthChecks()
  const slowest = Math.max(1, ...checks.map((c) => c.ms))
  const failed = checks.filter((c) => !passed(c)).length
  const last = checks.at(-1)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Response time</CardTitle>
        <CardDescription>Checks made since you opened this tab. No longer history is stored.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {last ? (
          <>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-2xl font-semibold tracking-tight">{passed(last) ? duration(last.ms) : 'Failed'}</span>
              <span className="text-sm text-muted-foreground">last check, at {timeFormat.format(last.at)}</span>
            </div>
            <ol className="flex h-16 items-end gap-0.5" aria-label="Recent checks">
              {checks.map((c, i) => {
                const text = `${timeFormat.format(c.at)}: ${passed(c) ? duration(c.ms) : 'failed'}`
                return (
                  <li key={i} title={text} className="flex h-full max-w-5 flex-1 items-end">
                    <span className="sr-only">{text}</span>
                    <span
                      aria-hidden
                      className={cn('w-full rounded-t-[4px]', passed(c) ? 'bg-chart-1' : 'bg-danger-solid')}
                      style={{ height: passed(c) ? `${Math.max(6, (c.ms / slowest) * 100)}%` : '100%' }}
                    />
                  </li>
                )
              })}
            </ol>
            <p className="text-xs text-muted-foreground">
              {checks.length} {checks.length === 1 ? 'check' : 'checks'}, {failed ? `${failed} failed (full-height red bars)` : 'none failed'}. Includes the time your connection takes.
            </p>
          </>
        ) : <Skeleton className="h-28 w-full" />}
      </CardContent>
    </Card>
  )
}

export function StatusPage() {
  const health = useHealth(CHECK_EVERY_MS)
  const version = useVersion()
  const { api: apiState, db: dbState } = checkStates(health)
  const now = summary(apiState, dbState)

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">System status</h1>
          <p className="text-sm text-muted-foreground">Whether the app can reach what it depends on. Checked every {CHECK_EVERY_MS / 1000} seconds.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void Promise.all([health.refetch(), version.isError ? version.refetch() : null])} disabled={health.isFetching}>
          <RefreshCw className={health.isFetching ? 'animate-spin' : ''} aria-hidden /> Check now
        </Button>
      </header>

      <Card>
        <CardContent className="flex items-center gap-4" role="status">
          <span className={cn('flex size-12 shrink-0 items-center justify-center rounded-xl', now.tone)}>{now.icon}</span>
          <div>
            <p className="text-lg font-semibold">{now.title}</p>
            <p className="text-sm text-pretty text-muted-foreground">{now.text}</p>
          </div>
        </CardContent>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Services</CardTitle>
            <CardDescription className="wrap-anywhere">API address: {API_BASE_URL}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            <StatusRow label="Backend API" state={apiState} hint={apiState === 'unreachable' ? 'No response.' : 'Runs agents and scores them.'} />
            <StatusRow
              label="Database"
              state={dbState}
              hint={dbState === 'down' ? toApiError(health.error).message : dbState === 'unreachable' ? 'Unknown while the API does not answer.' : 'Stores scenarios, runs and results.'}
            />
          </CardContent>
        </Card>
        <RecentChecks />
        <Card>
          <CardHeader>
            <CardTitle>Build</CardTitle>
            <CardDescription>What the server is running.</CardDescription>
          </CardHeader>
          <CardContent>
            {version.data ? (
              <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Service</dt>
                <dd>{version.data.name}</dd>
                <dt className="text-muted-foreground">Version</dt>
                <dd>{version.data.version}</dd>
                <dt className="text-muted-foreground">Commit</dt>
                <dd className="font-mono wrap-anywhere">{version.data.git_sha}</dd>
                <dt className="text-muted-foreground">Environment</dt>
                <dd>{version.data.environment}</dd>
              </dl>
            ) : version.isPending ? <Skeleton className="h-24 w-full" /> : <p className="text-sm text-muted-foreground">Unknown while the API does not answer.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Not covered here</CardTitle>
            <CardDescription>Language models are not contacted, because each call uses up the free quota.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button size="sm" variant="outline" asChild><Link to="/settings">See model settings</Link></Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
