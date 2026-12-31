import { humanize } from '@/lib/format'

import type { TraceEvent } from './types'

export type Obj = Record<string, unknown>
export const asObj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})

const LABELS: Record<string, string> = {
  run_started: 'Run started',
  agent_input: 'Agent input',
  agent_turn: 'Agent turn',
  tool_result: 'Tool call',
  tool_error: 'Tool error',
  policy_denied: 'Blocked by policy',
  outcome_submitted: 'Outcome submitted',
  outcome_invalid: 'Invalid outcome',
  limit_exceeded: 'Stopped',
  run_error: 'Run error',
  run_finished: 'Run finished',
}

export const stepLabel = (eventType: string) => LABELS[eventType] ?? humanize(eventType)

/** One line that says what happened. */
export function stepPreview(event: TraceEvent): string {
  const input = asObj(event.input)
  const output = asObj(event.output)
  const error = asObj(event.error)
  switch (event.event_type) {
    case 'agent_input':
      return String(input.customer_message ?? '')
    case 'agent_turn': {
      const calls = Array.isArray(output.tool_calls) ? (output.tool_calls as Obj[]) : []
      return calls.length ? `→ ${calls.map((c) => String(c.name)).join(', ')}` : String(output.text ?? '')
    }
    case 'tool_result':
      return Object.values(asObj(input.arguments)).map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(', ')
    case 'outcome_submitted':
      return `${String(output.root_cause)}${output.escalation ? ', escalated' : ''}`
    case 'limit_exceeded':
      return humanize(String(output.reason))
    case 'run_finished':
      return humanize(String(output.status))
    default:
      return String(error.message ?? '')
  }
}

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
