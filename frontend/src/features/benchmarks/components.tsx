import { Ban } from 'lucide-react'

import { useAuth } from '@/app/auth/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { toApiError } from '@/lib/api'
import { humanize } from '@/lib/format'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'

import { useCancelSuiteRun } from './api'
import { formatMetric, METRIC_ROWS } from './format'
import type { PairClass, SuiteMetrics, SuiteRun, SuiteRunStatus } from './types'

const STATUS_TONE: Record<SuiteRunStatus, BadgeTone> = {
  queued: 'neutral',
  running: 'info',
  completed: 'success',
  cancelled: 'neutral',
}

export function SuiteRunStatusBadge({ status }: { status: SuiteRunStatus }) {
  return <Badge variant={STATUS_TONE[status]}>{humanize(status)}</Badge>
}

/** Changes are coloured, unchanged pairs are quiet. Solid red is kept for safety failures. */
const CLASS_TONE: Record<PairClass, BadgeTone> = {
  fixed: 'success',
  newly_failed: 'danger',
  still_passing: 'neutral',
  still_failing: 'warning',
  not_comparable: 'outline',
}

export function PairClassBadge({ value }: { value: PairClass }) {
  return <Badge variant={CLASS_TONE[value]}>{humanize(value)}</Badge>
}

const isActive = (run: SuiteRun) => run.status === 'queued' || run.status === 'running'

/** Shown only to those who may cancel this suite run, and only while it is active. */
export function CancelSuiteRun({ run }: { run: SuiteRun }) {
  const { isOwner, session } = useAuth()
  const cancel = useCancelSuiteRun(run.id)
  const allowed = isOwner || (session?.role === 'viewer' && run.triggered_by_role === 'viewer')
  if (!isActive(run) || !allowed) return null

  function onCancel() {
    cancel.mutate(undefined, {
      onSuccess: () => toast.info('Cancel requested', { description: 'Runs that already started may still finish.' }),
      onError: (err) => toast.error('Could not cancel the suite run', { description: toApiError(err).message }),
    })
  }
  return (
    <Button variant="outline" size="sm" disabled={cancel.isPending || run.cancel_requested} onClick={onCancel}>
      <Ban aria-hidden /> {run.cancel_requested ? 'Cancelling…' : 'Cancel suite run'}
    </Button>
  )
}

export function SuiteProgress({ run }: { run: SuiteRun }) {
  const percent = run.total_runs ? Math.round((run.progress.done / run.total_runs) * 100) : 0
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between gap-3 text-sm">
        <span>{run.progress.done} of {run.total_runs} runs finished{isActive(run) ? ` · ${run.progress.active} still queued or running` : ''}</span>
        <span className="text-muted-foreground tabular-nums">{percent}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Runs finished" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-chart-1 transition-all" style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}

const HEADLINE: (keyof SuiteMetrics)[] = ['task_success_rate', 'mean_score', 'policy_violation_rate', 'mean_latency_ms']

/** Four headline figures, and the rest as a compact list. */
export function MetricCards({ metrics }: { metrics: SuiteMetrics }) {
  const unscored = metrics.runs - metrics.evaluated
  const headline = HEADLINE.map((key) => METRIC_ROWS.find((m) => m.key === key)!)
  const rest = METRIC_ROWS.filter((m) => !HEADLINE.includes(m.key))
  const figure = (m: (typeof METRIC_ROWS)[number]) => {
    const value = (metrics[m.key] as number | null | undefined) ?? null
    return { text: formatMetric(m.kind, value), unknown: value === null }
  }
  return (
    <div className="flex flex-col gap-3" role="group" aria-label="Suite metrics">
      {unscored > 0 ? (
        <Alert>
          <AlertDescription>
            Only {metrics.evaluated} of {metrics.runs} runs {metrics.evaluated === 1 ? 'was' : 'were'} scored. The rates and
            mean score below leave out the other {unscored}.
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {headline.map((m) => {
          const { text, unknown } = figure(m)
          return (
            <Card key={m.key} className="gap-1 py-4">
              <CardContent className="flex flex-col gap-1 px-4">
                <span className="text-xs text-muted-foreground">{m.label}</span>
                <span className={cn('text-2xl font-semibold tracking-tight', unknown && 'py-1 text-base font-normal text-muted-foreground')}>{text}</span>
              </CardContent>
            </Card>
          )
        })}
      </div>
      <Card className="py-4">
        <CardContent className="px-4">
          <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((m) => {
              const { text, unknown } = figure(m)
              return (
                <div key={m.key} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{m.label}</dt>
                  <dd className={cn('tabular-nums', unknown && 'text-muted-foreground')}>{text}</dd>
                </div>
              )
            })}
          </dl>
        </CardContent>
      </Card>
    </div>
  )
}
