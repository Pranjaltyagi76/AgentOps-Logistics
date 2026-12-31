import { ArrowRight, FlaskConical, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { DataTable, type Column } from '@/components/DataTable'
import { DemoBadge, MeterBar } from '@/components/data-display'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { VerdictBadge } from '@/features/runs/VerdictBadge'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

import { PERIODS, useDashboard, type Dashboard } from './api'
import { formatKpi } from './format'
import { KpiTile } from './KpiTile'
import { PeriodSection } from './PeriodSection'

const DEFAULT_DAYS = 90
/** Shown for the chosen period, so not repeated under All time. */
const PERIOD_KPIS = new Set(['total_runs', 'scored_runs', 'platform_errors', 'pass_rate', 'policy_violations', 'mean_latency_ms'])

const pct = (value: number | null | undefined) => formatKpi({ unit: 'rate', value: value ?? null })

function Meter({ value, label }: { value: number | null | undefined; label: string }) {
  return (
    <div className="flex min-w-32 items-center gap-2">
      <MeterBar value={value ?? null} label={`${label} ${pct(value)}`} />
      <span className="w-14 text-right text-xs tabular-nums">{pct(value)}</span>
    </div>
  )
}

type AgentVersion = Dashboard['agent_versions'][number]
const AGENT_COLUMNS: Column<AgentVersion>[] = [
  {
    id: 'agent',
    header: 'Agent',
    sort: (a) => `${a.agent_name} v${a.agent_version}`,
    cell: (a) => (
      <Link to={`/runs?agent_name=${encodeURIComponent(a.agent_name)}`} className="font-mono text-xs font-medium hover:underline">
        {a.agent_name} v{a.agent_version}
      </Link>
    ),
  },
  { id: 'runs', header: 'Scored runs', align: 'right', descFirst: true, sort: (a) => a.runs, cell: (a) => a.runs },
  { id: 'pass', header: 'Pass rate', descFirst: true, sort: (a) => a.pass_rate, cell: (a) => <Meter value={a.pass_rate} label="Pass rate" /> },
  { id: 'policy', header: 'Policy violations', descFirst: true, sort: (a) => a.policy_violation_rate, cell: (a) => <Meter value={a.policy_violation_rate} label="Policy violations" /> },
  { id: 'score', header: 'Mean score', align: 'right', descFirst: true, sort: (a) => a.mean_score, cell: (a) => a.mean_score ?? 'unknown' },
  { id: 'latency', header: 'Latency', align: 'right', sort: (a) => a.mean_latency_ms, cell: (a) => formatKpi({ unit: 'ms', value: a.mean_latency_ms }) },
]

function RecentCard({ title, note, to, link, children }: { title: string; note?: string; to: string; link: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex items-center justify-between gap-3">
        <div>
          <CardTitle>{title}</CardTitle>
          {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
        </div>
        <Button size="sm" variant="ghost" asChild><Link to={to}>{link} <ArrowRight aria-hidden /></Link></Button>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export function DashboardPage() {
  const { isOwner } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const period = PERIODS.find((p) => String(p.days) === params.get('days')) ?? PERIODS.find((p) => p.days === DEFAULT_DAYS)!
  const scope = { include_demo: params.get('demo') !== '0', include_visitors: params.get('visitors') === '1' }
  const query = useDashboard(scope)

  /** Kept in the address, so a view can be shared and survives going back. null = the default. */
  function set(name: string, value: string | null) {
    const next = new URLSearchParams(params)
    if (value === null) next.delete(name)
    else next.set(name, value)
    setParams(next, { replace: true })
  }

  if (query.isPending) return <PageSkeleton tiles={8} />
  if (query.isError) {
    return <ErrorState error={query.error} what="overview" onRetry={() => void query.refetch()} retrying={query.isFetching} />
  }
  const d = query.data
  const noRuns = d.kpis.find((k) => k.key === 'total_runs')?.value === 0
  const dim = cn('transition-opacity', query.isPlaceholderData && 'opacity-60')

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
            <p className="text-sm text-muted-foreground">
              How reliably your agents handle logistics cases. Select a figure to see how it is computed.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isOwner ? (
              <Button size="sm" variant="outline" asChild>
                <Link to="/scenarios/new"><Plus aria-hidden /> New scenario</Link>
              </Button>
            ) : null}
            <Button size="sm" asChild>
              <Link to="/suites"><FlaskConical aria-hidden /> Run a benchmark</Link>
            </Button>
          </div>
        </header>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
          <div role="group" aria-label="Period" className="inline-flex rounded-lg bg-muted p-[3px]">
            {PERIODS.map((p) => (
              <button
                key={p.days}
                type="button"
                aria-pressed={p === period}
                onClick={() => set('days', p.days === DEFAULT_DAYS ? null : String(p.days))}
                className={cn(
                  'rounded-md px-2.5 py-1 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60',
                  p === period && 'bg-card text-foreground shadow-card',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <Checkbox checked={scope.include_demo} onCheckedChange={(v) => set('demo', v === true ? null : '0')} aria-label="Include demo data" />
            Demo data{d.demo_runs ? ` (${d.demo_runs} runs)` : ''}
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={scope.include_visitors} onCheckedChange={(v) => set('visitors', v === true ? '1' : null)} aria-label="Include visitor runs" />
            Visitor runs{d.visitor_runs ? ` (${d.visitor_runs})` : ''}
          </label>
        </div>
        {scope.include_demo && d.demo_runs > 0 ? (
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <DemoBadge /> These figures include seeded demo runs (rule-based baselines), labelled wherever they appear.
          </p>
        ) : null}
      </div>

      {noRuns ? (
        <Card className="py-0">
          <EmptyState icon={FlaskConical} title="No runs yet" action={<Button size="sm" asChild><Link to="/runs/new">Start a run</Link></Button>}>
            Launch a run or a benchmark suite and the figures fill in here.
          </EmptyState>
        </Card>
      ) : (
        <PeriodSection period={period} scope={scope} summary={d} onShowYear={() => set('days', '365')} />
      )}

      <section aria-labelledby="all-time" className={cn('flex flex-col gap-4', dim)}>
        <div>
          <h2 id="all-time" className="text-lg font-semibold tracking-tight">All time</h2>
          <p className="text-sm text-muted-foreground">Older runs included. Only the period above does not apply here.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6" role="group" aria-label="Key figures">
          {d.kpis.filter((k) => !PERIOD_KPIS.has(k.key)).map((k) => (
            <KpiTile
              key={k.key}
              label={k.label}
              value={k.value === null || k.value === undefined ? null : formatKpi(k)}
              scope="All time"
              definition={k.definition}
              sql={k.sql}
            />
          ))}
        </div>
        <h3 className="mt-2 font-semibold">Agent versions</h3>
        <DataTable
          label="agent versions"
          query={{ data: d.agent_versions, isPending: false, error: null }}
          columns={AGENT_COLUMNS}
          rowKey={(a) => `${a.agent_name}-${a.agent_version}-${a.provider}`}
          onRowClick={(a) => void navigate(`/runs?agent_name=${encodeURIComponent(a.agent_name)}`)}
          initialSort={{ id: 'pass', desc: true }}
          empty={<EmptyState title="No scored runs yet" />}
        />
      </section>

      <div className={cn('grid gap-4 xl:grid-cols-2', dim)}>
        <RecentCard title="Recent runs" note={!scope.include_visitors && d.visitor_runs ? 'Visitor runs are always listed here' : undefined} to="/runs" link="All runs">
          <ul className="flex flex-col divide-y" aria-label="Recent runs">
            {d.recent_runs.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <Link to={`/runs/${r.id}`} className="block truncate font-mono text-xs font-medium hover:underline">{r.scenario_key}</Link>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    {r.agent_name} v{r.agent_version} <span>{formatDateTime(r.created_at)}</span>
                    {r.is_demo ? <DemoBadge /> : null}
                  </span>
                </div>
                <VerdictBadge verdict={r.verdict ?? null} />
              </li>
            ))}
            {d.recent_runs.length === 0 ? <li className="py-2 text-muted-foreground">No runs yet.</li> : null}
          </ul>
        </RecentCard>
        <RecentCard title="Recent benchmark runs" to="/suites" link="All benchmarks">
          <ul className="flex flex-col divide-y" aria-label="Recent benchmark runs">
            {d.recent_suite_runs.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <Link to={`/suite-runs/${s.id}`} className="font-medium hover:underline">{s.agent_name} v{s.agent_version} on {s.suite_name}</Link>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    {formatDateTime(s.created_at)} {s.is_demo ? <DemoBadge /> : null}
                  </span>
                </div>
                <span className="text-right text-xs tabular-nums">task success {pct(s.task_success_rate)}
                  {s.scored_runs !== null && s.scored_runs < s.total_runs ? ` (${s.scored_runs} of ${s.total_runs} scored)` : ''}
                </span>
              </li>
            ))}
            {d.recent_suite_runs.length === 0 ? <li className="py-2 text-muted-foreground">No benchmark runs yet.</li> : null}
          </ul>
        </RecentCard>
      </div>
    </div>
  )
}
