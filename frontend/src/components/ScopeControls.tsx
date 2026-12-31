import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'

/** A row of choices where exactly one is on. */
export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg bg-muted p-[3px] text-sm">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-md px-2.5 py-1 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60',
            o.value === value && 'bg-card text-foreground shadow-card',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Whether seeded demo runs and runs launched by demo viewers count. Counts are shown when known. */
export function ScopeToggles({ demo, visitors, demoRuns, visitorRuns, onDemo, onVisitors }: {
  demo: boolean
  visitors: boolean
  demoRuns?: number
  visitorRuns?: number
  onDemo: (on: boolean) => void
  onVisitors: (on: boolean) => void
}) {
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={demo} onCheckedChange={(v) => onDemo(v === true)} aria-label="Include demo data" />
        Demo data{demoRuns ? ` (${demoRuns} runs)` : ''}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={visitors} onCheckedChange={(v) => onVisitors(v === true)} aria-label="Include visitor runs" />
        Visitor runs{visitorRuns ? ` (${visitorRuns})` : ''}
      </label>
    </>
  )
}
