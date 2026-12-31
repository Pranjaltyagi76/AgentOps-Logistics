import { Lock } from 'lucide-react'

import { Badge, type BadgeTone } from '@/components/ui/badge'
import { humanize } from '@/lib/format'

const DIFFICULTY_TONE: Record<string, BadgeTone> = {
  easy: 'success',
  medium: 'warning',
  hard: 'serious',
}

export function CategoryBadge({ category }: { category: string }) {
  return <Badge variant="outline">{humanize(category)}</Badge>
}

export function DifficultyBadge({ difficulty }: { difficulty: string }) {
  return (
    <Badge variant={DIFFICULTY_TONE[difficulty] ?? 'neutral'}>
      {humanize(difficulty)}
    </Badge>
  )
}

export function StatusBadge({ status }: { status: string }) {
  const variant = status === 'active' ? 'secondary' : 'outline'
  return (
    <Badge variant={variant} className={status === 'archived' ? 'text-muted-foreground' : ''}>
      {humanize(status)}
    </Badge>
  )
}

export function LockedBadge() {
  return (
    <Badge variant="outline" title="Used by a run: edits create a new version">
      <Lock aria-hidden /> Locked
    </Badge>
  )
}
