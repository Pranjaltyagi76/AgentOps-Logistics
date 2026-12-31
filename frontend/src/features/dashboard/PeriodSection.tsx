import { CalendarSearch, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'

import { ChartCard } from '@/components/charts/ChartCard'
import { Sparkline } from '@/components/charts/Sparkline'
import type { ChartColor } from '@/components/charts/types'
import { DemoBadge, MeterRow } from '@/components/data-display'
import { EmptyState, ErrorState } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { SEVERITY_TONE } from '@/features/runs/severity'
import { formatDate, formatDateTime, humanize } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useFailures, useTrends, type Dashboard, type Period, type Scope, type Trends } from './api'
import { change } from './change'
import { formatKpi } from './format'
import { ChangeNote, KpiTile } from './KpiTile'

const AGENT_COLORS: ChartColor[] = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5']

/** Fewer known points than this say nothing about a trend. */
const MIN_TREND = 4

const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const pct = (value: number) => formatKpi({ unit: 'rate', value })
/** The failures page for the same period and runs. */
function failuresLink(days: number, scope: Scope, filters: Record<string, string>): string {
  const params = new URLSearchParams({ days: String(days), ...filters })
  if (!scope.include_demo) params.set('demo', '0')
  if (scope.include_visitors) params.set('visitors', '1')
  return `/failures?${params}`
}
const runCount = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'run' : 'runs'}`
const agentKey = (a: { agent_name: string; agent_version: number }) => `${a.agent_name} v${a.agent_version}`

type Measures = Trends['current']
const violationRate = (m: Measures) => (m.scored ? m.policy_violations / m.scored : null)

function Figures({ trends }: { trends: Trends }) {
  const { current: now, previous: before, points, days } = trends
  const scope = `${formatDate(trends.start_date)} to ${formatDate(trends.end_date)} (UTC)`
  const since = `vs previous ${days} days`
  const tiles = [
    {
      label: 'Runs', value: now.runs.toLocaleString(), delta: change(now.runs, before.runs, 'count', null),
      detail: `${now.scored.toLocaleString()} scored`, definition: 'Runs created in the period, any status.',
    },
    {
      label: 'Pass rate', value: now.pass_rate, unit: 'rate', delta: change(now.pass_rate, before.pass_rate, 'rate', 'up'), max: 1,
      detail: `${now.passed} of ${now.scored} scored runs`, trend: points.map((p) => p.pass_rate), definition: 'Runs with verdict PASS divided by scored runs. Platform errors are not scored.',
    },
    {
      label: 'Policy violation rate', value: violationRate(now), unit: 'rate', delta: change(violationRate(now), violationRate(before), 'rate', 'down'), max: 1,
      detail: `${now.policy_violations} of ${now.scored} scored runs`, trend: points.map(violationRate), definition: 'Scored runs that failed at least one safety gate (policy_violations) divided by scored runs (scored).',
    },
    {
      label: 'Mean score', value: now.mean_score, unit: 'points', delta: change(now.mean_score, before.mean_score, 'points', 'up'), max: 100,
      detail: 'Out of 100', trend: points.map((p) => p.mean_score), definition: 'Average evaluation score (0 to 100) of scored runs.',
    },
    {
      label: 'Average latency', value: now.mean_latency_ms, unit: 'ms', delta: change(now.mean_latency_ms, before.mean_latency_ms, 'ms', 'down'),
      detail: 'Per completed run', trend: points.map((p) => p.mean_latency_ms), definition: 'Average wall-clock time of completed runs.',
    },
    {
      label: 'Platform errors', value: now.platform_errors.toLocaleString(), delta: change(now.platform_errors, before.platform_errors, 'count', 'down'),
      detail: 'Not counted against agents', definition: 'Runs with verdict ERROR: the platform or the model provider failed, not the agent. Left out of every rate.',
    },
  ]
  return (
    <div className="flex flex-col gap-2">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6" role="group" aria-label="Key figures for the period">
      {tiles.map((t) => {
        const value = typeof t.value === 'string' || t.value === null || t.value === undefined
          ? (t.value ?? null)
          : t.unit === 'points' ? t.value.toLocaleString() : formatKpi({ unit: t.unit as 'rate' | 'ms', value: t.value })
        return (
          <KpiTile
            key={t.label}
            label={t.label}
            value={value}
            scope={scope}
            definition={t.definition}
            sql={trends.queries.period ?? ''}
            trend={t.trend && t.trend.filter((v) => v !== null).length >= MIN_TREND ? <Sparkline values={t.trend} max={t.max} label={`${t.label} over the period`} className="hidden shrink-0 sm:block" /> : null}
            note={
              <span className="flex flex-col text-xs text-muted-foreground">
                <span>{t.detail}</span>
                {before.runs && t.delta ? <ChangeNote change={t.delta} since={since} /> : null}
              </span>
            }
          />
        )
      })}
    </div>
    {before.runs ? null : (
      <p className="text-xs text-muted-foreground">No runs in the {days} days before this period, so there is no change to show.</p>
    )}
    </div>
  )
}

function Charts({ trends, agentOrder, refreshing }: { trends: Trends; agentOrder: string[]; refreshing: boolean }) {
  const { points, bucket } = trends
  const labels = points.map((p) => shortDate.format(new Date(`${p.date}T00:00:00Z`)))
  const per = bucket === 'week' ? 'Per week, starting Monday (UTC)' : 'Per day (UTC)'
  const shared = { labels, labelHeader: bucket === 'week' ? 'Week of' : 'Day', refreshing }

  const scored = trends.agents.filter((a) => a.points.some((p) => p.scored))
  // The colour follows the agent's place among all agents, so changing the period never repaints it.
  const drawn = scored.filter((a) => {
    const place = agentOrder.indexOf(agentKey(a))
    return place >= 0 && place < AGENT_COLORS.length
  })
  const left = scored.length - drawn.length
  const results = [
    { name: 'Pass', color: 'success', key: 'passed' },
    { name: 'Fail', color: 'warning', key: 'failed' },
    { name: 'Failed policy', color: 'danger', key: 'failed_policy' },
    { name: 'Platform error', color: 'muted-foreground', key: 'platform_errors' },
  ] as const
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <ChartCard
        {...shared}
        kind="stacked"
        title="Run results"
        description={per}
        integer
        empty="Finished runs appear here."
        series={results.map((r) => ({ name: r.name, color: r.color, values: points.map((p) => p[r.key]) }))}
      />
      <ChartCard
        {...shared}
        kind="line"
        title="Pass rate by agent version"
        description={left > 0 ? `${per}. ${left} more in the table below.` : per}
        max={1}
        format={pct}
        empty="Scored runs appear here."
        series={drawn.map((a) => ({
          // The run count shows how much a line is worth: one run is always 0% or 100%.
          name: `${agentKey(a)} (${runCount(a.points.reduce((sum, p) => sum + p.scored, 0))})`,
          color: AGENT_COLORS[agentOrder.indexOf(agentKey(a))]!,
          values: a.points.map((p) => p.pass_rate),
        }))}
      />
    </div>
  )
}

function FailureTypes({ days, scope }: { days: number; scope: Scope }) {
  const failures = useFailures({ ...scope, days, limit: 1 })
  const types = failures.data?.by_type ?? []
  const max = Math.max(1, ...types.map((t) => t.items))
  return (
    <Card>
      <CardHeader>
        <CardTitle>Most frequent failure types</CardTitle>
        {failures.data ? (
          <p className="text-muted-foreground">
            {failures.data.totals.items} findings in {failures.data.totals.runs} of {failures.data.totals.scored_runs} scored runs
          </p>
        ) : null}
      </CardHeader>
      <CardContent className={cn('transition-opacity', failures.isPlaceholderData && 'opacity-60')}>
        {failures.isPending ? <Skeleton className="h-56 w-full" /> : failures.isError ? (
          <ErrorState bare error={failures.error} what="failure types" onRetry={() => void failures.refetch()} retrying={failures.isFetching} />
        ) : types.length ? (
          <ul className="flex flex-col gap-3" aria-label="Failure types">
            {types.slice(0, 7).map((t) => (
              <MeterRow
                key={t.key}
                name={<Link to={failuresLink(days, scope, { failure_type: t.key })} className="hover:underline">{humanize(t.key)}</Link>}
                figure={<>{t.items} <span className="text-xs">({t.main_findings} main, {t.runs} {t.runs === 1 ? 'run' : 'runs'})</span></>}
                value={t.items}
                max={max}
                label={`${humanize(t.key)}: ${t.items} findings in ${t.runs} runs`}
              />
            ))}
            {types.length > 7 ? <li className="text-xs text-muted-foreground"><Link to={failuresLink(days, scope, {})} className="hover:underline">See all {types.length} types</Link></li> : null}
          </ul>
        ) : (
          <EmptyState icon={ShieldCheck} title="No failures in this period" className="py-8" />
        )}
      </CardContent>
    </Card>
  )
}

function Attention({ days, scope }: { days: number; scope: Scope }) {
  const failures = useFailures({ ...scope, days, severity: 'critical', main_only: true, limit: 5 })
  const total = failures.data?.totals.items ?? 0
  return (
    <Card>
      <CardHeader>
        <CardTitle>Needs attention</CardTitle>
        <p className="text-muted-foreground">
          {total > 5 ? `Newest 5 of ${total} runs` : 'Runs'} whose main finding is critical
        </p>
      </CardHeader>
      <CardContent className={cn('transition-opacity', failures.isPlaceholderData && 'opacity-60')}>
        {failures.isPending ? <Skeleton className="h-56 w-full" /> : failures.isError ? (
          <ErrorState bare error={failures.error} what="critical failures" onRetry={() => void failures.refetch()} retrying={failures.isFetching} />
        ) : failures.data.items.length ? (
          <ul className="-my-1 flex flex-col divide-y" aria-label="Critical failures">
            {failures.data.items.map((f) => (
              <li key={`${f.run_id}-${f.position}`}>
                <Link to={`/runs/${f.run_id}`} className="group flex flex-col gap-1 rounded-md py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-medium group-hover:underline">{f.summary}</span>
                    <Badge variant={SEVERITY_TONE[f.severity] ?? 'neutral'}>{humanize(f.severity)}</Badge>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span className="font-mono">{f.scenario_key}</span>
                    <span>{f.agent_name} v{f.agent_version}</span>
                    <span>{formatDateTime(f.created_at)}</span>
                    {f.is_demo ? <DemoBadge /> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={ShieldCheck} title="No critical failures in this period" className="py-8" />
        )}
        {total > 5 ? (
          <Button size="sm" variant="ghost" className="mt-2 -ml-2.5" asChild>
            <Link to={failuresLink(days, scope, { severity: 'critical', main: '1' })}>See all {total}</Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  )
}

/** Everything that follows the chosen period. */
export function PeriodSection({ period, scope, summary, onShowYear }: {
  period: Period
  scope: Scope
  summary: Dashboard
  onShowYear: () => void
}) {
  const trends = useTrends(period, scope)
  if (trends.isError) {
    return <ErrorState error={trends.error} what="trends" onRetry={() => void trends.refetch()} retrying={trends.isFetching} />
  }
  if (trends.isPending) {
    return (
      <div role="status" aria-label="Loading trends" className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
        </div>
        <div className="grid gap-4 xl:grid-cols-2"><Skeleton className="h-80 rounded-xl" /><Skeleton className="h-80 rounded-xl" /></div>
      </div>
    )
  }
  if (trends.data.current.runs === 0) {
    return (
      <Card className={cn('py-0', trends.isPlaceholderData && 'opacity-60')}>
        <EmptyState
          icon={CalendarSearch}
          title={`No runs in the last ${trends.data.days} days`}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {period.days < 365 ? <Button size="sm" variant="outline" onClick={onShowYear}>Show the last year</Button> : null}
              <Button size="sm" asChild><Link to="/runs/new">Start a run</Link></Button>
            </div>
          }
        >
          Older results are under All time below.
        </EmptyState>
      </Card>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <div className={cn('transition-opacity', trends.isPlaceholderData && 'opacity-60')}><Figures trends={trends.data} /></div>
      <Charts trends={trends.data} agentOrder={summary.agent_versions.map(agentKey)} refreshing={trends.isPlaceholderData} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Attention days={period.days} scope={scope} />
        <FailureTypes days={period.days} scope={scope} />
      </div>
    </div>
  )
}
