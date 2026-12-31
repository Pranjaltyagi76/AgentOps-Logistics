/** Series take chart-1 to chart-5 in this order. Status colours are only for series that are a status. */
export type ChartColor =
  | 'chart-1' | 'chart-2' | 'chart-3' | 'chart-4' | 'chart-5'
  | 'success' | 'warning' | 'danger' | 'muted-foreground'

export interface Series {
  name: string
  color: ChartColor
  /** One value per label; null = unknown, never drawn as 0. Not negative. */
  values: (number | null)[]
}

export interface ChartProps {
  /** What the chart shows, for screen readers. */
  title: string
  labels: string[]
  series: Series[]
  format?: (value: number) => string
  /** Fixed top of the axis, e.g. 1 for rates. */
  max?: number
  /** Whole-number axis steps, for counts. */
  integer?: boolean
  height?: number
  reference?: { label: string; value: number }
}

export const defaultFormat = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 })
