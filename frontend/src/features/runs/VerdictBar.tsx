import { cn } from '@/lib/utils'

import { VERDICT_LABELS } from './types'
import { VERDICT_FILL, VERDICT_ORDER } from './verdicts'

/** Share of each verdict in one bar; what has no verdict yet stays empty. */
export function VerdictBar({ counts, total, className }: { counts: Record<string, number>; total: number; className?: string }) {
  const parts = VERDICT_ORDER.filter((v) => counts[v])
  const text = parts.map((v) => `${counts[v]} ${VERDICT_LABELS[v].toLowerCase()}`)
  const waiting = total - parts.reduce((sum, v) => sum + counts[v]!, 0)
  if (waiting > 0) text.push(`${waiting} without a verdict`)
  const label = text.join(', ')
  return (
    <div role="img" aria-label={label} title={label} className={cn('flex h-2 gap-0.5 overflow-hidden rounded-[4px] bg-muted', className)}>
      {parts.map((v) => (
        <div key={v} className={cn('h-full min-w-1 transition-[width]', VERDICT_FILL[v])} style={{ width: `${(counts[v]! / total) * 100}%` }} />
      ))}
    </div>
  )
}
