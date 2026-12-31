import { CheckCircle2, CircleSlash, ShieldX, XCircle } from 'lucide-react'

import { Badge, type BadgeTone } from '@/components/ui/badge'

import { VERDICT_LABELS, type Verdict } from './types'

const STYLE: Record<Verdict, { tone: BadgeTone; icon: typeof CheckCircle2 }> = {
  PASS: { tone: 'success', icon: CheckCircle2 },
  FAIL: { tone: 'warning', icon: XCircle },
  FAILED_POLICY: { tone: 'critical', icon: ShieldX },
  ERROR: { tone: 'neutral', icon: CircleSlash },
}

export function VerdictBadge({ verdict }: { verdict: string | null }) {
  if (!verdict) return <span className="text-muted-foreground">—</span>
  const style = STYLE[verdict as Verdict] ?? STYLE.ERROR
  const Icon = style.icon
  return (
    <Badge variant={style.tone} title={verdict}>
      <Icon aria-hidden /> {VERDICT_LABELS[verdict as Verdict] ?? VERDICT_LABELS.ERROR}
    </Badge>
  )
}
