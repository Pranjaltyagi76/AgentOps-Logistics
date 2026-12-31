import type { BadgeTone } from '@/components/ui/badge'

/** One tone per severity, wherever failures are listed. */
export const SEVERITY_TONE: Record<string, BadgeTone> = {
  critical: 'critical',
  high: 'serious',
  medium: 'warning',
  low: 'neutral',
}
