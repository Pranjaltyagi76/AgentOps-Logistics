import { ArrowLeft, FileBarChart, GitCompareArrows, Hourglass } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { DemoBadge } from '@/components/data-display'
import { DataTable, type Column } from '@/components/DataTable'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatMs } from '@/features/runs/traceModel'
import { VERDICT_LABELS, type Verdict } from '@/features/runs/types'
import { VerdictBadge } from '@/features/runs/VerdictBadge'
import { VerdictBar } from '@/features/runs/VerdictBar'
import { VERDICT_FILL, VERDICT_ORDER } from '@/features/runs/verdicts'
import { formatDateTime, humanize } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useSuiteRun } from './api'
import { CancelSuiteRun, MetricCards, SuiteProgress, SuiteRunStatusBadge } from './components'
import type { SuiteRunDetail, SuiteRunResult } from './types'

const COLUMNS: Column<SuiteRunResult>[] = [
  {
    id: 'scenario',
    header: 'Scenario',
    className: 'whitespace-normal',
    sort: (x) => x.scenario_key,
    cell: (x) => <Link to={`/runs/${x.run_id}`} className="font-mono text-xs font-medium wrap-anywhere hover:underline">{x.scenario_key} v{x.scenario_version}</Link>,
  },
  { id: 'repeat', header: 'Repeat', align: 'right', sort: (x) => x.repeat_index, cell: (x) => x.repeat_index + 1 },
  { id: 'verdict', header: 'Verdict', sort: (x) => x.verdict, cell: (x) => (x.verdict ? <VerdictBadge verdict={x.verdict} /> : <Badge variant="neutral">{humanize(x.status)}</Badge>) },
  { id: 'score', header: 'Score', align: 'right', sort: (x) => x.score, cell: (x) => x.score ?? '—' },
  {
    id: 'finding', header: 'Main finding', className: 'hidden md:table-cell',
    sort: (x) => x.main_failure, cell: (x) => (x.main_failure ? humanize(x.main_failure) : '—'),
  },
  {
    id: 'latency', header: 'Latency', align: 'right', descFirst: true, className: 'hidden sm:table-cell',
    sort: (x) => x.latency_ms, cell: (x) => (x.latency_ms !== null ? formatMs(x.latency_ms) : '—'),
  },
]

/** The verdict bar with its legend; each legend entry filters the table below. */
function Results({ run }: { run: SuiteRunDetail }) {
  const navigate = useNavigate()
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const counts: Record<string, number> = {}
  for (const x of run.results) if (x.verdict) counts[x.verdict] = (counts[x.verdict] ?? 0) + 1
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Results</h2>
      <VerdictBar counts={counts} total={run.total_runs} className="h-3" />
      <DataTable
        label="suite results"
        searchPlaceholder="Search scenarios"
        query={{ data: run.results.filter((x) => !verdict || x.verdict === verdict), isPending: false, error: null }}
        columns={COLUMNS.filter((c) => c.id !== 'repeat' || run.repeats > 1)}
        rowKey={(x) => x.run_id}
        onRowClick={(x) => void navigate(`/runs/${x.run_id}`)}
        searchText={(x) => `${x.scenario_key} ${x.main_failure ? humanize(x.main_failure) : ''}`}
        toolbar={
          <div role="group" aria-label="Verdict filter" className="flex flex-wrap gap-1">
            <Button variant={verdict === null ? 'secondary' : 'ghost'} aria-pressed={verdict === null} onClick={() => setVerdict(null)}>All {run.results.length}</Button>
            {VERDICT_ORDER.map((v) => (
              <Button key={v} variant={verdict === v ? 'secondary' : 'ghost'} aria-pressed={verdict === v} disabled={!counts[v] && verdict !== v} onClick={() => setVerdict(v)}>
                <span className={cn('size-2.5 rounded-[3px]', VERDICT_FILL[v])} aria-hidden /> {VERDICT_LABELS[v]} {counts[v] ?? 0}
              </Button>
            ))}
          </div>
        }
        empty={verdict ? <EmptyState title="No runs with this verdict" /> : <EmptyState icon={Hourglass} title="No runs yet" />}
      />
    </section>
  )
}

export function SuiteRunPage() {
  const { id = '' } = useParams()
  const run = useSuiteRun(id)

  if (run.isPending) return <PageSkeleton tiles={8} />
  if (run.isError) {
    return <ErrorState error={run.error} what="suite run" onRetry={() => void run.refetch()} retrying={run.isFetching} back={<Button variant="outline" size="sm" asChild><Link to="/evaluations">Back to evaluations</Link></Button>} />
  }
  const r = run.data
  const active = r.status === 'queued' || r.status === 'running'

  return (
    <div className="flex flex-col gap-6">
      <Link to="/evaluations" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Evaluations
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
            {r.agent_name} v{r.agent_version} <span className="text-muted-foreground">on</span>{' '}
            <Link to={`/suites/${r.suite_id}`} className="hover:underline" title="Open this benchmark">{r.suite_name}</Link>
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <SuiteRunStatusBadge status={r.status} />
            {r.provider === 'rule_based' ? <Badge variant="outline">Rule-based baseline</Badge> : null}
            {r.repeats > 1 ? <Badge variant="outline">{r.repeats} repeats</Badge> : null}
            {r.is_demo ? <DemoBadge /> : null}
            <span>{formatDateTime(r.created_at)}</span>
            {r.evaluator_version ? <span className="font-mono text-xs">{r.evaluator_version}</span> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <CancelSuiteRun run={r} />
          {r.status === 'completed' ? (
            <Button variant="outline" size="sm" asChild>
              <Link to={`/compare?candidate=${r.id}`}><GitCompareArrows aria-hidden /> Compare</Link>
            </Button>
          ) : null}
          {r.status === 'completed' ? (
            <Button variant="outline" size="sm" asChild>
              <Link to={`/reports/${r.id}`}><FileBarChart aria-hidden /> Report</Link>
            </Button>
          ) : null}
        </div>
      </header>
      {active || r.status === 'cancelled' ? <SuiteProgress run={r} /> : null}

      {r.metrics ? (
        <MetricCards metrics={r.metrics} />
      ) : (
        <Alert><AlertDescription>{active ? 'Metrics appear once every run in the suite has finished.' : 'This suite run was cancelled, so it has no overall metrics.'}</AlertDescription></Alert>
      )}
      {r.flaky.length ? (
        <Alert><AlertDescription>Flaky (verdict changed across repeats): <span className="font-mono">{r.flaky.join(', ')}</span></AlertDescription></Alert>
      ) : null}

      <Results run={r} />
    </div>
  )
}
