import { ChartFrame } from './ChartFrame'
import { columnPath } from './scale'
import type { ChartProps } from './types'

const GAP = 2
const MAX_WIDTH = 24

/** Columns per category: `stacked` for parts of a whole, otherwise side by side. */
export function ColumnChart({ stacked = false, ...props }: ChartProps & { stacked?: boolean }) {
  const { labels, series } = props
  const n = Math.max(1, labels.length)
  const x = (i: number, p: { left: number; width: number }) => p.left + ((i + 0.5) * p.width) / n
  const total = (i: number) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0)
  const topValue = stacked
    ? Math.max(0, ...labels.map((_, i) => total(i)))
    : Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)))
  return (
    <ChartFrame {...props} x={x} topValue={topValue} crosshair={false}>
      {(plot) => {
        const lanes = stacked ? 1 : Math.max(1, series.length)
        const slot = plot.width / n
        const width = Math.max(2, Math.min(MAX_WIDTH, (slot * 0.7 - GAP * (lanes - 1)) / lanes))
        const base = plot.top + plot.height
        return labels.map((label, i) => {
          const start = x(i, plot) - (width * lanes + GAP * (lanes - 1)) / 2
          const topSeries = series.findLastIndex((s) => (s.values[i] ?? 0) > 0)
          let sum = 0
          return (
            <g key={`${i}-${label}`} opacity={plot.active === null || plot.active === i ? 1 : 0.55}>
              {series.map((s, k) => {
                const value = s.values[i] ?? 0
                if (value <= 0) return null
                const bottom = stacked ? plot.y(sum) - (sum > 0 ? GAP : 0) : base
                if (stacked) sum += value
                const y = plot.y(stacked ? sum : value)
                return (
                  <path
                    key={s.name}
                    d={columnPath(stacked ? start : start + k * (width + GAP), y, width, Math.max(1, bottom - y), !stacked || k === topSeries)}
                    fill={`var(--${s.color})`}
                  />
                )
              })}
            </g>
          )
        })
      }}
    </ChartFrame>
  )
}
