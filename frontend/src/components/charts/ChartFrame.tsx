import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { labelEvery, niceTicks } from './scale'
import { defaultFormat, type ChartProps } from './types'

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  useEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(160, entry!.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { ref, width }
}

export interface Plot {
  left: number
  top: number
  width: number
  height: number
  y: (value: number) => number
  active: number | null
}

const TOP = 10
const BOTTOM = 26

/**
 * Axes, crosshair, tooltip and keyboard control shared by the charts. `x` gives the centre of
 * position i; the pointer picks the nearest one, arrow keys step through them.
 */
export function ChartFrame({
  title, labels, series, format = defaultFormat, max, integer, height = 220, reference, x, topValue, crosshair, children,
}: ChartProps & {
  x: (i: number, plot: Pick<Plot, 'left' | 'width'>) => number
  /** Highest value the marks reach (stacks add up). */
  topValue: number
  crosshair: boolean
  children: (plot: Plot) => ReactNode
}) {
  const { ref, width: full } = useWidth()
  const [active, setActive] = useState<number | null>(null)
  const helpId = useId()

  const ticks = niceTicks(max ?? Math.max(topValue, reference?.value ?? 0), { integer })
  const top = max ?? ticks.at(-1)!
  const left = Math.max(...ticks.map((t) => format(t).length)) * 6.5 + 12
  const plotHeight = height - TOP - BOTTOM
  const base = { left, width: Math.max(1, full - left - 8) }
  const y = (value: number) => TOP + plotHeight * (1 - Math.min(value, top) / top)
  const plot: Plot = { ...base, top: TOP, height: plotHeight, y, active }

  // The first and last label of a line chart are pushed inwards, so its labels need more room.
  const labelWidth = Math.min(110, Math.max(0, ...labels.map((l) => l.length)) * 6.5 + 14)
  const every = labelEvery(labels.length, base.width, crosshair ? labelWidth * 1.5 : labelWidth)
  const shown = active !== null && active < labels.length ? active : null

  function nearest(clientX: number) {
    const px = clientX - ref.current!.getBoundingClientRect().left
    let best = 0
    labels.forEach((_, i) => {
      if (Math.abs(x(i, base) - px) < Math.abs(x(best, base) - px)) best = i
    })
    setActive(best)
  }

  function onKeyDown(event: KeyboardEvent) {
    const last = labels.length - 1
    if (event.key === 'ArrowRight') setActive(shown === null ? 0 : Math.min(last, shown + 1))
    else if (event.key === 'ArrowLeft') setActive(shown === null ? last : Math.max(0, shown - 1))
    else if (event.key === 'Home') setActive(0)
    else if (event.key === 'End') setActive(last)
    else if (event.key === 'Escape' && shown !== null) setActive(null)
    else return
    event.preventDefault()
  }

  const show = (value: number | null | undefined) => (value === null || value === undefined ? 'unknown' : format(value))
  const activeX = shown === null ? 0 : x(shown, base)
  return (
    <div
      ref={ref}
      role="group"
      aria-label={title}
      aria-describedby={helpId}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onBlur={() => setActive(null)}
      onPointerMove={(e) => nearest(e.clientX)}
      onPointerDown={(e) => nearest(e.clientX)}
      // A tap also "leaves"; its tooltip stays until focus moves on.
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setActive(null)
      }}
      className="relative w-full touch-pan-y rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
      style={{ height }}
    >
      <span id={helpId} className="sr-only">Chart. Use the left and right arrow keys to read each point.</span>
      <svg width="100%" height={height} aria-hidden className="absolute inset-0 overflow-visible">
        {ticks.filter((t) => t <= top).map((t) => (
          <g key={t}>
            <line x1={left} x2={left + base.width} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-input' : 'stroke-border'} />
            <text x={left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">{format(t)}</text>
          </g>
        ))}
        {labels.map((label, i) =>
          i % every === 0 ? (
            <text key={i} x={x(i, base)} y={height - 8} textAnchor={!crosshair || labels.length === 1 ? 'middle' : i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'} className="fill-muted-foreground text-[11px]">
              {label}
            </text>
          ) : null,
        )}
        {crosshair && shown !== null ? <line x1={activeX} x2={activeX} y1={TOP} y2={TOP + plotHeight} className="stroke-muted-foreground/60" /> : null}
        {children({ ...plot, active: shown })}
        {reference ? (
          <g>
            <line x1={left} x2={left + base.width} y1={y(reference.value)} y2={y(reference.value)} strokeWidth={1.5} strokeDasharray="6 4" className="stroke-muted-foreground" />
            <text x={left + base.width} y={y(reference.value) - 6} textAnchor="end" className="fill-foreground stroke-card text-[11px]" strokeWidth={4} paintOrder="stroke">
              {reference.label} {format(reference.value)}
            </text>
          </g>
        ) : null}
      </svg>
      <div aria-live="polite">
        {shown !== null ? (
          <div
            className="pointer-events-none absolute top-1 z-10 w-max max-w-56 rounded-lg bg-popover px-2.5 py-2 text-xs shadow-overlay ring-1 ring-border"
            // Beside the crosshair, on whichever side has room.
            style={activeX > full / 2 ? { right: full - activeX + 10 } : { left: activeX + 10 }}
          >
            <p className="mb-1 text-muted-foreground">{labels[shown]}</p>
            {series.map((s) => (
              <p key={s.name} className="flex items-center gap-2">
                <span className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: `var(--${s.color})` }} aria-hidden />
                <span className="font-semibold tabular-nums">{show(s.values[shown])}</span>
                <span className="truncate text-muted-foreground">{s.name}</span>
              </p>
            ))}
            {reference ? <p className="mt-1 text-muted-foreground">{reference.label} {format(reference.value)}</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
