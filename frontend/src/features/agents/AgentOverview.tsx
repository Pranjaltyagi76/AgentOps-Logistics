import { ArrowRight, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { DemoBadge, MeterBar, MeterRow } from '@/components/data-display'
import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useSuiteRuns, useSuites } from '@/features/benchmarks/api'
import { rankVersions } from '@/features/benchmarks/standings'
import { formatKpi } from '@/features/dashboard/format'
import { useFindings } from '@/features/failures/api'
import { useRuns } from '@/features/runs/api'
import { VerdictBadge } from '@/features/runs/VerdictBadge'
import { formatDateTime, humanize } from '@/lib/format'

import { usePerformance } from './performance'
import type { AgentDetail } from './types'

const pct = (value: number | null) => formatKpi({ unit: 'rate', value })
const RECENT = 6
const TOP_TYPES = 5

interface Loadable {
  isPending: boolean
  isError: boolean
  isFetching: boolean
  error: unknown
  refetch: () => unknown
}

function Section({ title, note, link, what, query, children }: {
  title: string
  note: string
  link?: { to: string; label: string }
  what: string
  query: Loadable
  children: () => ReactNode
}) {
  return (
    <Card>
      <CardHeader className="flex items-start justify-between gap-3">
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{note}</CardDescription>
        </div>
        {link ? <Button size="sm" variant="ghost" asChild><Link to={link.to}>{link.label} <ArrowRight aria-hidden /></Link></Button> : null}
      </CardHeader>
      <CardContent>
        {query.isPending ? <Skeleton className="h-36 w-full" /> : query.isError ? (
          <ErrorState bare error={query.error} what={what} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        ) : children()}
      </CardContent>
    </Card>
  )
}

function Tiles({ agent }: { agent: AgentDetail }) {
  const { query, of } = usePerformance()
  if (query.isPending) return <Skeleton className="h-28 w-full rounded-xl" />
  if (query.isError) return <ErrorState error={query.error} what="results" onRetry={() => void query.refetch()} retrying={query.isFetching} />
  const p = of(agent.name, agent.version)
  if (!p) {
    return (
      <Card className="py-0">
        <EmptyState title="No scored runs yet" action={<Button size="sm" variant="outline" asChild><Link to="/evaluations">Go to Evaluations</Link></Button>}>
          Run this version on a scenario or a whole suite to see how it performs.
        </EmptyState>
      </Card>
    )
  }
  const tiles = [
    { label: 'Pass rate', value: pct(p.pass_rate), note: `Of ${p.runs} scored ${p.runs === 1 ? 'run' : 'runs'}` },
    { label: 'Policy violations', value: pct(p.policy_violation_rate), note: 'Runs that broke a safety rule' },
    { label: 'Mean score', value: p.mean_score === null ? 'unknown' : String(p.mean_score), note: 'Out of 100' },
    { label: 'Average latency', value: formatKpi({ unit: 'ms', value: p.mean_latency_ms }), note: 'Per run' },
  ]
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Agent results" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label} className="gap-1 py-4">
            <CardContent className="flex flex-col gap-1 px-4">
              <span className="text-xs text-muted-foreground">{t.label}</span>
              <span className="text-2xl font-semibold tracking-tight">{t.value}</span>
              <span className="text-xs text-muted-foreground">{t.note}</span>
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Version {agent.version}, all time, including demo and visitor runs.{p.runs < 10 ? ' With so few runs, these figures can still change a lot.' : ''}</p>
    </div>
  )
}

function Benchmarks({ agent }: { agent: AgentDetail }) {
  const suites = useSuites()
  const runs = useSuiteRuns({ status: 'completed', limit: 100 })
  const name = `${agent.name} v${agent.version}`
  const rows = (suites.data ?? []).flatMap((suite) => {
    const standings = rankVersions(runs.data ?? [], suite)
    const own = standings.find((s) => s.name === name)
    return own ? [{ suite, own, ranked: standings.filter((s) => s.rank !== null).length }] : []
  })
  return (
    <Section title="Benchmarks" note="Its rank on each suite it has run." link={{ to: '/suites', label: 'All benchmarks' }} what="benchmarks" query={suites.isPending || suites.isError ? suites : runs}>
      {() => rows.length ? (
        <ul className="flex flex-col divide-y" aria-label="Benchmark ranks">
          {rows.map(({ suite, own, ranked }) => {
            const success = own.run.metrics?.task_success_rate ?? null
            return (
              <li key={suite.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 py-3 text-sm first:pt-0 last:pb-0">
                <Link to={`/suites/${suite.id}`} className="font-medium hover:underline">{suite.title}</Link>
                <span className="text-right tabular-nums">{own.rank ? `Rank ${own.rank} of ${ranked}` : <span className="text-muted-foreground">Not ranked</span>}</span>
                {own.rank ? <MeterBar value={success} label={`${suite.name}: ${pct(success)} task success`} /> : <span className="text-xs text-muted-foreground">{own.reason}</span>}
                <span className="text-right text-xs text-muted-foreground tabular-nums">{own.rank ? pct(success) : ''}</span>
              </li>
            )
          })}
        </ul>
      ) : <EmptyState title="Not benchmarked yet" className="py-6">This version has not completed a suite.</EmptyState>}
    </Section>
  )
}

function Failures({ agent }: { agent: AgentDetail }) {
  const query = useFindings({ agent_name: agent.name, agent_version: agent.version, include_demo: true, include_visitors: true })
  // While another agent's findings load, the query still holds the previous agent's.
  const loading = query.isPending || query.isPlaceholderData
  const page = loading ? undefined : query.data?.pages[0]
  const link = (extra: Record<string, string> = {}) =>
    `/failures?${new URLSearchParams({ days: 'all', visitors: '1', agent: `${agent.name} v${agent.version}`, ...extra })}`
  const types = page?.by_type ?? []
  const max = Math.max(1, ...types.map((t) => t.items))
  return (
    <Section title="What goes wrong" note="Its most common failure types." link={types.length ? { to: link(), label: 'All failures' } : undefined} what="failures" query={{ ...query, isPending: loading }}>
      {() => types.length ? (
        <ul className="flex flex-col gap-3" aria-label="Failure types">
          {types.slice(0, TOP_TYPES).map((t) => (
            <MeterRow
              key={t.key}
              name={<Link to={link({ failure_type: t.key })} className="hover:underline">{humanize(t.key)}</Link>}
              figure={<>{t.items} <span className="text-xs">in {t.runs} {t.runs === 1 ? 'run' : 'runs'}</span></>}
              value={t.items}
              max={max}
              label={`${humanize(t.key)}: ${t.items} findings`}
            />
          ))}
        </ul>
      ) : page?.totals.scored_runs ? (
        <EmptyState icon={ShieldCheck} title="No failures found" className="py-6">Every scored run passed its checks.</EmptyState>
      ) : <EmptyState title="Nothing scored yet" className="py-6" />}
    </Section>
  )
}

function RecentRuns({ agent }: { agent: AgentDetail }) {
  const query = useRuns({ agent_name: agent.name })
  const runs = query.data?.pages[0]?.items.slice(0, RECENT) ?? []
  return (
    <Section
      title="Recent runs"
      note={agent.versions.length > 1 ? 'Of every version of this agent.' : 'The newest first.'}
      link={{ to: `/runs?agent_name=${encodeURIComponent(agent.name)}`, label: 'All runs' }}
      what="runs"
      query={query}
    >
      {() => runs.length ? (
        <ul className="flex flex-col divide-y" aria-label="Recent runs">
          {runs.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <Link to={`/runs/${r.id}`} className="block truncate font-mono text-xs font-medium hover:underline">{r.scenario_key}</Link>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {agent.versions.length > 1 ? `v${r.agent_version}` : null} {formatDateTime(r.created_at)} {r.is_demo ? <DemoBadge /> : null}
                </span>
              </div>
              {r.verdict ? <VerdictBadge verdict={r.verdict} /> : <span className="text-xs text-muted-foreground">{humanize(r.status)}</span>}
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No runs yet" className="py-6" />}
    </Section>
  )
}

/** How one agent version performs, from the results already stored. */
export function AgentOverview({ agent }: { agent: AgentDetail }) {
  return (
    <div className="flex flex-col gap-6">
      <Tiles agent={agent} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Benchmarks agent={agent} />
          <Failures agent={agent} />
        </div>
        <RecentRuns agent={agent} />
      </div>
    </div>
  )
}
