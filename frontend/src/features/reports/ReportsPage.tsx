import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, FileBarChart, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { DemoBadge, MeterRow } from '@/components/data-display'
import { DataTable, type Column } from '@/components/DataTable'
import { Segmented } from '@/components/ScopeControls'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useSuiteRuns } from '@/features/benchmarks/api'
import { MetricCards, SuiteRunStatusBadge } from '@/features/benchmarks/components'
import { pct, scoredNote } from '@/features/benchmarks/format'
import type { SuiteMetrics, SuiteRun } from '@/features/benchmarks/types'
import { checkLabel } from '@/features/regressions/checks'
import { VerdictBadge } from '@/features/runs/VerdictBadge'
import { api } from '@/lib/api'
import { formatDateTime, humanize } from '@/lib/format'

import { ExportButtons } from './ExportButtons'

interface BenchmarkReport {
  report_version: string
  shows_ground_truth_details: boolean
  suite_run: { id: string; suite_name: string; status: string; repeats: number; total_runs: number; is_demo: boolean;
    created_at: string; finished_at: string | null }
  agent: { name: string; version: number; provider: string }
  evaluator_versions: string[]
  metrics: SuiteMetrics | null
  flaky: string[]
  failure_counts: Record<string, number>
  runs: { run_id: string; scenario_key: string; scenario_version: number; repeat_index: number; status: string;
    verdict: string | null; score: number | null; gate_failures: string[]; main_failure: string | null;
    latency_ms: number | null }[]
}

const COLUMNS: Column<SuiteRun>[] = [
  {
    id: 'agent',
    header: 'Report',
    className: 'whitespace-normal',
    sort: (r) => `${r.agent_name} v${r.agent_version} on ${r.suite_name}`,
    cell: (r) => (
      <>
        <Link to={`/reports/${r.id}`} className="font-medium hover:underline">{r.agent_name} v{r.agent_version}</Link>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{r.suite_name}{r.repeats > 1 ? ` · ${r.repeats}×` : ''}</span>
          {r.is_demo ? <DemoBadge /> : null}
          <span className="md:hidden">{formatDateTime(r.created_at)}</span>
        </span>
      </>
    ),
  },
  { id: 'created', header: 'Started', descFirst: true, className: 'hidden md:table-cell', sort: (r) => Date.parse(r.created_at), cell: (r) => formatDateTime(r.created_at) },
  { id: 'runs', header: 'Runs', align: 'right', descFirst: true, className: 'hidden md:table-cell', sort: (r) => r.total_runs, cell: (r) => r.total_runs },
  {
    id: 'success',
    header: 'Task success',
    align: 'right',
    descFirst: true,
    className: 'whitespace-normal',
    sort: (r) => r.metrics?.task_success_rate,
    cell: (r) => (r.metrics ? `${pct(r.metrics.task_success_rate)}${scoredNote(r.metrics)}` : <SuiteRunStatusBadge status={r.status} />),
  },
  {
    id: 'export',
    header: 'Export',
    className: 'hidden lg:table-cell',
    cell: (r) => <ExportButtons compact path={`/reports/suite-runs/${r.id}`} basename={`benchmark-${r.suite_name}-${r.id}`} />,
  },
]

const ALL = 'all'

/** List of suite runs to report on. */
export function ReportsPage() {
  const navigate = useNavigate()
  const runs = useSuiteRuns({ limit: 100 })
  const [suite, setSuite] = useState(ALL)
  const suites = [...new Set((runs.data ?? []).map((r) => r.suite_name))].sort()
  const query = { ...runs, data: suite === ALL ? runs.data : runs.data?.filter((r) => r.suite_name === suite) }
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          One report for every suite run, with the IDs and versions needed to reproduce it. Download it, or open it to print or
          save as PDF. For a single run, export from its own page.
        </p>
      </header>
      <DataTable
        label="reports"
        query={query}
        columns={COLUMNS}
        rowKey={(r) => r.id}
        onRowClick={(r) => void navigate(`/reports/${r.id}`)}
        searchText={(r) => `${r.agent_name} v${r.agent_version} on ${r.suite_name} ${r.status}`}
        searchPlaceholder="Search agents and suites"
        initialSort={{ id: 'created', desc: true }}
        toolbar={suites.length > 1 ? (
          <Segmented label="Suite" value={suite} onChange={setSuite} options={[{ value: ALL, label: 'All suites' }, ...suites.map((s) => ({ value: s, label: s }))]} />
        ) : undefined}
        empty={
          <EmptyState
            icon={FileBarChart}
            title="No reports yet"
            action={<Button size="sm" variant="outline" asChild><Link to="/evaluations">Go to Evaluations</Link></Button>}
          >
            Run a suite and its report appears here.
          </EmptyState>
        }
      />
    </div>
  )
}

type ReportRun = BenchmarkReport['runs'][number]

/** Worst first, the order a reader needs. */
const VERDICT_RANK: Record<string, number> = { FAILED_POLICY: 0, FAIL: 1, ERROR: 2, PASS: 3 }

const runColumns = (repeats: boolean): Column<ReportRun>[] => [
  {
    id: 'scenario',
    header: 'Scenario',
    className: 'whitespace-normal',
    sort: (x) => `${x.scenario_key} ${x.repeat_index}`,
    cell: (x) => (
      <>
        <Link to={`/runs/${x.run_id}`} className="font-mono text-xs font-medium wrap-anywhere hover:underline">{x.scenario_key} v{x.scenario_version}</Link>
        {repeats ? <span className="block text-xs text-muted-foreground">Repeat {x.repeat_index + 1}</span> : null}
        {x.main_failure ? <span className="block text-xs text-muted-foreground md:hidden">{humanize(x.main_failure)}</span> : null}
      </>
    ),
  },
  { id: 'verdict', header: 'Verdict', sort: (x) => (x.verdict ? VERDICT_RANK[x.verdict] : 4), cell: (x) => (x.verdict ? <VerdictBadge verdict={x.verdict} /> : humanize(x.status)) },
  { id: 'score', header: 'Score', align: 'right', className: 'hidden sm:table-cell', sort: (x) => x.score, cell: (x) => x.score ?? 'Not scored' },
  { id: 'gates', header: 'Safety checks failed', className: 'hidden whitespace-normal md:table-cell', sort: (x) => x.gate_failures.length, descFirst: true, cell: (x) => x.gate_failures.map(checkLabel).join(', ') || <span className="text-muted-foreground">None</span> },
  { id: 'finding', header: 'Main finding', className: 'hidden md:table-cell', sort: (x) => x.main_failure, cell: (x) => (x.main_failure ? humanize(x.main_failure) : <span className="text-muted-foreground">None</span>) },
]

/** The result in one or two sentences. */
function conclusion(r: BenchmarkReport): string {
  const passed = r.runs.filter((x) => x.verdict === 'PASS').length
  const unsafe = r.runs.filter((x) => x.gate_failures.length > 0).length
  const unscored = r.runs.filter((x) => x.score === null).length
  const parts = [`${passed} of ${r.runs.length} ${r.runs.length === 1 ? 'run' : 'runs'} passed.`]
  if (unsafe) parts.push(`${unsafe} broke a safety rule.`)
  if (unscored) parts.push(`${unscored} could not be scored.`)
  return parts.join(' ')
}

/** One report: conclusion, figures, causes, every run, and what is needed to reproduce it. */
export function BenchmarkReportPage() {
  const { id = '' } = useParams()
  const report = useQuery({
    queryKey: ['reports', 'suite-run', id],
    queryFn: async () => (await api.get<BenchmarkReport>(`/reports/suite-runs/${id}`, { params: { format: 'json' } })).data,
  })
  if (report.isPending) return <PageSkeleton tiles={4} />
  if (report.isError) {
    return <ErrorState error={report.error} what="report" onRetry={() => void report.refetch()} retrying={report.isFetching} back={<Button variant="outline" size="sm" asChild><Link to="/reports">Back to reports</Link></Button>} />
  }
  const r = report.data
  const failures = Object.entries(r.failure_counts).sort(([, a], [, b]) => b - a)
  const failureMax = Math.max(1, ...failures.map(([, n]) => n))
  const facts: [string, string][] = [
    ['Suite run ID', r.suite_run.id],
    ['Started', formatDateTime(r.suite_run.created_at)],
    ['Finished', r.suite_run.finished_at ? formatDateTime(r.suite_run.finished_at) : 'Not finished'],
    ['Repeats per scenario', String(r.suite_run.repeats)],
    ['Evaluator', r.evaluator_versions.join(', ') || 'Not scored'],
    ['Report format', r.report_version],
  ]

  return (
    <div className="flex flex-col gap-6">
      <Link to="/reports" className="flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="size-4" aria-hidden /> Reports
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-3xl flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
            {r.agent.name} v{r.agent.version} <span className="text-muted-foreground">on</span> {r.suite_run.suite_name}
          </h1>
          {r.metrics ? <p className="text-pretty">{conclusion(r)}</p> : null}
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {r.suite_run.is_demo ? <DemoBadge /> : null} {formatDateTime(r.suite_run.created_at)}
            <Link to={`/suite-runs/${r.suite_run.id}`} className="text-info hover:underline print:hidden">Open the suite run</Link>
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2 print:hidden">
          <Button size="sm" variant="outline" onClick={() => window.print()}><Printer aria-hidden /> Print or save as PDF</Button>
          <ExportButtons path={`/reports/suite-runs/${r.suite_run.id}`} basename={`benchmark-${r.suite_run.suite_name}-${r.suite_run.id}`} />
        </div>
      </header>

      {r.metrics ? <MetricCards metrics={r.metrics} /> : <Alert><AlertDescription>Figures appear once every run has finished.</AlertDescription></Alert>}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>What went wrong</CardTitle>
            <CardDescription>All findings of these runs, by type.</CardDescription>
          </CardHeader>
          <CardContent>
            {failures.length ? (
              <ul className="flex flex-col gap-3" aria-label="Failure counts">
                {failures.map(([type, n]) => (
                  <MeterRow key={type} name={humanize(type)} figure={n} value={n} max={failureMax} label={`${humanize(type)}: ${n}`} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{r.metrics ? 'No failures found.' : 'Nothing found so far.'}</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>To reproduce it</CardTitle>
            <CardDescription>The same agent version, scenarios and evaluator give a comparable result.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="flex flex-col text-sm">
              {facts.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 border-b py-2 first:pt-0 last:border-0 last:pb-0">
                  <dt className="shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="text-right wrap-anywhere tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            {r.flaky.length ? <p className="mt-4 text-sm">Results differed between repeats for: <span className="font-mono text-xs">{r.flaky.join(', ')}</span></p> : null}
          </CardContent>
        </Card>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="results">
        <h2 id="results" className="text-lg font-semibold">Every run</h2>
        <DataTable
          label="scenario results"
          query={{ data: r.runs, isPending: false, error: null }}
          columns={runColumns(r.suite_run.repeats > 1)}
          rowKey={(x) => x.run_id}
          searchText={(x) => `${x.scenario_key} ${x.verdict ?? x.status} ${x.main_failure ?? ''} ${x.gate_failures.join(' ')}`}
          searchPlaceholder="Search scenarios and findings"
          initialSort={{ id: 'verdict', desc: false }}
          pageSize={1000 /* one page, so that printing includes every run */}
          empty={<EmptyState title="No runs" />}
        />
      </section>
      <p className="text-xs text-muted-foreground">
        {r.shows_ground_truth_details
          ? 'Exports include expected values and the detailed diagnosis (owner view).'
          : 'Exports leave out expected values and the detailed diagnosis, as on screen.'}
      </p>
    </div>
  )
}
