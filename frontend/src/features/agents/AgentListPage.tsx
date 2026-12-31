import { Bot, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { DataTable, type Column } from '@/components/DataTable'
import { MeterBar } from '@/components/data-display'
import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { formatKpi } from '@/features/dashboard/format'
import { StatusBadge } from '@/features/scenarios/badges'

import { useAgents, useProviders } from './api'
import { ProviderBadge, ProviderStatusCards } from './components'
import { usePerformance } from './performance'
import type { AgentSummary } from './types'

const pct = (value: number | null) => formatKpi({ unit: 'rate', value })

export function AgentListPage() {
  const { isOwner } = useAuth()
  const navigate = useNavigate()
  const [includeArchived, setIncludeArchived] = useState(false)
  const agents = useAgents(includeArchived)
  const providers = useProviders()
  const performance = usePerformance()
  const of = (a: AgentSummary) => performance.of(a.name, a.version)
  // Until the results have loaded, "Not run yet" would be a guess.
  const none = performance.query.data ? 'Not run yet' : performance.query.isError ? 'unknown' : '…'

  const columns: Column<AgentSummary>[] = [
    {
      id: 'name',
      header: 'Agent',
      className: 'whitespace-normal',
      sort: (a) => a.name,
      cell: (a) => (
        <div className="max-w-xl">
          <span className="flex flex-wrap items-center gap-2">
            <Link to={`/agents/${a.id}`} className="font-medium wrap-anywhere hover:underline">{a.name}</Link>
            <span className="text-xs text-muted-foreground">v{a.version}</span>
            {a.status === 'archived' ? <StatusBadge status={a.status} /> : null}
          </span>
          <p className="line-clamp-2 text-xs text-muted-foreground">{a.description}</p>
        </div>
      ),
    },
    {
      id: 'model',
      header: 'Provider and model',
      className: 'hidden lg:table-cell',
      sort: (a) => `${a.provider} ${a.model_id}`,
      cell: (a) => (
        <div className="flex flex-col items-start gap-1">
          <ProviderBadge provider={a.provider} />
          <span className="font-mono text-xs text-muted-foreground">{a.model_id}</span>
        </div>
      ),
    },
    {
      id: 'pass',
      header: 'Pass rate',
      descFirst: true,
      sort: (a) => of(a)?.pass_rate,
      cell: (a) => {
        const p = of(a)
        if (!p) return <span className="text-xs text-muted-foreground">{none}</span>
        return (
          <div className="flex w-20 flex-col gap-1.5 sm:w-28">
            <span className="tabular-nums">{pct(p.pass_rate)}</span>
            <MeterBar value={p.pass_rate} label={`${a.name}: ${pct(p.pass_rate)} pass rate`} />
          </div>
        )
      },
    },
    { id: 'policy', header: 'Policy violations', align: 'right', descFirst: true, className: 'hidden md:table-cell', sort: (a) => of(a)?.policy_violation_rate, cell: (a) => { const p = of(a); return p ? pct(p.policy_violation_rate) : null } },
    { id: 'score', header: 'Mean score', align: 'right', descFirst: true, className: 'hidden xl:table-cell', sort: (a) => of(a)?.mean_score, cell: (a) => { const p = of(a); return p ? (p.mean_score ?? 'unknown') : null } },
    { id: 'runs', header: 'Scored runs', align: 'right', descFirst: true, className: 'hidden sm:table-cell', sort: (a) => of(a)?.runs ?? 0, cell: (a) => of(a)?.runs ?? (performance.query.data ? 0 : null) },
  ]

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Agents</h1>
          <p className="text-sm text-muted-foreground">The agents you evaluate, and how the newest version of each performs.</p>
        </div>
        {isOwner ? <Button size="sm" asChild><Link to="/agents/new"><Plus aria-hidden /> New agent</Link></Button> : null}
      </header>

      <section className="flex flex-col gap-3" aria-label="Agents">
        <DataTable
          label="agents"
          query={agents}
          columns={columns}
          rowKey={(a) => a.id}
          onRowClick={(a) => void navigate(`/agents/${a.id}`)}
          searchText={(a) => `${a.name} ${a.description} ${a.provider} ${a.model_id}`}
          searchPlaceholder="Search agents"
          initialSort={{ id: 'name', desc: false }}
          toolbar={
            <div className="flex items-center gap-2 px-1">
              <Checkbox id="archived" checked={includeArchived} onCheckedChange={(v) => setIncludeArchived(v === true)} />
              <Label htmlFor="archived" className="text-sm font-normal">Show archived</Label>
            </div>
          }
          empty={<EmptyState icon={Bot} title="No agents yet">{isOwner ? 'Create one to start evaluating it.' : 'The owner can add agents.'}</EmptyState>}
        />
        <p className="text-xs text-muted-foreground">
          Results are all time and include demo and visitor runs.
          {performance.query.isError ? ' They could not be loaded just now.' : ''}
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">Model providers</h2>
          <p className="text-sm text-muted-foreground">What agents can run on. Keys stay on the server and are never shown.</p>
        </div>
        {providers.data ? <ProviderStatusCards providers={providers.data} /> : providers.isError ? (
          <ErrorState error={providers.error} what="model providers" onRetry={() => void providers.refetch()} retrying={providers.isFetching} />
        ) : null}
      </section>
    </div>
  )
}
