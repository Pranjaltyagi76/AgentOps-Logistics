import { Link } from 'react-router'

import { DemoBadge } from '@/components/data-display'
import type { Column } from '@/components/DataTable'
import { VerdictBar } from '@/features/runs/VerdictBar'
import { formatDateTime } from '@/lib/format'

import { SuiteRunStatusBadge } from './components'
import { num, pct, scoredNote } from './format'
import type { SuiteRun } from './types'

/** Suite run history, on Evaluations and Benchmarks. */
export const SUITE_RUN_COLUMNS: Column<SuiteRun>[] = [
  {
    id: 'agent',
    header: 'Agent and suite',
    className: 'whitespace-normal',
    sort: (r) => `${r.agent_name} v${r.agent_version}`,
    cell: (r) => (
      <>
        <Link to={`/suite-runs/${r.id}`} className="font-medium hover:underline">{r.agent_name} v{r.agent_version}</Link>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{r.suite_name}{r.repeats > 1 ? ` · ${r.repeats}×` : ''}</span>
          {r.is_demo ? <DemoBadge /> : null}
          <span className="md:hidden">{formatDateTime(r.created_at)}</span>
        </span>
      </>
    ),
  },
  {
    id: 'result',
    header: 'Result',
    cell: (r) =>
      r.metrics ? (
        <div className="flex w-28 flex-col gap-1 sm:w-40">
          <VerdictBar counts={r.metrics.verdicts} total={r.metrics.runs} />
          <span className="text-xs text-muted-foreground tabular-nums">{r.metrics.verdicts.PASS ?? 0} of {r.metrics.runs} passed</span>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <SuiteRunStatusBadge status={r.status} />
          <span className="text-xs text-muted-foreground tabular-nums">{r.progress.done} / {r.total_runs}</span>
        </div>
      ),
  },
  {
    id: 'success',
    header: 'Task success',
    align: 'right',
    descFirst: true,
    className: 'hidden sm:table-cell',
    sort: (r) => r.metrics?.task_success_rate,
    cell: (r) => (r.metrics ? `${pct(r.metrics.task_success_rate)}${scoredNote(r.metrics)}` : '—'),
  },
  {
    id: 'score',
    header: 'Mean score',
    align: 'right',
    descFirst: true,
    className: 'hidden lg:table-cell',
    sort: (r) => r.metrics?.mean_score,
    cell: (r) => (r.metrics ? num(r.metrics.mean_score) : '—'),
  },
  {
    id: 'policy',
    header: 'Policy violations',
    align: 'right',
    descFirst: true,
    className: 'hidden lg:table-cell',
    sort: (r) => r.metrics?.policy_violation_rate,
    cell: (r) => (r.metrics ? pct(r.metrics.policy_violation_rate) : '—'),
  },
  {
    id: 'created',
    header: 'Started',
    descFirst: true,
    className: 'hidden md:table-cell',
    sort: (r) => Date.parse(r.created_at),
    cell: (r) => formatDateTime(r.created_at),
  },
]
