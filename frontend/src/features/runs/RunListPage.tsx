import { Play, PlayCircle, X } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { DemoBadge } from '@/components/data-display'
import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAgents } from '@/features/agents/api'
import { useActiveScenarios } from '@/features/scenarios/api'
import { formatDateTime, humanize } from '@/lib/format'

import { useRuns } from './api'
import { RunStatusBadge } from './RunStatusBadge'
import { formatMs } from './traceModel'
import { VERDICT_LABELS } from './types'
import { VerdictBadge } from './VerdictBadge'

const ALL = '__all__'
/** Shown only where there is room; both are on the run's own page. */
const WIDE = 'hidden xl:table-cell'
const STATUSES = ['queued', 'running', 'completed', 'timed_out', 'cancelled', 'errored']

export function RunListPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const agents = useAgents()
  const filters = {
    status: params.get('status') ?? undefined,
    verdict: params.get('verdict') ?? undefined,
    agent_name: params.get('agent_name') ?? undefined,
    scenario_key: params.get('scenario_key') ?? undefined,
  }
  const filtered = Object.values(filters).some(Boolean)
  const runs = useRuns(filters)
  const scenarios = useActiveScenarios()
  // The one in the address stays selectable even if it is archived or still loading.
  const scenarioKeys = [...new Set([...(scenarios.data ?? []).map((s) => s.scenario_key), ...(filters.scenario_key ? [filters.scenario_key] : [])])].sort()
  const agentNames = [...new Set((agents.data ?? []).map((a) => a.name))]

  function setFilter(key: keyof typeof filters, value: string) {
    const next = new URLSearchParams(params)
    if (value === ALL) next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
  }

  const rows = runs.data?.pages.flatMap((p) => p.items) ?? []

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Runs</h1>
          <p className="text-sm text-muted-foreground">Every execution of an agent against a scenario, newest first. Open one to follow its trace.</p>
        </div>
        <Button size="sm" asChild>
          <Link to="/runs/new"><Play aria-hidden /> New run</Link>
        </Button>
      </header>

      <div className="flex flex-wrap gap-2">
        <Select value={filters.status ?? ALL} onValueChange={(v) => setFilter('status', v)}>
          <SelectTrigger className="w-44" aria-label="Status filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {STATUSES.map((s) => <SelectItem key={s} value={s}>{humanize(s)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filters.verdict ?? ALL} onValueChange={(v) => setFilter('verdict', v)}>
          <SelectTrigger className="w-44" aria-label="Verdict filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All verdicts</SelectItem>
            {Object.entries(VERDICT_LABELS).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filters.agent_name ?? ALL} onValueChange={(v) => setFilter('agent_name', v)}>
          <SelectTrigger className="w-52" aria-label="Agent filter"><SelectValue placeholder={filters.agent_name} /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All agents</SelectItem>
            {agentNames.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filters.scenario_key ?? ALL} onValueChange={(v) => setFilter('scenario_key', v)}>
          <SelectTrigger className="w-60 max-w-full" aria-label="Scenario filter"><SelectValue placeholder={filters.scenario_key} /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All scenarios</SelectItem>
            {scenarioKeys.map((key) => <SelectItem key={key} value={key}>{key}</SelectItem>)}
          </SelectContent>
        </Select>
        {filtered ? (
          <Button variant="ghost" onClick={() => setParams({}, { replace: true })}><X aria-hidden /> Clear filters</Button>
        ) : null}
      </div>

      {runs.isError && !runs.data ? (
        <ErrorState error={runs.error} what="runs" onRetry={() => void runs.refetch()} retrying={runs.isFetching} />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-card">
          <Table aria-label="Runs" aria-busy={runs.isPending}>
            <TableHeader>
              <TableRow>
                <TableHead>Scenario and agent</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Score</TableHead>
                <TableHead className={WIDE}>Root cause given</TableHead>
                <TableHead className={`${WIDE} text-right`}>Tool calls</TableHead>
                <TableHead className="hidden text-right md:table-cell">Latency</TableHead>
                <TableHead className="hidden lg:table-cell">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.isPending
                ? Array.from({ length: 8 }, (_, i) => (
                    <TableRow key={i} className="hover:bg-transparent"><TableCell colSpan={7}><Skeleton className="h-9 w-full" /></TableCell></TableRow>
                  ))
                : rows.map((run) => (
                    <TableRow key={run.id} className="cursor-pointer" onClick={() => navigate(`/runs/${run.id}`)}>
                      <TableCell className="whitespace-normal">
                        <Link to={`/runs/${run.id}`} className="font-mono text-xs font-medium wrap-anywhere hover:underline" onClick={(e) => e.stopPropagation()}>
                          {run.scenario_key}
                        </Link>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span>{run.agent_name} v{run.agent_version}</span>
                          {run.is_demo ? <DemoBadge /> : null}
                          <span className="lg:hidden">{formatDateTime(run.created_at)}</span>
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          {run.verdict ? <VerdictBadge verdict={run.verdict} /> : null}
                          {/* "Completed" says nothing beside a verdict; every other status does. */}
                          {run.status !== 'completed' || !run.verdict ? <RunStatusBadge status={run.status} /> : null}
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">{run.score ?? '—'}</TableCell>
                      <TableCell className={`${WIDE} font-mono text-xs`}>{run.root_cause ?? '—'}</TableCell>
                      <TableCell className={`${WIDE} text-right tabular-nums`}>{run.tool_call_count ?? '—'}</TableCell>
                      <TableCell className="hidden text-right tabular-nums md:table-cell">
                        {run.latency_ms !== null ? formatMs(run.latency_ms) : '—'}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">{formatDateTime(run.created_at)}</TableCell>
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
          {!runs.isPending && rows.length === 0 ? (
            filtered ? (
              <EmptyState title="No runs match these filters" action={<Button size="sm" variant="outline" onClick={() => setParams({}, { replace: true })}>Clear filters</Button>} />
            ) : (
              <EmptyState icon={PlayCircle} title="No runs yet" action={<Button size="sm" asChild><Link to="/runs/new">New run</Link></Button>}>
                Run an agent on a scenario and every step it takes is recorded here.
              </EmptyState>
            )
          ) : null}
        </div>
      )}
      {runs.hasNextPage ? (
        <Button variant="outline" className="self-center" onClick={() => void runs.fetchNextPage()} disabled={runs.isFetchingNextPage}>
          {runs.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      ) : null}
    </div>
  )
}
