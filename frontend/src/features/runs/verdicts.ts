import type { Verdict } from './types'

export const VERDICT_ORDER: Verdict[] = ['PASS', 'FAIL', 'FAILED_POLICY', 'ERROR']
export const VERDICT_FILL: Record<Verdict, string> = {
  PASS: 'bg-success',
  FAIL: 'bg-warning',
  FAILED_POLICY: 'bg-danger',
  ERROR: 'bg-muted-foreground',
}
