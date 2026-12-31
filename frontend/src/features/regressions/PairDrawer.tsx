import { ArrowRight, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Drawer, DrawerContent } from '@/components/ui/drawer'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { PairClassBadge } from '@/features/benchmarks/components'
import { formatMetric, num } from '@/features/benchmarks/format'
import type { ComparisonPair, ScenarioSide } from '@/features/benchmarks/types'
import { VerdictBadge } from '@/features/runs/VerdictBadge'
import { humanize } from '@/lib/format'

import { checkLabel } from './checks'
import { Delta } from './Delta'

function Side({ name, version, side }: { name: string; version: string; side: ScenarioSide | null }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2 rounded-lg border p-3">
      <span className="text-xs text-muted-foreground">{name}</span>
      <span className="font-medium wrap-anywhere">{version}</span>
      {side ? (
        <>
          <span className="flex flex-wrap items-center gap-2">
            <VerdictBadge verdict={side.verdict} />
            {side.flaky ? <Badge variant="warning">Flaky</Badge> : null}
          </span>
          {side.main_failure ? <span className="text-xs text-muted-foreground">{humanize(side.main_failure)}</span> : null}
          <ul className="flex flex-col gap-1">
            {side.run_ids.map((id, i) => (
              <li key={id}>
                <Link to={`/runs/${id}`} className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
                  {side.run_ids.length > 1 ? `Open trace ${i + 1}` : 'Open trace'} <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : <span className="text-muted-foreground">Not run</span>}
    </div>
  )
}

/** One scenario on both sides: verdicts, traces and where the score changed. */
export function PairDrawer({ pair, baseline, candidate, onClose }: {
  pair: ComparisonPair | null
  baseline: string
  candidate: string
  onClose: () => void
}) {
  const parts = Object.keys({ ...pair?.baseline?.components, ...pair?.candidate?.components })
  return (
    <Drawer open={pair !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      {pair ? (
        <DrawerContent title={<span className="font-mono text-sm">{pair.scenario_key}</span>} description="The same scenario on both sides">
          <div className="flex flex-col gap-6">
            <div className="flex flex-col items-start gap-2">
              <PairClassBadge value={pair.pair_class} />
              {pair.reason ? <p className="text-muted-foreground">Not comparable: {pair.reason}.</p> : null}
              {pair.safety_regression ? (
                <p className="flex items-start gap-2 text-danger">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>Safety checks that failed only on the candidate: {pair.new_gate_failures.map(checkLabel).join(', ')}</span>
                </p>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Side name="Baseline" version={baseline} side={pair.baseline} />
              <Side name="Candidate" version={candidate} side={pair.candidate} />
            </div>
            <Table aria-label="Score parts" className="max-sm:text-xs [&_td]:px-1.5 [&_th]:px-1.5 [&_tr>:first-child]:pl-0 [&_tr>:last-child]:pr-0">
              <TableHeader>
                <TableRow>
                  <TableHead>Measure</TableHead>
                  <TableHead className="text-right">Baseline</TableHead>
                  <TableHead className="text-right">Candidate</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-medium">Score</TableCell>
                  <TableCell className="text-right tabular-nums">{num(pair.baseline?.score)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(pair.candidate?.score)}</TableCell>
                  <TableCell className="text-right"><Delta value={pair.score_delta} /></TableCell>
                </TableRow>
                {parts.map((name) => {
                  const b = pair.baseline?.components[name]
                  const k = pair.candidate?.components[name]
                  const change = pair.component_deltas[name]
                  return (
                    <TableRow key={name}>
                      <TableCell className="text-muted-foreground">{humanize(name)}</TableCell>
                      <TableCell className="text-right">{formatMetric('pct', b)}</TableCell>
                      <TableCell className="text-right">{formatMetric('pct', k)}</TableCell>
                      <TableCell className="text-right"><Delta value={typeof change === 'number' ? change * 100 : null} unit=" pts" /></TableCell>
                    </TableRow>
                  )
                })}
                <TableRow>
                  <TableCell className="text-muted-foreground">Latency</TableCell>
                  <TableCell className="text-right">{formatMetric('ms', pair.baseline?.latency_ms)}</TableCell>
                  <TableCell className="text-right">{formatMetric('ms', pair.candidate?.latency_ms)}</TableCell>
                  <TableCell className="text-right"><Delta value={pair.latency_delta_ms === null ? null : pair.latency_delta_ms / 1000} better="down" unit=" s" /></TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </DrawerContent>
      ) : null}
    </Drawer>
  )
}
