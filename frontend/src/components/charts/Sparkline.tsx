import { linePath } from './scale'

/** Tiny trend beside a figure. The figure carries the value; `label` describes the trend. */
export function Sparkline({ values, label, max, className }: { values: (number | null)[]; label: string; max?: number; className?: string }) {
  const known = values.filter((v): v is number => v !== null)
  if (known.length < 2) return null
  const top = max ?? (Math.max(...known) || 1)
  const points = values.map((v, i) => (v === null ? null : { x: 4 + (i * 88) / (values.length - 1), y: 4 + 20 * (1 - Math.min(v, top) / top) }))
  const end = points.findLast((p) => p !== null)!
  return (
    <svg viewBox="0 0 96 28" width={96} height={28} role="img" aria-label={label} className={className}>
      <path d={linePath(points)} fill="none" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="stroke-muted-foreground" />
      <circle cx={end.x} cy={end.y} r={3} className="fill-chart-1" />
    </svg>
  )
}
