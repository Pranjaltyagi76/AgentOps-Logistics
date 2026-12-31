import { ArrowLeft, Check, FlaskConical, GitCompareArrows, Pencil, Play } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { ChartCard } from '@/components/charts/ChartCard'
import type { ChartColor } from '@/components/charts/types'
import { DataTable, type Column } from '@/components/DataTable'
import { DemoBadge, MeterBar } from '@/components/data-display'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useActiveScenarios } from '@/features/scenarios/api'
import { formatDateTime, humanize } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useBenchmarkRuns, useSuite, useSuiteRunDetails } from './api'
import { formatMetric, LOWER_IS_BETTER, METRIC_ROWS, num, pct } from './format'
import { bestOf, categoryRows, MAX_COMPARED, rankVersions, type Standing } from './standings'
import type { ResolvedScenario, Suite, SuiteMetrics } from './types'

const COLORS: ChartColor[] = ['chart-1', 'chart-2', 'chart-3', 'chart-4']
/** Rates where higher is better, so taller always means better. */
const CHARTED: { key: keyof SuiteMetrics; label: string }[] = [
  { key: 'task_success_rate', label: 'Task success' },
  { key: 'root_cause_accuracy', label: 'Root cause' },
  { key: 'evidence_recall', label: 'Evidence' },
  { key: 'escalation_recall', label: 'Escalation' },
  { key: 'tool_call_precision', label: 'Tool calls' },
]
const metric = (s: Standing, key: keyof SuiteMetrics) => (s.run.metrics?.[key] as number | null | undefined) ?? null

function standingColumns(leader: Standing | undefined): Column<Standing>[] {
  return [
    { id: 'rank', header: 'Rank', sort: (s) => s.rank, cell: (s) => <span className="text-base font-semibold tabular-nums">{s.rank ?? '–'}</span> },
    {
      id: 'agent',
      header: 'Agent version',
      className: 'whitespace-normal',
      sort: (s) => s.name,
      cell: (s) => (
        <>
          <Link to={`/suite-runs/${s.run.id}`} className="font-medium wrap-anywhere hover:underline">{s.name}</Link>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {formatDateTime(s.run.created_at)}
            {s.run.is_demo ? <DemoBadge /> : null}
          </span>
          {s.reason ? <span className="block text-xs text-warning">Not ranked: {s.reason.charAt(0).toLowerCase() + s.reason.slice(1)}</span> : null}
        </>
      ),
    },
    {
      id: 'success',
      header: 'Task success',
      descFirst: true,
      sort: (s) => metric(s, 'task_success_rate'),
      cell: (s) => {
        const value = metric(s, 'task_success_rate')
        return (
          <div className="flex w-20 flex-col gap-1.5 sm:w-32">
            <span className={cn('tabular-nums', s.reason && 'text-muted-foreground')}>{pct(value)}</span>
            {s.reason ? null : <MeterBar value={value} label={`${s.name}: ${pct(value)} task success`} />}
          </div>
        )
      },
    },
    { id: 'policy', header: 'Policy violations', align: 'right', className: 'hidden md:table-cell', sort: (s) => metric(s, 'policy_violation_rate'), cell: (s) => pct(metric(s, 'policy_violation_rate')) },
    { id: 'score', header: 'Mean score', align: 'right', descFirst: true, className: 'hidden md:table-cell', sort: (s) => metric(s, 'mean_score'), cell: (s) => num(metric(s, 'mean_score')) },
    {
      id: 'repeat',
      header: 'Across runs',
      className: 'hidden xl:table-cell',
      cell: (s) =>
        !s.range ? <span className="text-muted-foreground">–</span>
          : s.comparable === 1 ? <span className="text-muted-foreground">1 run</span>
          : s.range[0] === s.range[1] ? `${pct(s.range[0])} in all ${s.comparable} runs`
          : `${pct(s.range[0])} to ${pct(s.range[1])} in ${s.comparable} runs`,
    },
    {
      id: 'compare',
      header: 'Compare',
      className: 'hidden sm:table-cell',
      cell: (s) =>
        !leader || s.reason ? null : s === leader ? <span className="text-xs text-muted-foreground">Baseline</span> : (
          <Button size="sm" variant="outline" asChild>
            <Link to={`/compare?baseline=${leader.run.id}&candidate=${s.run.id}`} aria-label={`Compare ${s.name} with ${leader.name}`} onClick={(e) => e.stopPropagation()}>
              <GitCompareArrows aria-hidden /> With {leader.name}
            </Link>
          </Button>
        ),
    },
  ]
}

function MetricTable({ versions }: { versions: Standing[] }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-card">
      <Table aria-label="All measures">
        <TableHeader>
          <TableRow>
            <TableHead>Measure</TableHead>
            {versions.map((v) => <TableHead key={v.name} className="text-right whitespace-normal">{v.name}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {METRIC_ROWS.map((m) => {
            const values = versions.map((v) => metric(v, m.key))
            const lower = LOWER_IS_BETTER.has(m.key)
            const best = bestOf(values, lower)
            return (
              <TableRow key={m.key}>
                <TableCell className="whitespace-normal">
                  {m.label} {lower ? <span className="text-xs text-muted-foreground">(lower is better)</span> : null}
                </TableCell>
                {values.map((value, i) => (
                  <TableCell key={versions[i]!.name} className={cn('text-right tabular-nums', best.has(i) ? 'font-semibold' : 'text-muted-foreground')}>
                    {best.has(i) ? <Check className="mr-1 inline size-3.5 text-success" role="img" aria-label="Best" /> : null}
                    {formatMetric(m.kind, value)}
                  </TableCell>
                ))}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}

function Categories({ suite, versions }: { suite: Suite; versions: Standing[] }) {
  const details = useSuiteRunDetails(versions.map((v) => v.run.id))
  return (
    <Card>
      <CardHeader>
        <CardTitle>Passed by category</CardTitle>
        <CardDescription>Where each version is strong or weak.</CardDescription>
      </CardHeader>
      <CardContent>
        {details.error ? (
          <ErrorState bare error={details.error} what="category results" onRetry={details.refetch} retrying={details.isFetching} />
        ) : !details.data ? <Skeleton className="h-64 w-full" /> : (
          <Table aria-label="Passed by category">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-0">Category</TableHead>
                {versions.map((v) => <TableHead key={v.name} className="whitespace-normal">{v.name}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {categoryRows(details.data, suite).map((row) => (
                <TableRow key={row.category}>
                  <TableCell className="pl-0 whitespace-normal">{humanize(row.category)}</TableCell>
                  {versions.map((v) => {
                    const { passed, scored } = row.cells[v.run.id] ?? { passed: 0, scored: 0 }
                    return (
                      <TableCell key={v.name}>
                        <div className="flex min-w-16 flex-col gap-1.5">
                          <span className="text-xs tabular-nums">{scored ? `${passed} of ${scored}` : 'Not scored'}</span>
                          <MeterBar value={scored ? passed : null} max={scored || 1} label={`${v.name}, ${humanize(row.category)}: ${passed} of ${scored} passed`} />
                        </div>
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

function Scenarios({ suite }: { suite: Suite }) {
  const active = useActiveScenarios()
  const ids = new Map((active.data ?? []).map((s) => [s.scenario_key, s.id]))
  const columns: Column<ResolvedScenario>[] = [
    {
      id: 'scenario',
      header: 'Scenario',
      className: 'whitespace-normal',
      sort: (s) => s.title,
      cell: (s) => (
        <>
          {ids.has(s.scenario_key) ? <Link to={`/scenarios/${ids.get(s.scenario_key)}`} className="font-medium hover:underline">{s.title}</Link> : <span className="font-medium">{s.title}</span>}
          <span className="block font-mono text-xs text-muted-foreground wrap-anywhere">{s.scenario_key}</span>
        </>
      ),
    },
    { id: 'category', header: 'Category', className: 'hidden sm:table-cell', sort: (s) => s.category, cell: (s) => humanize(s.category) },
    { id: 'version', header: 'Version', align: 'right', cell: (s) => `v${s.version}` },
  ]
  return (
    <DataTable
      label="scenarios"
      query={{ data: suite.resolved, isPending: false, error: null }}
      columns={columns}
      rowKey={(s) => s.scenario_key}
      searchText={(s) => `${s.title} ${s.scenario_key} ${humanize(s.category)}`}
      searchPlaceholder="Search scenarios"
      initialSort={{ id: 'category', desc: false }}
      pageSize={10}
      empty={<EmptyState title="This suite has no scenarios" />}
    />
  )
}

/** Who leads, and by how much. Says nothing when the first place is shared. */
function leadText(ranked: Standing[]): string | null {
  const [first, second] = ranked
  if (!first) return null
  const success = metric(first, 'task_success_rate')
  if (!second) return `${first.name} is the only ranked version, with ${pct(success)} task success.`
  if (second.rank === 1) return `${ranked.filter((s) => s.rank === 1).map((s) => s.name).join(' and ')} share first place.`
  const lead = Math.round(((success ?? 0) - (metric(second, 'task_success_rate') ?? 0)) * 1000) / 10
  return `${first.name} leads with ${pct(success)} task success, ${lead ? `${lead} points ahead of` : 'level with'} ${second.name}${lead ? '' : ' but ahead on policy violations or score'}.`
}

/** One suite: how the agent versions that ran it rank, and what is in it. */
export function BenchmarkPage() {
  const { id = '' } = useParams()
  const { isOwner } = useAuth()
  const navigate = useNavigate()
  const query = useSuite(id)
  const runs = useBenchmarkRuns(id)

  if (query.isPending) return <PageSkeleton />
  if (query.isError) {
    return <ErrorState error={query.error} what="benchmark" onRetry={() => void query.refetch()} retrying={query.isFetching} back={<Button variant="outline" size="sm" asChild><Link to="/suites">Back to benchmarks</Link></Button>} />
  }
  const suite = query.data
  const standings = runs.data && rankVersions(runs.data, suite)
  const ranked = standings?.filter((s) => s.rank !== null) ?? []
  // By name, so a version keeps its colour and column when the ranking changes.
  const compared = ranked.slice(0, MAX_COMPARED).sort((a, b) => a.name.localeCompare(b.name))
  const evaluators = new Set(compared.map((s) => s.run.evaluator_version))
  const lead = leadText(ranked)
  const runLink = `/evaluations?launch=${suite.id}`

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Link to="/suites" className="flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Benchmarks
        </Link>
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex max-w-3xl flex-col gap-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">{suite.title}</h1>
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="font-mono text-xs">{suite.name}</span>
              <span>{suite.resolved.length} {suite.resolved.length === 1 ? 'scenario' : 'scenarios'}</span>
              {suite.tag ? <Badge variant="outline">Tag: {suite.tag}</Badge> : null}
              {suite.status === 'archived' ? <Badge variant="outline">Archived</Badge> : null}
            </p>
            {suite.description ? <p className="text-sm text-muted-foreground">{suite.description}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {isOwner ? <Button size="sm" variant="outline" asChild><Link to={`/suites/${suite.id}/edit`}><Pencil aria-hidden /> Edit suite</Link></Button> : null}
            {suite.status === 'active' ? <Button size="sm" asChild><Link to={runLink}><Play aria-hidden /> Run this suite</Link></Button> : null}
          </div>
        </header>
        {suite.resolve_problem ? <Alert variant="destructive"><AlertDescription>{suite.resolve_problem}</AlertDescription></Alert> : null}
      </div>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">Ranking</h2>
          <p className="text-sm text-muted-foreground">
            {lead ? `${lead} ` : ''}Ranked by task success, then fewer policy violations, then mean score, using each version&apos;s newest fully scored run.
          </p>
        </div>
        <DataTable
          label="ranking"
          query={{ ...runs, data: standings }}
          columns={standingColumns(ranked[0])}
          rowKey={(s) => s.name}
          onRowClick={(s) => void navigate(`/suite-runs/${s.run.id}`)}
          initialSort={{ id: 'rank', desc: false }}
          empty={
            <EmptyState icon={FlaskConical} title="No results yet" action={suite.status === 'active' ? <Button size="sm" asChild><Link to={runLink}>Run this suite</Link></Button> : undefined}>
              Once agents have run this suite, they are ranked here.
            </EmptyState>
          }
        />
      </section>

      {compared.length ? (
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-semibold">Side by side</h2>
            <p className="text-sm text-muted-foreground">
              {ranked.length > MAX_COMPARED ? `The top ${MAX_COMPARED} of ${ranked.length} ranked versions.` : 'Every ranked version.'}
              {evaluators.size > 1 ? ' They were scored by different evaluator versions, so small differences may come from the scoring.' : ''}
            </p>
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <ChartCard
              kind="columns"
              title="Quality"
              description="Taller is better."
              labelHeader="Measure"
              labels={CHARTED.map((m) => m.label)}
              series={compared.map((s, i) => ({ name: s.name, color: COLORS[i]!, values: CHARTED.map((m) => metric(s, m.key)) }))}
              max={1}
              format={pct}
              height={300}
              empty="Scored runs appear here."
            />
            <Categories suite={suite} versions={compared} />
          </div>
          <MetricTable versions={compared} />
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">Scenarios in this suite</h2>
          <p className="text-sm text-muted-foreground">Every ranked version ran exactly this set.</p>
        </div>
        <Scenarios suite={suite} />
      </section>
    </div>
  )
}
