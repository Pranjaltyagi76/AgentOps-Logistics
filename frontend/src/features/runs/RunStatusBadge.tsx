import { Ban, CheckCircle2, Clock, Loader2, TimerOff, XCircle } from 'lucide-react'

import { Badge, type BadgeTone } from '@/components/ui/badge'
import { humanize } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { RunStatus } from './types'

const STYLE: Record<RunStatus, { tone: BadgeTone; icon: typeof Clock; spin?: boolean }> = {
  queued: { tone: 'neutral', icon: Clock },
  running: { tone: 'info', icon: Loader2, spin: true },
  completed: { tone: 'success', icon: CheckCircle2 },
  timed_out: { tone: 'warning', icon: TimerOff },
  cancelled: { tone: 'neutral', icon: Ban },
  errored: { tone: 'danger', icon: XCircle },
}

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const style = STYLE[status] ?? STYLE.errored
  const Icon = style.icon
  return (
    <Badge variant={style.tone}>
      <Icon className={cn(style.spin && 'animate-spin')} aria-hidden /> {humanize(status)}
    </Badge>
  )
}
