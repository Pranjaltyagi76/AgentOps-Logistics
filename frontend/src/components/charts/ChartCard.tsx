import { ChartLine, Table2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { EmptyState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

import { ColumnChart } from './ColumnChart'
import { LineChart } from './LineChart'
import { defaultFormat, type ChartProps } from './types'

const KEY = { line: 'h-0.5 w-3.5 rounded-full', columns: 'size-2.5 rounded-[3px]', stacked: 'size-2.5 rounded-[3px]' }

/** A titled chart with its legend and a table of the same numbers. */
export function ChartCard({ kind, description, labelHeader, pending = false, refreshing = false, empty, className, ...chart }: ChartProps & {
  kind: 'line' | 'columns' | 'stacked'
  description?: ReactNode
  /** Heading of the first table column, e.g. "Day". */
  labelHeader: string
  pending?: boolean
  /** New data is on its way: the old chart stays, dimmed. */
  refreshing?: boolean
  empty: string
  className?: string
}) {
  const [table, setTable] = useState(false)
  const { title, labels, series, format = defaultFormat, height = 220, reference } = chart
  const hasData = series.some((s) => s.values.some((v) => v !== null))
  return (
    <Card className={className}>
      <CardHeader className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {description ? <p className="mt-0.5 text-muted-foreground">{description}</p> : null}
        </div>
        {hasData && !pending ? (
          <Button variant="ghost" size="icon-sm" aria-pressed={table} aria-label={`Show ${title} as a table`} title={table ? 'Show chart' : 'Show table'} onClick={() => setTable(!table)}>
            {table ? <ChartLine aria-hidden /> : <Table2 aria-hidden />}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className={cn('flex flex-col gap-3 transition-opacity', refreshing && 'opacity-60')}>
        {pending ? (
          <Skeleton className="w-full" style={{ height }} />
        ) : !hasData ? (
          <EmptyState icon={ChartLine} title="No data yet" className="py-8">{empty}</EmptyState>
        ) : table ? (
          <div className="max-h-80 overflow-y-auto rounded-lg border">
            <Table aria-label={title}>
              <TableHeader>
                <TableRow>
                  <TableHead>{labelHeader}</TableHead>
                  {series.map((s) => <TableHead key={s.name} className="text-right">{s.name}</TableHead>)}
                  {reference ? <TableHead className="text-right">{reference.label}</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {labels.map((label, i) => (
                  <TableRow key={`${i}-${label}`}>
                    <TableCell>{label}</TableCell>
                    {series.map((s) => {
                      const v = s.values[i]
                      return <TableCell key={s.name} className="text-right tabular-nums">{v === null || v === undefined ? 'unknown' : format(v)}</TableCell>
                    })}
                    {reference ? <TableCell className="text-right tabular-nums">{format(reference.value)}</TableCell> : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <>
            {kind === 'line' ? <LineChart {...chart} /> : <ColumnChart {...chart} stacked={kind === 'stacked'} />}
            {series.length > 1 ? (
              <ul aria-label="Legend" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {series.map((s) => (
                  <li key={s.name} className="flex items-center gap-1.5">
                    <span className={KEY[kind]} style={{ background: `var(--${s.color})` }} aria-hidden /> {s.name}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  )
}
