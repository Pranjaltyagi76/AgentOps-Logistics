import { cn } from '@/lib/utils'

/** A signed change, coloured by whether it is an improvement. */
export function Delta({ value, better = 'up', unit = '' }: { value: number | null | undefined; better?: 'up' | 'down'; unit?: string }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">unknown</span>
  const shown = Math.round(value * 100) / 100
  const good = better === 'up' ? shown > 0 : shown < 0
  return (
    <span className={cn('tabular-nums', shown === 0 ? 'text-muted-foreground' : good ? 'text-success' : 'text-danger')}>
      {shown > 0 ? '+' : ''}{shown}{unit}
    </span>
  )
}
