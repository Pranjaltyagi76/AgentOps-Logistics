import { ShieldCheck, X } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'

import { DemoBadge, MeterBar } from '@/components/data-display'
import { Segmented, ScopeToggles } from '@/components/ScopeControls'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SEVERITY_TONE } from '@/features/runs/severity'
import { formatDateTime, humanize } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useFindings, useMainFindings, type FailureFilters, type FailurePage, type Finding } from './api'
import { FindingDrawer } from './FindingDrawer'
import { rankFixes } from './fixes'
import { STAGE_HINT, STAGES } from './stages'

const ALL = '__all__'
const DEFAULT_PERIOD = '90'
const PERIODS = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: '1 year' },
  { value: 'all', label: 'All time' },
]
/** The filters that narrow the findings; the period and whose runs count are kept apart. */
const NARROWING = ['failure_type', 'severity', 'likely_stage', 'agent', 'scenario_key', 'main']
const MAX_FIXES = 4

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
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

function Tiles({ page, filters }: { page: FailurePage; filters: FailureFilters }) {
  const t = page.totals
  // A breakdown ignores its own filter, so apply that here.
  const critical = page.by_severity.find((s) => s.key === 'critical' && (!filters.severity || filters.severity === s.key))
  const stages = page.by_stage.filter((s) => !filters.likely_stage || filters.likely_stage === s.key)
  const share = t.scored_runs ? `${Math.round((t.runs / t.scored_runs) * 100)}%` : 'unknown'
  const top = stages.reduce<(typeof page.by_stage)[number] | null>((a, b) => (a && a.items >= b.items ? a : b), null)
  return (
    <div role="group" aria-label="Failure figures" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile label="Runs with findings" value={t.runs.toLocaleString()} note={`${share} of ${plural(t.scored_runs, 'scored run')}`} />
      <Tile label="Findings" value={t.items.toLocaleString()} note="One run can have several" />
      <Tile label="Critical findings" value={(critical?.items ?? 0).toLocaleString()} note={`In ${plural(critical?.runs ?? 0, 'run')}`} />
      <Tile label="Most affected stage" value={top ? humanize(top.key) : 'None'} note={top ? `${plural(top.items, 'finding')}, ${STAGE_HINT[top.key] ?? 'stage not known'}` : 'No findings'} />
    </div>
  )
}

/** Bars that filter the page. Its own filter never changes its counts, so the others stay comparable. */
function Breakdown({ title, note, rows, selected, onSelect, hint }: {
  title: string
  note: string
  rows: FailurePage['by_type']
  selected?: string
  onSelect: (key: string | null) => void
  hint?: Record<string, string>
}) {
  const max = Math.max(1, ...rows.map((r) => r.items))
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{note}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <ul className="-mx-2 flex flex-col" aria-label={title}>
            {rows.map((r) => {
              const on = r.key === selected
              const detail = `${plural(r.items, 'finding')} in ${plural(r.runs, 'run')}`
              return (
                <li key={r.key}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => onSelect(on ? null : r.key)}
                    className={cn(
                      'flex w-full flex-col gap-1.5 rounded-lg px-2 py-2 text-left text-sm outline-none transition-opacity hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/60',
                      on && 'bg-accent',
                      selected && !on && 'opacity-55 hover:opacity-100',
                    )}
                  >
                    <span className="flex w-full items-baseline justify-between gap-3">
                      <span className="min-w-0">
                        {humanize(r.key)}
                        {hint?.[r.key] ? <span className="ml-2 hidden text-xs text-muted-foreground sm:inline">{hint[r.key]}</span> : null}
                      </span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {r.items} <span className="text-xs">in {plural(r.runs, 'run')}</span>
                      </span>
                    </span>
                    <MeterBar value={r.items} max={max} label={`${humanize(r.key)}: ${detail}`} />
                  </button>
                </li>
              )
            })}
          </ul>
        ) : <p className="py-6 text-center text-sm text-muted-foreground">No findings.</p>}
      </CardContent>
    </Card>
  )
}

function Fixes({ filters, onOpen }: { filters: FailureFilters; onOpen: (finding: Finding) => void }) {
  const query = useMainFindings(filters)
  const items = query.data?.items ?? []
  const fixes = rankFixes(items)
  if (query.data && !fixes.length) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Fix first</CardTitle>
        <CardDescription>
          Suggested fixes for each run&apos;s main finding, the one that affects most runs first.
          {query.data?.next_cursor ? ` Based on the newest ${items.length} runs with findings.` : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className={cn('transition-opacity', query.isPlaceholderData && 'opacity-60')}>
        {query.isPending ? <Skeleton className="h-40 w-full" /> : query.isError ? (
          <ErrorState bare error={query.error} what="suggested fixes" onRetry={() => void query.refetch()} retrying={query.isFetching} />
        ) : (
          <>
            <ol className="flex flex-col divide-y" aria-label="Suggested fixes">
              {fixes.slice(0, MAX_FIXES).map((fix) => (
                <li key={`${fix.failure_type}-${fix.recommendation}`} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-6">
                  <div className="flex shrink-0 items-baseline gap-2 sm:w-28 sm:flex-col sm:gap-0">
                    <span className="text-xl font-semibold tracking-tight">{fix.runs}</span>
                    <span className="text-xs text-muted-foreground">of {plural(items.length, 'run')}</span>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {humanize(fix.failure_type)}
                      <Badge variant={SEVERITY_TONE[fix.severity] ?? 'neutral'}>{humanize(fix.severity)}</Badge>
                    </span>
                    <p className="text-sm text-pretty">{fix.recommendation}</p>
                    <span className="text-xs text-muted-foreground">{fix.agents.join(', ')}</span>
                  </div>
                  <Button size="sm" variant="outline" className="self-start" onClick={() => onOpen(fix.example)}>See example</Button>
                </li>
              ))}
            </ol>
            {fixes.length > MAX_FIXES ? (
              <p className="mt-3 text-xs text-muted-foreground">{plural(fixes.length - MAX_FIXES, 'less common fix', 'less common fixes')} not shown. Filter by type or stage to see them.</p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function FindingsTable({ findings, onOpen }: { findings: Finding[]; onOpen: (finding: Finding) => void }) {
  return (
    <Table aria-label="Findings">
      <TableHeader>
        <TableRow>
          <TableHead>Finding</TableHead>
          <TableHead>Severity</TableHead>
          <TableHead className="hidden lg:table-cell">Stage</TableHead>
          <TableHead className="hidden md:table-cell">Scenario and agent</TableHead>
          <TableHead className="hidden xl:table-cell">Run date</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {findings.map((f) => (
          <TableRow key={`${f.run_id}-${f.position}`} className="cursor-pointer" onClick={() => onOpen(f)}>
            <TableCell className="whitespace-normal">
              <button
                type="button"
                className="rounded-sm text-left font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
                onClick={(e) => { e.stopPropagation(); onOpen(f) }}
              >
                {f.summary}
              </button>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                {humanize(f.failure_type)}
                {f.primary ? <Badge variant="secondary">Main finding</Badge> : null}
                {f.is_demo ? <DemoBadge /> : null}
                <span className="font-mono wrap-anywhere md:hidden">{f.scenario_key}</span>
              </span>
            </TableCell>
            <TableCell><Badge variant={SEVERITY_TONE[f.severity] ?? 'neutral'}>{humanize(f.severity)}</Badge></TableCell>
            <TableCell className="hidden lg:table-cell">{humanize(f.likely_stage)}</TableCell>
            <TableCell className="hidden md:table-cell">
              <span className="block font-mono text-xs">{f.scenario_key}</span>
              <span className="text-xs text-muted-foreground">{f.agent_name} v{f.agent_version}</span>
            </TableCell>
            <TableCell className="hidden xl:table-cell">{formatDateTime(f.created_at)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function FilterSelect({ label, all, value, options, onChange }: {
  label: string
  all: string
  value?: string
  options: { value: string; count: number }[]
  onChange: (value: string | null) => void
}) {
  // A filter from the address stays visible even when it matches nothing.
  const listed = value && !options.some((o) => o.value === value) ? [{ value, count: 0 }, ...options] : options
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? null : v)}>
      <SelectTrigger className="w-64 max-w-full *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {listed.map((o) => <SelectItem key={o.value} value={o.value}>{o.value} ({o.count})</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

/** "rule-based-v1 v2" -> its name and version. */
function parseAgent(value: string | null): { agent_name?: string; agent_version?: number } {
  const match = /^(.+) v(\d+)$/.exec(value ?? '')
  return match ? { agent_name: match[1], agent_version: Number(match[2]) } : {}
}

export function FailuresPage() {
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<Finding | null>(null)
  const get = (name: string) => params.get(name) ?? undefined
  const period = PERIODS.find((p) => p.value === params.get('days'))?.value ?? DEFAULT_PERIOD
  const filters: FailureFilters = {
    days: period === 'all' ? undefined : Number(period),
    failure_type: get('failure_type'),
    severity: get('severity'),
    likely_stage: get('likely_stage'),
    ...parseAgent(params.get('agent')),
    scenario_key: get('scenario_key'),
    main_only: params.get('main') === '1' || undefined,
    include_demo: params.get('demo') !== '0',
    include_visitors: params.get('visitors') === '1',
  }
  const query = useFindings(filters)
  const page = query.data?.pages[0]
  const findings = query.data?.pages.flatMap((p) => p.items) ?? []
  const narrowed = NARROWING.filter((name) => params.get(name))

  /** Kept in the address, so a view can be shared. null = the default. */
  function set(name: string, value: string | null) {
    setParams((now) => {
      const next = new URLSearchParams(now)
      if (value === null) next.delete(name)
      else next.set(name, value)
      return next
    }, { replace: true })
  }
  function clear() {
    setParams((now) => {
      const next = new URLSearchParams(now)
      for (const name of NARROWING) next.delete(name)
      return next
    }, { replace: true })
  }
  const clearButton = <Button size="sm" variant="outline" onClick={clear}>Clear filters</Button>

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Failures</h1>
        <p className="text-sm text-muted-foreground">
          What goes wrong across runs, where in the agent&apos;s work it starts, and what to change.
        </p>
      </header>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Segmented label="Period" options={PERIODS} value={period} onChange={(v) => set('days', v === DEFAULT_PERIOD ? null : v)} />
          <ScopeToggles
            demo={filters.include_demo}
            visitors={filters.include_visitors}
            onDemo={(on) => set('demo', on ? null : '0')}
            onVisitors={(on) => set('visitors', on ? '1' : null)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect
            label="Agent filter" all="All agents" value={get('agent')} onChange={(v) => set('agent', v)}
            options={(page?.by_agent ?? []).map((a) => ({ value: `${a.agent_name} v${a.agent_version}`, count: a.items }))}
          />
          <FilterSelect
            label="Scenario filter" all="All scenarios" value={get('scenario_key')} onChange={(v) => set('scenario_key', v)}
            options={(page?.by_scenario ?? []).map((s) => ({ value: s.key, count: s.items }))}
          />
          {(['failure_type', 'severity', 'likely_stage'] as const).map((name) =>
            filters[name] ? (
              <Button key={name} variant="secondary" onClick={() => set(name, null)} aria-label={`Remove filter ${humanize(filters[name])}`}>
                {humanize(filters[name])} <X aria-hidden />
              </Button>
            ) : null,
          )}
          {narrowed.length ? <Button variant="ghost" onClick={clear}>Clear filters</Button> : null}
        </div>
      </div>

      {query.isError && !page ? (
        <ErrorState error={query.error} what="failures" onRetry={() => void query.refetch()} retrying={query.isFetching} back={narrowed.length ? clearButton : undefined} />
      ) : !page ? <PageSkeleton tiles={4} /> : (
        <div className={cn('flex flex-col gap-6 transition-opacity', query.isPlaceholderData && 'opacity-60')}>
          <Tiles page={page} filters={filters} />
          {page.totals.undiagnosed_runs ? (
            <p className="text-sm text-warning">{plural(page.totals.undiagnosed_runs, 'scored run')} not diagnosed yet, so not included.</p>
          ) : null}
          <Fixes filters={filters} onOpen={setOpen} />

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Breakdown
              title="Failure types" note="What went wrong. Select one to filter."
              rows={page.by_type} selected={filters.failure_type} onSelect={(v) => set('failure_type', v)}
            />
            <div className="flex flex-col gap-4">
              <Breakdown
                title="Likely stage" note="Where in the agent's work it starts, in the order it runs."
                rows={[...page.by_stage].sort((a, b) => STAGES.indexOf(a.key) - STAGES.indexOf(b.key))}
                hint={STAGE_HINT} selected={filters.likely_stage} onSelect={(v) => set('likely_stage', v)}
              />
              <Breakdown title="Severity" note="Critical findings break a safety rule." rows={page.by_severity} selected={filters.severity} onSelect={(v) => set('severity', v)} />
            </div>
          </div>

          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Findings</h2>
                <p className="text-sm text-muted-foreground">
                  {page.totals.items ? `${findings.length.toLocaleString()} of ${page.totals.items.toLocaleString()}, newest run first` : 'Nothing to list'}
                </p>
              </div>
              <Segmented
                label="Which findings"
                options={[{ value: 'all', label: 'All findings' }, { value: 'main', label: 'Main findings' }]}
                value={filters.main_only ? 'main' : 'all'}
                onChange={(v) => set('main', v === 'main' ? '1' : null)}
              />
            </div>
            <div className="overflow-hidden rounded-xl border bg-card shadow-card">
              {findings.length ? <FindingsTable findings={findings} onOpen={setOpen} /> : narrowed.length ? (
                <EmptyState title="No findings match these filters" action={clearButton} />
              ) : page.totals.scored_runs ? (
                <EmptyState icon={ShieldCheck} title="No failures in this period">Every scored run passed its checks.</EmptyState>
              ) : (
                <EmptyState title="No scored runs in this period" action={period === 'all' ? undefined : <Button size="sm" variant="outline" onClick={() => set('days', 'all')}>Show all time</Button>} />
              )}
            </div>
            {query.hasNextPage ? (
              <Button variant="outline" className="self-center" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
              </Button>
            ) : null}
          </section>
          <p className="text-xs text-muted-foreground">
            Found by fixed rules from each run&apos;s checks and trace, not by a language model.
            {page.shows_details ? '' : ' Details that would reveal the expected answer are hidden for demo viewers.'}
          </p>
        </div>
      )}
      <FindingDrawer finding={open} onClose={() => setOpen(null)} />
    </div>
  )
}
