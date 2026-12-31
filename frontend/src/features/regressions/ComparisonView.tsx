import { ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { ChartCard } from '@/components/charts/ChartCard'
import { DataTable, type Column } from '@/components/DataTable'
import { DemoBadge, MeterRow } from '@/components/data-display'
import { EmptyState } from '@/components/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { PairClassBadge } from '@/features/benchmarks/components'
import { formatMetric, LOWER_IS_BETTER, METRIC_ROWS, pct, scoredNote } from '@/features/benchmarks/format'
import type { Comparison, ComparisonPair, PairClass, ScenarioSide, SuiteRun } from '@/features/benchmarks/types'
import { VerdictBadge } from '@/features/runs/VerdictBadge'
import { formatDateTime, humanize } from '@/lib/format'
import { cn } from '@/lib/utils'

import { checkLabel, comparableCount, describe, newFailureCauses, OUTCOME, outcomeOf, scoreParts, versionOf } from './checks'
import { Delta } from './Delta'
import { PairDrawer } from './PairDrawer'

const CLASS_ORDER: PairClass[] = ['newly_failed', 'fixed', 'still_failing', 'still_passing', 'not_comparable']
type Show = 'all' | 'safety' | PairClass

function Verdict({ side }: { side: ScenarioSide | null }) {
  if (!side) return <span className="text-muted-foreground">Not run</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <VerdictBadge verdict={side.verdict} />
      {side.flaky ? <span className="text-xs text-warning">flaky</span> : null}
    </span>
  )
}

function pairColumns(onOpen: (pair: ComparisonPair) => void): Column<ComparisonPair>[] {
  return [
    {
      id: 'scenario',
      header: 'Scenario',
      className: 'whitespace-normal',
      sort: (p) => p.scenario_key,
      cell: (p) => (
        <>
          <button
            type="button"
            className="rounded-sm text-left font-mono text-xs font-medium outline-none wrap-anywhere hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
            onClick={(e) => { e.stopPropagation(); onOpen(p) }}
          >
            {p.scenario_key}
          </button>
          {p.safety_regression ? (
            <span className="flex items-start gap-1 text-xs text-danger">
              <ShieldAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
              <span>Safety: {p.new_gate_failures.map(checkLabel).join(', ')}</span>
            </span>
          ) : null}
          {p.reason ? <span className="block text-xs text-muted-foreground">{p.reason}</span> : null}
        </>
      ),
    },
    { id: 'change', header: 'Change', sort: (p) => CLASS_ORDER.indexOf(p.pair_class), cell: (p) => <PairClassBadge value={p.pair_class} /> },
    { id: 'baseline', header: 'Baseline', className: 'hidden md:table-cell', cell: (p) => <Verdict side={p.baseline} /> },
    { id: 'candidate', header: 'Candidate', className: 'hidden md:table-cell', cell: (p) => <Verdict side={p.candidate} /> },
    { id: 'score', header: 'Score change', align: 'right', className: 'hidden sm:table-cell', sort: (p) => p.score_delta, cell: (p) => <Delta value={p.score_delta} /> },
    {
      id: 'cause',
      header: "Candidate's main finding",
      className: 'hidden lg:table-cell',
      sort: (p) => p.candidate?.main_failure,
      cell: (p) => (p.candidate?.main_failure ? humanize(p.candidate.main_failure) : <span className="text-muted-foreground">None</span>),
    },
  ]
}

function RunLabel({ name, run }: { name: string; run: SuiteRun }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{name}</span>
      <Link to={`/suite-runs/${run.id}`} className="font-medium wrap-anywhere hover:underline">{versionOf(run)}</Link>
      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {run.suite_name}, {formatDateTime(run.created_at)} {run.is_demo ? <DemoBadge /> : null}
      </span>
    </div>
  )
}

function Causes({ c }: { c: Comparison }) {
  const causes = newFailureCauses(c)
  const max = Math.max(1, ...causes.map((x) => x.count))
  const link = (type: string) => {
    const params = new URLSearchParams({ days: 'all', failure_type: type, agent: versionOf(c.candidate) })
    // The Failures page leaves these out unless asked.
    if (c.candidate.triggered_by_role === 'viewer') params.set('visitors', '1')
    return `/failures?${params}`
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Why scenarios newly fail</CardTitle>
        <CardDescription>The candidate&apos;s main finding in each newly failed scenario.</CardDescription>
      </CardHeader>
      <CardContent>
        {causes.length ? (
          <ul className="flex flex-col gap-3" aria-label="Causes of new failures">
            {causes.map((x) => (
              <MeterRow
                key={x.type}
                name={<Link to={link(x.type)} className="hover:underline">{humanize(x.type)}</Link>}
                figure={x.count}
                value={x.count}
                max={max}
                label={`${humanize(x.type)}: ${x.count} newly failed`}
              />
            ))}
          </ul>
        ) : <p className="py-6 text-center text-sm text-muted-foreground">Nothing newly fails.</p>}
      </CardContent>
    </Card>
  )
}

function MetricChanges({ c }: { c: Comparison }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-card">
      <Table aria-label="Metric changes">
        <TableHeader>
          <TableRow>
            <TableHead>Measure</TableHead>
            <TableHead className="hidden text-right sm:table-cell">Baseline</TableHead>
            <TableHead className="text-right">Candidate</TableHead>
            <TableHead className="text-right">Change</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {METRIC_ROWS.map((m) => {
            const b = c.baseline.metrics?.[m.key] as number | null | undefined
            const k = c.candidate.metrics?.[m.key] as number | null | undefined
            const delta = c.metric_deltas[m.key] ?? null
            const scale = m.kind === 'pct' ? 100 : m.kind === 'ms' ? 0.001 : 1
            const success = m.key === 'task_success_rate'
            return (
              <TableRow key={m.key}>
                <TableCell className="whitespace-normal">{m.label}</TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatMetric(m.kind, b)}{success ? scoredNote(c.baseline.metrics) : ''}</TableCell>
                <TableCell className="text-right whitespace-normal tabular-nums">{formatMetric(m.kind, k)}{success ? scoredNote(c.candidate.metrics) : ''}</TableCell>
                <TableCell className="text-right">
                  <Delta value={delta === null ? null : delta * scale} better={LOWER_IS_BETTER.has(m.key) ? 'down' : 'up'} unit={m.kind === 'pct' ? ' pts' : m.kind === 'ms' ? ' s' : ''} />
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}

/** Two suite runs, scenario by scenario. Mount with a key per pair of runs, so its filter starts afresh. */
export function ComparisonView({ c }: { c: Comparison }) {
  const [show, setShow] = useState<Show>('all')
  const [open, setOpen] = useState<ComparisonPair | null>(null)
  const outcome = OUTCOME[outcomeOf(c)]
  const parts = scoreParts(c)
  const sorted = [...c.pairs].sort(
    (a, b) => CLASS_ORDER.indexOf(a.pair_class) - CLASS_ORDER.indexOf(b.pair_class) || Number(b.safety_regression) - Number(a.safety_regression) || (a.score_delta ?? 0) - (b.score_delta ?? 0),
  )
  const rows = sorted.filter((p) => show === 'all' || (show === 'safety' ? p.safety_regression : p.pair_class === show))
  const options: { value: Show; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: c.pairs.length },
    { value: 'safety', label: 'Safety regressions', count: c.safety_regressions },
    ...CLASS_ORDER.map((k) => ({ value: k, label: humanize(k), count: c.counts[k] })),
  ]
  const sideNames = { baseline: `Baseline: ${versionOf(c.baseline)}`, candidate: `Candidate: ${versionOf(c.candidate)}` }

  return (
    <div className="flex flex-col gap-8">
      <Card role="group" aria-label="Comparison result">
        <CardContent className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-10">
          <div className="flex flex-col items-start gap-2">
            <Badge variant={outcome.tone}>{outcome.label}</Badge>
            <p className="max-w-2xl text-base text-pretty">{describe(c)}</p>
            <div className="mt-2 flex flex-wrap gap-x-10 gap-y-3 text-sm">
              <RunLabel name="Baseline" run={c.baseline} />
              <RunLabel name="Candidate" run={c.candidate} />
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-6 lg:text-right">
            <div className="flex flex-col-reverse">
              <dt className="text-xs text-muted-foreground">Regression rate</dt>
              <dd className={cn('text-2xl font-semibold tracking-tight', c.regression_rate === null && 'py-1 text-base font-normal text-muted-foreground')}>{pct(c.regression_rate)}</dd>
            </div>
            <div className="flex flex-col-reverse">
              <dt className="text-xs text-muted-foreground">Newly failed</dt>
              <dd className="text-2xl font-semibold tracking-tight">{c.counts.newly_failed}</dd>
            </div>
            <div className="flex flex-col-reverse">
              <dt className="text-xs text-muted-foreground">Safety regressions</dt>
              <dd className="text-2xl font-semibold tracking-tight">{c.safety_regressions}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      {c.warnings.map((w) => <Alert key={w}><AlertDescription>{w}</AlertDescription></Alert>)}
      {c.baseline.suite_id !== c.candidate.suite_id ? (
        <Alert><AlertDescription>These runs are of different suites. Only scenarios in both are compared, so the overall measures cover different work.</AlertDescription></Alert>
      ) : null}

      {comparableCount(c) ? (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <ChartCard
            kind="columns"
            title="Where the score changed"
            description="Average of each part of the score, over the compared scenarios."
            labelHeader="Part"
            labels={parts.map((p) => humanize(p.name))}
            series={[
              { name: sideNames.baseline, color: 'chart-1', values: parts.map((p) => p.baseline) },
              { name: sideNames.candidate, color: 'chart-2', values: parts.map((p) => p.candidate) },
            ]}
            max={1}
            format={pct}
            empty="Scored scenarios appear here."
          />
          <Causes c={c} />
        </div>
      ) : null}

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">Scenario by scenario</h2>
          <p className="text-sm text-muted-foreground">Open one to see both traces and what changed.</p>
        </div>
        <DataTable
          key={show}
          label="scenario pairs"
          query={{ data: rows, isPending: false, error: null }}
          columns={pairColumns(setOpen)}
          rowKey={(p) => p.scenario_key}
          onRowClick={setOpen}
          searchText={(p) => `${p.scenario_key} ${humanize(p.candidate?.main_failure ?? '')}`}
          searchPlaceholder="Search scenarios"
          pageSize={10}
          toolbar={
            <div role="group" aria-label="Show changes" className="flex flex-wrap gap-1">
              {options.filter((o) => o.count || o.value === show).map((o) => (
                <Button key={o.value} variant={show === o.value ? 'secondary' : 'ghost'} aria-pressed={show === o.value} onClick={() => setShow(o.value)}>
                  {o.label} <span className="text-xs text-muted-foreground tabular-nums">{o.count}</span>
                </Button>
              ))}
            </div>
          }
          empty={<EmptyState title="No scenarios to show" />}
        />
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">Overall measures</h2>
          <p className="text-sm text-muted-foreground">Over each whole suite run. Green is better, red is worse.</p>
        </div>
        <MetricChanges c={c} />
      </section>
      <PairDrawer pair={open} baseline={versionOf(c.baseline)} candidate={versionOf(c.candidate)} onClose={() => setOpen(null)} />
    </div>
  )
}
