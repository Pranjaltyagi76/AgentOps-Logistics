export interface Change {
  text: string
  direction: 'up' | 'down' | 'same'
  /** Whether the change is an improvement; null when neither direction is better. */
  good: boolean | null
}

type Unit = 'count' | 'points' | 'rate' | 'ms'

function size(value: number, unit: Unit): string {
  if (unit === 'rate') return `${Math.round(value * 1000) / 10} pts`
  if (unit === 'ms') return `${(value / 1000).toFixed(2)} s`
  return (Math.round(value * 10) / 10).toLocaleString()
}

/** Change since the previous period, or null when either value is unknown. */
export function change(
  current: number | null | undefined,
  previous: number | null | undefined,
  unit: Unit,
  better: 'up' | 'down' | null,
): Change | null {
  if (current === null || current === undefined || previous === null || previous === undefined) return null
  const amount = size(Math.abs(current - previous), unit)
  // Compared as displayed, so "+0 pts" never shows as a rise.
  if (amount === size(0, unit)) return { text: 'No change', direction: 'same', good: null }
  const direction = current > previous ? 'up' : 'down'
  return { text: `${direction === 'up' ? '+' : '−'}${amount}`, direction, good: better && direction === better }
}
