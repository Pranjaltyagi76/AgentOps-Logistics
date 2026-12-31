import { useState } from 'react'
import { Link } from 'react-router'

import { DataTable, type Column } from '@/components/DataTable'
import { EmptyState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useSuiteRunDetails } from '@/features/benchmarks/api'
import type { Suite, SuiteRun } from '@/features/benchmarks/types'
import { VerdictBadge } from '@/features/runs/VerdictBadge'

import { latestPerVersion, matrixRows, type Cell, type MatrixRow } from './matrix'

type Show = 'all' | 'failing' | 'differs'
const SHOW: { value: Show; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'failing', label: 'Failing' },
  { value: 'differs', label: 'Versions differ' },
]

function Result({ cell }: { cell: Cell | null | undefined }) {
  if (!cell) return <span className="text-muted-foreground">Not run</span>
  return (
    <Link to={`/runs/${cell.worst.run_id}`} className="inline-flex flex-col items-start gap-1 rounded-md outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60 sm:flex-row sm:items-center sm:gap-2">
      <VerdictBadge verdict={cell.worst.verdict} />
      <span className="text-xs text-muted-foreground tabular-nums">
        {cell.scored > 1 ? `${cell.passed} of ${cell.scored} passed` : cell.worst.score}
      </span>
    </Link>
  )
}

/** Each scenario of a suite against the newest completed run of each agent version. */
export function ResultMatrix({ runs, suites, suiteId, onSuiteChange }: {
  runs: SuiteRun[]
  suites: Suite[]
  suiteId: string | null
  onSuiteChange: (id: string) => void
}) {
  const [show, setShow] = useState<Show>('all')
  const completed = runs.filter((r) => r.status === 'completed')
  const options = new Map(completed.map((r) => [r.suite_id, r.suite_name]))
  const selected = suiteId && options.has(suiteId) ? suiteId : (completed[0]?.suite_id ?? '')
  const versions = latestPerVersion(runs, selected)
  const details = useSuiteRunDetails(versions.map((v) => v.id))
  const titles = new Map(suites.find((s) => s.id === selected)?.resolved.map((s) => [s.scenario_key, s.title]))

  const all = details.data && matrixRows(details.data)
  const rows = all?.filter((r) => show === 'all' || r[show])
  const columns: Column<MatrixRow>[] = [
    {
      id: 'scenario',
      header: 'Scenario',
      className: 'whitespace-normal',
      sort: (r) => r.key,
      cell: (r) => (
        <>
          <span className="font-mono text-xs font-medium wrap-anywhere">{r.key}</span>
          {titles.get(r.key) ? <span className="hidden max-w-md text-xs text-muted-foreground lg:block">{titles.get(r.key)}</span> : null}
        </>
      ),
    },
    ...versions.map((v): Column<MatrixRow> => ({
      id: v.id,
      header: `${v.agent_name} v${v.agent_version}`,
      className: 'max-sm:py-2 max-sm:whitespace-normal max-sm:text-left',
      sort: (r) => r.cells[v.id]?.worst.score,
      cell: (r) => <Result cell={r.cells[v.id]} />,
    })),
  ]

  return (
    <DataTable
      key={selected}
      label="scenario results"
      searchPlaceholder="Search scenarios"
      query={{ data: rows, isPending: details.isPending, error: details.error, isFetching: details.isFetching, refetch: details.refetch }}
      columns={columns}
      rowKey={(r) => r.key}
      searchText={(r) => `${r.key} ${titles.get(r.key) ?? ''}`}
      pageSize={10}
      toolbar={
        <>
          <Select value={selected} onValueChange={onSuiteChange}>
            <SelectTrigger className="w-40" aria-label="Suite"><SelectValue placeholder="Suite" /></SelectTrigger>
            <SelectContent>
              {[...options].map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
          <div role="group" aria-label="Show scenarios" className="flex gap-1">
            {SHOW.map((s) => (
              <Button key={s.value} variant={show === s.value ? 'secondary' : 'ghost'} aria-pressed={show === s.value} onClick={() => setShow(s.value)}>
                {s.label}
                <span className="text-xs text-muted-foreground tabular-nums">{all?.filter((r) => s.value === 'all' || r[s.value]).length}</span>
              </Button>
            ))}
          </div>
        </>
      }
      empty={
        <EmptyState
          title={show === 'failing' ? 'Nothing failed' : 'No differences'}
          action={<Button size="sm" variant="outline" onClick={() => setShow('all')}>Show all scenarios</Button>}
        >
          {show === 'failing' ? 'Every scored run in this suite passed.' : 'Every version passes and fails the same scenarios.'}
        </EmptyState>
      }
    />
  )
}
