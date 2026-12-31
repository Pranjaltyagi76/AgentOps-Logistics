/** Clean axis steps from 0 to at least `max`: 1, 2 or 5 times a power of ten. */
export function niceTicks(max: number, { count = 4, integer = false } = {}): number[] {
  if (!(max > 0)) return [0, 1]
  const rough = max / count
  const power = 10 ** Math.floor(Math.log10(rough))
  const factor = [1, 2, 5, 10].find((f) => f * power >= rough * 0.999) ?? 10
  const step = integer ? Math.max(1, Math.round(factor * power)) : factor * power
  const ticks = [0]
  // Rounding keeps 0.1 + 0.2 from becoming a label.
  while (ticks.at(-1)! < max - step * 1e-6) ticks.push(Number((ticks.length * step).toPrecision(12)))
  return ticks
}

/** Every nth label, so labels of `labelWidth` px do not touch when `count` share `width` px. */
export function labelEvery(count: number, width: number, labelWidth: number): number {
  return Math.max(1, Math.ceil((count * labelWidth) / Math.max(1, width)))
}

/** SVG path of a column with a 4px rounded top (or square, for the lower parts of a stack). */
export function columnPath(x: number, y: number, width: number, height: number, rounded: boolean): string {
  const r = rounded ? Math.min(4, width / 2, height) : 0
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`
}

/** Line through the known points; an unknown value leaves a gap instead of a made-up segment. */
export function linePath(points: ({ x: number; y: number } | null)[]): string {
  let pen = false
  let path = ''
  for (const p of points) {
    if (p) path += `${pen ? 'L' : 'M'}${p.x},${p.y}`
    pen = p !== null
  }
  return path
}
