import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { humanize } from '@/lib/format'
import { cn } from '@/lib/utils'

import { formatMetric, METRIC_ROWS } from './format'
import type { PairClass, SuiteMetrics, SuiteRunStatus } from './types'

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

export function MetricCards({ metrics }: { metrics: SuiteMetrics }) {
  const unscored = metrics.runs - metrics.evaluated
  const grid = (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Suite metrics">
      {METRIC_ROWS.map((m) => {
        const value = metrics[m.key] as number | null
        return (
          <Card key={m.key} className="gap-1 py-3">
            <CardContent className="flex flex-col gap-0.5 px-4">
              <span className="text-xs text-muted-foreground">{m.label}</span>
              <span className={cn('text-xl font-semibold tabular-nums', value === null && 'text-base font-normal text-muted-foreground')}>
                {formatMetric(m.kind, value)}
              </span>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
  if (unscored <= 0) return grid
  return (
    <div className="flex flex-col gap-3">
      <Alert>
        <AlertDescription>
          Only {metrics.evaluated} of {metrics.runs} runs {metrics.evaluated === 1 ? 'was' : 'were'} scored. The rates and
          mean score below leave out the other {unscored}.
        </AlertDescription>
      </Alert>
      {grid}
    </div>
  )
}

