import type { TraceEvent } from './types'

/** What a step is, for the filter and the bar colour. */
export type StepKind = 'model' | 'tool' | 'problem' | 'other'

const PROBLEMS = new Set(['tool_error', 'policy_denied', 'outcome_invalid', 'limit_exceeded', 'run_error'])

export function stepKind(event: TraceEvent): StepKind {
  if (PROBLEMS.has(event.event_type)) return 'problem'
  if (event.event_type === 'agent_turn') return 'model'
  if (event.event_type === 'tool_result') return 'tool'
  return 'other'
}

export interface Span {
  /** Both in ms from the start of the run. */
  start: number
  end: number
}

/** Steps are recorded when they end, so a step starts `duration_ms` before its timestamp. */
export function traceSpans(events: TraceEvent[]): { spans: Span[]; total: number } {
  if (!events.length) return { spans: [], total: 0 }
  const zero = Date.parse(events[0]!.timestamp) - (events[0]!.duration_ms ?? 0)
  const spans = events.map((e) => {
    const end = Math.max(0, Date.parse(e.timestamp) - zero)
    return { start: Math.max(0, end - (e.duration_ms ?? 0)), end }
  })
  return { spans, total: Math.max(...spans.map((s) => s.end)) }
}

/** Time spent in agent turns and in tools (failed and blocked calls included). */
export function timeByKind(events: TraceEvent[]): { model: number; tools: number } {
  let model = 0
  let tools = 0
  for (const e of events) {
    if (e.event_type === 'agent_turn') model += e.duration_ms ?? 0
    else if (e.tool) tools += e.duration_ms ?? 0
  }
  return { model, tools }
}

export function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`
}

/** "te:4" or "#te-4" -> 4 */
export function refSeq(ref: string): number | null {
  const match = /^#?te[:-](\d+)$/.exec(ref)
  return match ? Number(match[1]) : null
}
