import { cn } from '@/lib/utils'

/** A route between three stops: the agent's traced path. Same drawing as public/favicon.svg. */
function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path d="M9 22.5V14a4.5 4.5 0 0 1 9 0v4a4.5 4.5 0 0 0 5 4.5" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="9" cy="23" r="2.75" fill="#fff" />
      <circle cx="23" cy="9.5" r="2.75" fill="#fff" fillOpacity=".55" />
      <circle cx="23.5" cy="22.5" r="2.75" fill="#fff" />
    </svg>
  )
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <BrandMark />
      <div className={cn('min-w-0', compact && 'sr-only')}>
        <p className="truncate text-sm leading-tight font-semibold tracking-tight text-foreground">AgentOps Logistics</p>
        <p className="truncate text-xs text-muted-foreground">Agent reliability</p>
      </div>
    </div>
  )
}
