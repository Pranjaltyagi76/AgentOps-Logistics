import { ArrowDown, ArrowUp, Info, Minus } from 'lucide-react'
import type { ReactNode } from 'react'

import { Drawer, DrawerContent, DrawerTrigger } from '@/components/ui/drawer'
import { cn } from '@/lib/utils'

import type { Change } from './change'

const ICON = { up: ArrowUp, down: ArrowDown, same: Minus }

export function ChangeNote({ change, since }: { change: Change; since: string }) {
  const Icon = ICON[change.direction]
  return (
    <span className="text-xs text-muted-foreground">
      <span className={cn('inline-flex items-center gap-0.5 font-medium', change.good === true && 'text-success', change.good === false && 'text-danger')}>
        <Icon className="size-3" aria-hidden />
        {change.text}
        {change.good === null ? null : <span className="sr-only">{change.good ? ' (better)' : ' (worse)'}</span>}
      </span>{' '}
      {since}
    </span>
  )
}

/** One figure. Opens how it is computed: its definition and the SQL that produced it. */
export function KpiTile({ label, value, scope, definition, sql, note, trend }: {
  label: string
  /** null = unknown */
  value: string | null
  /** What the figure covers, e.g. "Last 90 days". */
  scope: string
  definition: string
  sql: string
  note?: ReactNode
  trend?: ReactNode
}) {
  return (
    <Drawer>
      <DrawerTrigger className="group flex min-w-0 flex-col gap-1 rounded-xl bg-card p-4 text-left shadow-card ring-1 ring-border outline-none transition-colors hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/60">
        <span className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground">
          {label}
          <Info className="size-3.5 shrink-0 opacity-50 group-hover:opacity-100" aria-hidden />
        </span>
        <span className="flex w-full items-end justify-between gap-2">
          <span className={value === null ? 'py-1 text-base text-muted-foreground' : 'text-2xl font-semibold tracking-tight'}>{value ?? 'unknown'}</span>
          {trend}
        </span>
        {note}
      </DrawerTrigger>
      <DrawerContent title={label} description={scope}>
        <div className="flex flex-col gap-5">
          <p className="text-3xl font-semibold tracking-tight">{value ?? 'unknown'}</p>
          <section className="flex flex-col gap-1">
            <h3 className="font-medium">Definition</h3>
            <p className="text-muted-foreground">{definition}</p>
          </section>
          <section className="flex flex-col gap-1">
            <h3 className="font-medium">SQL</h3>
            <pre className="rounded-lg border bg-muted/40 p-3 text-xs break-words whitespace-pre-wrap">{sql}</pre>
          </section>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
