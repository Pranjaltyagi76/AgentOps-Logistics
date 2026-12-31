import { ArrowLeft, ArrowLeftRight, ArrowRight, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { DataTable, type Column } from '@/components/DataTable'
import { DemoBadge } from '@/components/data-display'
import { Segmented } from '@/components/ScopeControls'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useComparison, useComparisons, useSuiteRuns, useSuites } from '@/features/benchmarks/api'
import type { Comparison, SuiteRun } from '@/features/benchmarks/types'
import { formatDateTime } from '@/lib/format'

import { automaticChecks, baselinesFor, comparableCount, KIND_LABEL, OUTCOME, outcomeOf, OUTCOMES, versionOf, type Check } from './checks'
import { ComparisonView } from './ComparisonView'
import { Delta } from './Delta'

/** Each check is one request, so a long history does not start hundreds. */
const MAX_CHECKS = 20
const compareLink = (c: Check) => `/compare?baseline=${c.baseline.id}&candidate=${c.candidate.id}`

interface Row extends Check {
  result: Comparison
}

const COLUMNS: Column<Row>[] = [
  {
    id: 'result',
    header: 'Result',
    sort: (r) => OUTCOMES.indexOf(outcomeOf(r.result)),
    cell: (r) => <Badge variant={OUTCOME[outcomeOf(r.result)].tone}>{OUTCOME[outcomeOf(r.result)].label}</Badge>,
  },
  {
    id: 'candidate',
    header: 'Newest run',
    className: 'whitespace-normal',
    sort: (r) => versionOf(r.candidate),
    cell: (r) => (
      <>
        <Link to={compareLink(r)} className="font-medium wrap-anywhere hover:underline">{versionOf(r.candidate)}</Link>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {r.candidate.suite_name}, {formatDateTime(r.candidate.created_at)} {r.candidate.is_demo ? <DemoBadge /> : null}
          <span className="md:hidden">Against: {KIND_LABEL[r.kind].toLowerCase()}</span>
        </span>
      </>
    ),
  },
  {
    id: 'baseline',
    header: 'Compared with',
    className: 'hidden whitespace-normal md:table-cell',
    sort: (r) => KIND_LABEL[r.kind],
    cell: (r) => (
      <>
        {KIND_LABEL[r.kind]}
        <span className="block text-xs text-muted-foreground">{r.kind === 'earlier_run' ? formatDateTime(r.baseline.created_at) : versionOf(r.baseline)}</span>
      </>
    ),
  },
  { id: 'failed', header: 'Newly failed', align: 'right', descFirst: true, className: 'hidden sm:table-cell', sort: (r) => r.result.counts.newly_failed, cell: (r) => `${r.result.counts.newly_failed} of ${comparableCount(r.result)}` },
  { id: 'safety', header: 'Safety', align: 'right', descFirst: true, className: 'hidden lg:table-cell', sort: (r) => r.result.safety_regressions, cell: (r) => r.result.safety_regressions },
  { id: 'fixed', header: 'Fixed', align: 'right', descFirst: true, className: 'hidden lg:table-cell', sort: (r) => r.result.counts.fixed, cell: (r) => r.result.counts.fixed },
  {
    id: 'success',
    header: 'Task success',
    align: 'right',
    className: 'hidden xl:table-cell',
    sort: (r) => r.result.metric_deltas.task_success_rate,
    cell: (r) => {
      // Rates over different scenarios would show a change that is not the agent's.
      const delta = r.result.counts.not_comparable ? null : r.result.metric_deltas.task_success_rate
      return <Delta value={typeof delta === 'number' ? delta * 100 : null} unit=" pts" />
    },
  },
]

function Tile({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="flex flex-col gap-1 px-4">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="text-2xl font-semibold tracking-tight">{value}</span>
        <span className="text-xs text-muted-foreground">{note}</span>
      </CardContent>
    </Card>
  )
}

function Detected({ checks, total }: { checks: Check[]; total: number }) {
  const navigate = useNavigate()
  const [show, setShow] = useState<'all' | 'worse'>('all')
  const query = useComparisons(checks.map((c) => [c.baseline.id, c.candidate.id]))
  const rows = query.data
    ?.map((result, i): Row => ({ ...checks[i]!, result }))
    .sort((a, b) => OUTCOMES.indexOf(outcomeOf(a.result)) - OUTCOMES.indexOf(outcomeOf(b.result)) || b.result.counts.newly_failed - a.result.counts.newly_failed)
  const count = (...outcomes: string[]) => rows?.filter((r) => outcomes.includes(outcomeOf(r.result))).length ?? 0
  const worse = count('safety', 'regression')

  return (
    <section className="flex flex-col gap-4">
      {rows?.length ? (
        <div role="group" aria-label="Regression figures" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Regressions found" value={worse} note={`In ${rows.length} ${rows.length === 1 ? 'check' : 'checks'}`} />
          <Tile label="With safety regressions" value={count('safety')} note="A safety rule newly broken" />
          <Tile label="No regression" value={count('improved', 'unchanged')} note="Nothing newly fails" />
          <Tile label="Not comparable" value={count('not_comparable')} note="No scenario scored on both sides" />
        </div>
      ) : null}
      <div>
        <h2 className="text-lg font-semibold">Automatic checks</h2>
        <p className="text-sm text-muted-foreground">
          The newest run of each agent on each suite, against its previous version, the best version and its own earlier run.
          {total > checks.length ? ` Showing the newest ${checks.length} of ${total}.` : ''}
        </p>
      </div>
      <DataTable
        key={show}
        label="regression checks"
        query={{ ...query, data: rows?.filter((r) => show === 'all' || outcomeOf(r.result) === 'safety' || outcomeOf(r.result) === 'regression') }}
        columns={COLUMNS}
        rowKey={(r) => `${r.kind}-${r.candidate.id}`}
        onRowClick={(r) => void navigate(compareLink(r))}
        searchText={(r) => `${versionOf(r.candidate)} ${r.candidate.suite_name} ${versionOf(r.baseline)}`}
        searchPlaceholder="Search agents and suites"
        toolbar={
          <Segmented
            label="Show checks"
            options={[{ value: 'all', label: 'All checks' }, { value: 'worse', label: 'Regressions' }]}
            value={show}
            onChange={setShow}
          />
        }
        empty={<EmptyState icon={ShieldCheck} title="No regressions found">Nothing that passed before fails in the newest runs.</EmptyState>}
      />
    </section>
  )
}

const runLabel = (r: SuiteRun) => `${versionOf(r)} on ${r.suite_name}, ${formatDateTime(r.created_at)}`

function Picker({ runs, baseline, candidate, onPick }: {
  runs: SuiteRun[]
  baseline: string | null
  candidate: string | null
  onPick: (next: { baseline: string | null; candidate: string | null }) => void
}) {
  const suiteOf = (id: string | null) => runs.find((r) => r.id === id)?.suite_id
  const field = (key: 'baseline' | 'candidate', value: string | null, other: string | null) => {
    // Runs of the same suite first: those are the fair comparisons.
    const suite = suiteOf(other)
    const options = runs.filter((r) => r.id !== other).sort((a, b) => Number(b.suite_id === suite) - Number(a.suite_id === suite))
    return (
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Label htmlFor={key}>{key === 'baseline' ? 'Baseline (before)' : 'Candidate (after)'}</Label>
        <Select value={value && options.some((r) => r.id === value) ? value : ''} onValueChange={(v) => onPick({ baseline, candidate, [key]: v })}>
          <SelectTrigger id={key} className="w-full *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate"><SelectValue placeholder="Choose a suite run" /></SelectTrigger>
          <SelectContent>{options.map((r) => <SelectItem key={r.id} value={r.id}>{runLabel(r)}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-end">
      {field('baseline', baseline, candidate)}
      <Button variant="outline" size="icon" aria-label="Swap baseline and candidate" title="Swap" disabled={!baseline && !candidate} className="self-start md:self-auto" onClick={() => onPick({ baseline: candidate, candidate: baseline })}>
        <ArrowLeftRight aria-hidden />
      </Button>
      {field('candidate', candidate, baseline)}
    </div>
  )
}

/** Finds what got worse between suite runs, and compares any two of them. */
export function RegressionsPage() {
  const [params, setParams] = useSearchParams()
  const baseline = params.get('baseline')
  const candidate = params.get('candidate')
  const runs = useSuiteRuns({ status: 'completed', limit: 100 })
  const suites = useSuites()
  const comparison = useComparison(baseline, candidate)
  const detail = Boolean(baseline && candidate)

  if (runs.isPending || suites.isPending) return <PageSkeleton tiles={4} />
  const failed = runs.isError ? runs : suites.isError ? suites : null
  if (failed) {
    return <ErrorState error={failed.error} what="suite runs" onRetry={() => void failed.refetch()} retrying={failed.isFetching} />
  }
  const all = runs.data ?? []
  const chosen = all.find((r) => r.id === candidate)
  const suggestions = chosen && !baseline ? baselinesFor(chosen, all, suites.data?.find((s) => s.id === chosen.suite_id)) : []
  const checks = automaticChecks(all, suites.data ?? [])
  const picker = (
    <Picker
      runs={all}
      baseline={baseline}
      candidate={candidate}
      onPick={(next) => {
        const query = new URLSearchParams()
        if (next.baseline) query.set('baseline', next.baseline)
        if (next.candidate) query.set('candidate', next.candidate)
        setParams(query)
      }}
    />
  )

  if (detail) {
    return (
      <div className="flex flex-col gap-6">
        <Link to="/compare" className="flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Regressions
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Compare suite runs</h1>
        {picker}
        {comparison.isError ? (
          <ErrorState error={comparison.error} what="comparison" onRetry={() => void comparison.refetch()} retrying={comparison.isFetching} />
        ) : comparison.data ? <ComparisonView key={`${baseline}-${candidate}`} c={comparison.data} /> : <PageSkeleton tiles={3} />}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Regressions</h1>
        <p className="text-sm text-muted-foreground">What got worse between runs of the same scenarios. Uses stored results only; nothing is run again.</p>
      </header>
      {all.length < 2 ? (
        <Card className="py-0">
          <EmptyState title="Nothing to compare yet" action={<Button size="sm" asChild><Link to="/evaluations">Go to Evaluations</Link></Button>}>
            Regressions show up once a suite has been run at least twice.
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Compare any two suite runs</CardTitle>
              <CardDescription>Choose the run you trust as the baseline, and the one to check as the candidate.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {picker}
              {suggestions.length ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Suggested baselines:</span>
                  {suggestions.map((s) => (
                    <Button key={s.kind} size="sm" variant="outline" asChild>
                      <Link to={compareLink(s)}>{KIND_LABEL[s.kind]}{s.kind === 'earlier_run' ? '' : `: ${versionOf(s.baseline)}`} <ArrowRight aria-hidden /></Link>
                    </Button>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>
          {checks.length ? <Detected checks={checks.slice(0, MAX_CHECKS)} total={checks.length} /> : null}
        </>
      )}
    </div>
  )
}
