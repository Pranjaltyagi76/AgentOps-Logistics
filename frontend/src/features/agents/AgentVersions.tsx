import { Link, useNavigate } from 'react-router'

import { DataTable, type Column } from '@/components/DataTable'
import { EmptyState } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatKpi } from '@/features/dashboard/format'
import { LockedBadge, StatusBadge } from '@/features/scenarios/badges'
import { formatDateTime } from '@/lib/format'

import { usePerformance } from './performance'
import type { AgentDetail } from './types'

type Version = AgentDetail['versions'][number]

/** Every version of the agent with its results, newest first. */
export function AgentVersions({ agent }: { agent: AgentDetail }) {
  const navigate = useNavigate()
  const performance = usePerformance()
  const of = (v: Version) => performance.of(agent.name, v.version)
  const newest = Math.max(...agent.versions.map((v) => v.version))
  const columns: Column<Version>[] = [
    {
      id: 'version',
      header: 'Version',
      descFirst: true,
      sort: (v) => v.version,
      cell: (v) => (
        <span className="flex flex-wrap items-center gap-2">
          <Link to={`/agents/${v.id}`} className="font-medium hover:underline">v{v.version}</Link>
          {v.version === newest ? <Badge variant="info">Newest</Badge> : null}
          {v.id === agent.id ? <span className="text-xs text-muted-foreground">Shown now</span> : null}
        </span>
      ),
    },
    { id: 'pass', header: 'Pass rate', align: 'right', descFirst: true, sort: (v) => of(v)?.pass_rate, cell: (v) => { const p = of(v); return p ? formatKpi({ unit: 'rate', value: p.pass_rate }) : <span className="text-muted-foreground">{performance.query.data ? 'Not run' : 'unknown'}</span> } },
    { id: 'runs', header: 'Scored runs', align: 'right', className: 'hidden sm:table-cell', sort: (v) => of(v)?.runs, cell: (v) => of(v)?.runs ?? (performance.query.data ? 0 : 'unknown') },
    { id: 'status', header: 'Status', className: 'hidden sm:table-cell', cell: (v) => <span className="flex gap-1"><StatusBadge status={v.status} />{v.is_locked ? <LockedBadge /> : null}</span> },
    { id: 'created', header: 'Created', className: 'hidden md:table-cell', sort: (v) => Date.parse(v.created_at), cell: (v) => formatDateTime(v.created_at) },
    {
      id: 'diff',
      header: 'Changes',
      cell: (v) => v.id === agent.id ? null : (
        <Button size="sm" variant="outline" asChild>
          <Link to={`/agents/${agent.id}?tab=configuration&with=${v.id}`} aria-label={`Compare v${agent.version} with v${v.version}`} onClick={(e) => e.stopPropagation()}>Compare</Link>
        </Button>
      ),
    },
  ]
  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-2xl text-sm text-muted-foreground">
        Once a run has used a version it is locked, so its results always match its configuration. Editing a locked version creates the next one.
      </p>
      <DataTable
        label="agent versions"
        query={{ data: agent.versions, isPending: false, error: null }}
        columns={agent.versions.length > 1 ? columns : columns.filter((c) => c.id !== 'diff')}
        rowKey={(v) => v.id}
        onRowClick={(v) => void navigate(`/agents/${v.id}`)}
        initialSort={{ id: 'version', desc: true }}
        empty={<EmptyState title="No versions" />}
      />
    </div>
  )
}
