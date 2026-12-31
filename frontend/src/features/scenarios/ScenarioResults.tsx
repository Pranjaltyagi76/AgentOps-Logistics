import { PlayCircle } from 'lucide-react'
import { Link, useNavigate } from 'react-router'

import { DemoBadge } from '@/components/data-display'
import { DataTable, type Column } from '@/components/DataTable'
import { EmptyState } from '@/components/states'
import { useRuns } from '@/features/runs/api'
import { RunStatusBadge } from '@/features/runs/RunStatusBadge'
import { formatMs } from '@/features/runs/traceModel'
import type { RunSummary } from '@/features/runs/types'
import { VerdictBadge } from '@/features/runs/VerdictBadge'
import { formatDateTime } from '@/lib/format'

const COLUMNS: Column<RunSummary>[] = [
  {
    id: 'agent',
    header: 'Agent',
    className: 'whitespace-normal',
    sort: (r) => `${r.agent_name} v${r.agent_version}`,
    cell: (r) => (
      <>
        <Link to={`/runs/${r.id}`} className="font-medium hover:underline">{r.agent_name} v{r.agent_version}</Link>
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          scenario v{r.scenario_version} {r.is_demo ? <DemoBadge /> : null}
        </span>
      </>
    ),
  },
  { id: 'verdict', header: 'Result', cell: (r) => (r.verdict ? <VerdictBadge verdict={r.verdict} /> : <RunStatusBadge status={r.status} />) },
  { id: 'score', header: 'Score', align: 'right', descFirst: true, sort: (r) => r.score, cell: (r) => r.score ?? '—' },
  {
    id: 'latency', header: 'Latency', align: 'right', className: 'hidden sm:table-cell',
    sort: (r) => r.latency_ms, cell: (r) => (r.latency_ms !== null ? formatMs(r.latency_ms) : '—'),
  },
  {
    id: 'created', header: 'Created', descFirst: true, className: 'hidden md:table-cell',
    sort: (r) => Date.parse(r.created_at), cell: (r) => formatDateTime(r.created_at),
  },
]

/** The newest runs of a scenario, all its versions together. */
export function ScenarioResults({ scenarioKey }: { scenarioKey: string }) {
  const navigate = useNavigate()
  const runs = useRuns({ scenario_key: scenarioKey })
  const rows = runs.data?.pages[0]?.items
  return (
    <div className="flex flex-col gap-3">
      <DataTable
        label="scenario runs"
        query={{ ...runs, data: rows }}
        columns={COLUMNS}
        rowKey={(r) => r.id}
        onRowClick={(r) => void navigate(`/runs/${r.id}`)}
        pageSize={10}
        empty={<EmptyState icon={PlayCircle} title="Not run yet">Run an agent on this scenario to see how it does.</EmptyState>}
      />
      {rows?.length ? (
        <p className="text-sm text-muted-foreground">
          {runs.hasNextPage ? `The newest ${rows.length} runs. ` : ''}
          <Link to={`/runs?scenario_key=${encodeURIComponent(scenarioKey)}`} className="text-foreground underline underline-offset-4">Open in Runs</Link>
        </p>
      ) : null}
    </div>
  )
}
