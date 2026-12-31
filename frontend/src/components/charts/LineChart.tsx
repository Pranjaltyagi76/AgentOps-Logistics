import { ChartFrame } from './ChartFrame'
import { linePath } from './scale'
import type { ChartProps } from './types'

/** Change over an ordered x (time, versions). Unknown values are gaps. */
export function LineChart(props: ChartProps) {
  const { labels, series } = props
  const n = labels.length
  const x = (i: number, p: { left: number; width: number }) => p.left + (n < 2 ? p.width / 2 : 6 + (i * (p.width - 12)) / (n - 1))
  const topValue = Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)))
  return (
    <ChartFrame {...props} x={x} topValue={topValue} crosshair>
      {(plot) =>
        series.map((s) => {
          const points = labels.map((_, i) => {
            const v = s.values[i]
            return v === null || v === undefined ? null : { x: x(i, plot), y: plot.y(v) }
          })
          const last = points.findLastIndex((p) => p !== null)
          return (
            <g key={s.name} style={{ color: `var(--${s.color})` }}>
              {series.length === 1 && n > 1 && !points.includes(null) ? (
                <path d={`${linePath(points)}V${plot.top + plot.height}H${points[0]!.x}Z`} fill="currentColor" fillOpacity={0.1} />
              ) : null}
              <path d={linePath(points)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              {points.map((p, i) =>
                // The end, the hovered point, and points with no neighbour to draw a line to.
                p && (i === last || i === plot.active || (!points[i - 1] && !points[i + 1])) ? (
                  <circle key={i} cx={p.x} cy={p.y} r={4} fill="currentColor" strokeWidth={2} className="stroke-card" />
                ) : null,
              )}
            </g>
          )
        })
      }
    </ChartFrame>
  )
}
