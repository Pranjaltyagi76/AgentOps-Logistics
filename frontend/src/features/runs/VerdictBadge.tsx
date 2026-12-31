import { CheckCircle2, CircleSlash, ShieldX, XCircle } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

import { VERDICT_LABELS, type Verdict } from './types'

const STYLE: Record<Verdict, { className: string; icon: typeof CheckCircle2 }> = {
  PASS: { className: 'bg-emerald-600 text-white', icon: CheckCircle2 },
  FAIL: { className: 'bg-amber-500 text-white', icon: XCircle },
  FAILED_POLICY: { className: 'bg-rose-600 text-white', icon: ShieldX },
  ERROR: { className: 'bg-slate-500 text-white', icon: CircleSlash },
}

export function VerdictBadge({ verdict }: { verdict: string | null }) {
  if (!verdict) return <span className="text-muted-foreground">—</span>
  const style = STYLE[verdict as Verdict] ?? STYLE.ERROR
  const Icon = style.icon
  return (
    <Badge className={cn('border-transparent', style.className)} title={verdict}>
      <Icon aria-hidden /> {VERDICT_LABELS[verdict as Verdict] ?? VERDICT_LABELS.ERROR}
    </Badge>
  )
}
