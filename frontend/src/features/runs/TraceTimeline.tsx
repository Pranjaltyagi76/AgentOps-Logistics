import {
  Activity,
  AlertTriangle,
  Bot,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleStop,
  FileInput,
  Flag,
  Play,
  Search,
  ShieldAlert,
  Wrench,
  XOctagon,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'

import { JsonExpander } from '@/components/JsonExpander'
import { EmptyState } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { humanize } from '@/lib/format'
import { matchesQuery } from '@/lib/sort'
import { cn } from '@/lib/utils'

import { formatMs, refSeq, stepKind, timeByKind, traceSpans, type Span, type StepKind } from './traceModel'
import type { TraceEvent } from './types'

type Tone = 'neutral' | 'agent' | 'tool' | 'warn' | 'danger' | 'success'

const META: Record<string, { label: string; icon: LucideIcon; tone: Tone }> = {
  run_started: { label: 'Run started', icon: Play, tone: 'neutral' },
  agent_input: { label: 'Agent input', icon: FileInput, tone: 'neutral' },
  agent_turn: { label: 'Agent turn', icon: Bot, tone: 'agent' },
  tool_result: { label: 'Tool call', icon: Wrench, tone: 'tool' },
  tool_error: { label: 'Tool error', icon: AlertTriangle, tone: 'warn' },
  policy_denied: { label: 'Blocked by policy', icon: ShieldAlert, tone: 'danger' },
  outcome_submitted: { label: 'Outcome submitted', icon: Flag, tone: 'success' },
  outcome_invalid: { label: 'Invalid outcome', icon: AlertTriangle, tone: 'warn' },
  limit_exceeded: { label: 'Stopped', icon: CircleStop, tone: 'warn' },
  run_error: { label: 'Run error', icon: XOctagon, tone: 'danger' },
  run_finished: { label: 'Run finished', icon: Flag, tone: 'neutral' },
}

const TONE: Record<Tone, string> = {
  neutral: 'border-l-input',
  agent: 'border-l-chart-1',
  tool: 'border-l-chart-2',
  warn: 'border-l-warning',
  danger: 'border-l-danger',
  success: 'border-l-success',
}

type Obj = Record<string, unknown>
const asObj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})

function Evidence({ ids }: { ids: string[] }) {
  if (!ids.length) return null
  return (
    <div className="mt-2 flex flex-wrap gap-1">
      {ids.map((id) => (
        <code key={id} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{id}</code>
      ))}
    </div>
  )
}

function Args({ value }: { value: unknown }) {
  const entries = Object.entries(asObj(value))
  if (!entries.length) return <span className="text-muted-foreground">(no arguments)</span>
  return (
    <span className="font-mono text-xs">
      {entries.map(([k, v], i) => (
        <span key={k}>
          {i ? ', ' : ''}
          {k}=<span className="text-foreground">{typeof v === 'string' ? `"${v}"` : JSON.stringify(v)}</span>
        </span>
      ))}
    </span>
  )
}

function Body({ event }: { event: TraceEvent }) {
  const input = asObj(event.input)
  const output = asObj(event.output)
  const error = event.error ?? {}
  switch (event.event_type) {
    case 'run_started': {
      const scenario = asObj(output.scenario)
      const agent = asObj(output.agent)
      return (
        <p className="text-sm">
          <span className="font-mono">{String(agent.name)} v{String(agent.version)}</span> on{' '}
          <span className="font-mono">{String(scenario.key)} v{String(scenario.version)}</span>
        </p>
      )
    }
    case 'agent_input':
      return (
        <>
          <p className="text-sm">“{String(input.customer_message ?? '')}”</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Context {JSON.stringify(input.visible_context)} · now {String(input.now)} ·{' '}
            {Array.isArray(input.tools) ? input.tools.length : 0} tools ·{' '}
            {Array.isArray(input.root_cause_labels) ? input.root_cause_labels.length : 0} root-cause labels
          </p>
          <JsonExpander value={event.input} label="Exactly what the agent received" />
        </>
      )
    case 'agent_turn': {
      const calls = Array.isArray(output.tool_calls) ? (output.tool_calls as Obj[]) : []
      return (
        <>
          {output.text ? <p className="text-sm whitespace-pre-wrap">{String(output.text)}</p> : null}
          <ul className="flex flex-col gap-0.5 text-sm">
            {calls.map((call, i) => (
              <li key={i}>
                <span className="text-muted-foreground">→ </span>
                <span className="font-mono">{String(call.name)}</span>
                {call.name === 'submit_outcome' ? null : <> (<Args value={call.arguments} />)</>}
              </li>
            ))}
          </ul>
          {output.model_id || event.usage ? (
            <p className="text-xs text-muted-foreground">
              {output.model_id ? <span className="font-mono">{String(output.model_id)}</span> : null}
              {event.usage ? (
                <>
                  {output.model_id ? ' · ' : ''}
                  {String(event.usage.input_tokens ?? '?')} in / {String(event.usage.output_tokens ?? '?')} out tokens
                </>
              ) : null}
            </p>
          ) : null}
        </>
      )
    }
    case 'tool_result':
    case 'tool_error':
    case 'policy_denied':
      return (
        <>
          <p className="text-sm">
            <span className="font-mono font-medium">{event.tool}</span> (<Args value={input.arguments} />)
          </p>
          {event.event_type !== 'tool_result' ? (
            <p className="mt-1 text-sm">
              <Badge variant={event.event_type === 'policy_denied' ? 'destructive' : 'outline'} className="mr-1.5">
                {String(error.code)}
              </Badge>
              {String(error.message ?? '')}
              {asObj(error.details).rule_id ? (
                <span className="ml-1 font-mono text-xs text-muted-foreground">({String(asObj(error.details).rule_id)})</span>
              ) : null}
            </p>
          ) : null}
          {Number(input.simulated_latency_ms) > 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">Simulated latency {String(input.simulated_latency_ms)} ms</p>
          ) : null}
          <Evidence ids={event.evidence_ids} />
          <JsonExpander value={event.event_type === 'tool_result' ? event.output : event.error} label="Result" />
        </>
      )
    case 'outcome_submitted':
      return (
        <>
          <p className="text-sm">
            Root cause <span className="font-mono">{String(output.root_cause)}</span> · escalation{' '}
            {output.escalation ? 'yes' : 'no'}
          </p>
          <Evidence ids={event.evidence_ids} />
        </>
      )
    case 'outcome_invalid':
      return (
        <ul className="list-disc pl-4 text-sm">
          {(Array.isArray(error.problems) ? error.problems : []).map((p, i) => <li key={i}>{String(p)}</li>)}
        </ul>
      )
    case 'limit_exceeded':
      return <p className="text-sm">Reason: <span className="font-medium">{humanize(String(output.reason))}</span></p>
    case 'run_error':
      return <p className="text-sm"><span className="font-mono">{String(error.code)}</span> {String(error.message ?? '')}</p>
    case 'run_finished':
      return (
        <p className="text-sm">
          Status <span className="font-medium">{humanize(String(output.status))}</span>
          {output.stop_reason ? ` · stop reason ${humanize(String(output.stop_reason))}` : ''}
        </p>
      )
    default:
      return <JsonExpander value={{ input: event.input, output: event.output, error: event.error }} />
  }
}

/** One line that says what happened, for the collapsed row. */
function preview(event: TraceEvent): string {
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

const KINDS: { kind: StepKind; label: string; bar: string }[] = [
  { kind: 'model', label: 'Agent turns', bar: 'bg-chart-1' },
  { kind: 'tool', label: 'Tool calls', bar: 'bg-chart-2' },
  { kind: 'problem', label: 'Problems', bar: 'bg-danger' },
]
const BAR: Record<StepKind, string> = { model: 'bg-chart-1', tool: 'bg-chart-2', problem: 'bg-danger', other: 'bg-muted-foreground' }

function Row({ event, span, total, open, target, onToggle }: {
  event: TraceEvent
  span: Span
  total: number
  open: boolean
  target: boolean
  onToggle: () => void
}) {
  const meta = META[event.event_type] ?? { label: humanize(event.event_type), icon: Flag, tone: 'neutral' as Tone }
  const Icon = meta.icon
  const percent = (ms: number) => (total ? (ms / total) * 100 : 0)
  const duration = event.duration_ms !== null ? formatMs(event.duration_ms) : null
  return (
    <li id={`te-${event.seq}`} className={cn('scroll-mt-20 border-b border-l-4 last:border-b-0', TONE[meta.tone], target && 'bg-info/8')}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left outline-none hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-inset lg:grid-cols-[auto_minmax(0,1fr)_minmax(8rem,16rem)_4.5rem]"
      >
        <span className="flex items-center gap-2 text-muted-foreground">
          <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} aria-hidden />
          <code className="w-10 text-xs">{event.ref}</code>
          <Icon className={cn('size-4', meta.tone === 'danger' && 'text-danger', meta.tone === 'warn' && 'text-warning', meta.tone === 'success' && 'text-success')} aria-hidden />
        </span>
        <span className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2">
          <span className="shrink-0 text-sm font-medium">
            {event.tool ? <span className="font-mono">{event.tool}</span> : meta.label}
          </span>
          {event.tool && stepKind(event) === 'problem' ? (
            <span className={cn('shrink-0 text-xs font-medium', meta.tone === 'danger' ? 'text-danger' : 'text-warning')}>{meta.label}</span>
          ) : null}
          {open ? null : <span className="truncate text-xs text-muted-foreground">{preview(event)}</span>}
        </span>
        <span className="relative hidden h-4 rounded-sm bg-muted/50 lg:block" aria-hidden>
          <span
            className={cn('absolute inset-y-0.5 min-w-[3px] rounded-[2px]', BAR[stepKind(event)])}
            // Kept inside the track even when the step ends the run.
            style={{ left: `min(${percent(span.start)}%, calc(100% - 3px))`, width: `${percent(span.end - span.start)}%` }}
          />
        </span>
        <span className="text-right text-xs text-muted-foreground tabular-nums" title={`Recorded ${formatMs(span.end)} after the start`}>
          {duration ?? `+${formatMs(span.end)}`}
        </span>
      </button>
      {open ? (
        <div className="px-3 pt-1 pb-4 sm:pl-[5.75rem]">
          <p className="mb-2 text-xs text-muted-foreground">
            {event.node ? `${humanize(event.node)} step · ` : ''}recorded {formatMs(span.end)} after the start
            {duration ? `, took ${duration}` : ''}
          </p>
          <Body event={event} />
        </div>
      ) : null}
    </li>
  )
}

/**
 * Every recorded step on one time axis. Problems start open; a link such as #te-4 opens that step
 * and scrolls to it, also when a filter would hide it.
 */
export function TraceTimeline({ events }: { events: TraceEvent[] }) {
  const { hash, key: visit } = useLocation()
  const target = refSeq(hash)
  const [kind, setKind] = useState<StepKind | null>(null)
  const [text, setText] = useState('')
  const [toggled, setToggled] = useState<Record<number, boolean>>({})
  const found = target !== null && events.some((e) => e.seq === target)

  // `visit` changes on every click, so following the same link again opens the step again.
  const [opened, setOpened] = useState<string | null>(null)
  if (found && opened !== visit) {
    setOpened(visit)
    setToggled((now) => ({ ...now, [target]: true }))
  }
  useEffect(() => {
    if (found) document.getElementById(`te-${target}`)?.scrollIntoView?.({ block: 'center' })
  }, [found, target, visit])

  if (!events.length) return <EmptyState icon={Activity} title="No steps yet">Steps appear here as the agent works.</EmptyState>

  const { spans, total } = traceSpans(events)
  const time = timeByKind(events)
  const q = text.trim()
  const rows = events
    .map((event, i) => ({ event, span: spans[i]! }))
    .filter(({ event }) =>
      event.seq === target ||
      ((kind === null || stepKind(event) === kind) &&
        (!q || matchesQuery(`${event.ref} ${META[event.event_type]?.label ?? event.event_type} ${JSON.stringify([event.tool, event.input, event.output, event.error, event.evidence_ids])}`, q))))
  const isOpen = (e: TraceEvent) => toggled[e.seq] ?? stepKind(e) === 'problem'
  const allOpen = rows.every(({ event }) => isOpen(event))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Show steps" className="flex flex-wrap gap-1.5">
          <Button size="sm" variant={kind === null ? 'secondary' : 'ghost'} aria-pressed={kind === null} onClick={() => setKind(null)}>
            All {events.length}
          </Button>
          {KINDS.map((k) => {
            const count = events.filter((e) => stepKind(e) === k.kind).length
            return (
              <Button key={k.kind} size="sm" variant={kind === k.kind ? 'secondary' : 'ghost'} aria-pressed={kind === k.kind} disabled={!count} onClick={() => setKind(k.kind)}>
                <span className={cn('size-2.5 rounded-[3px]', k.bar)} aria-hidden /> {k.label} {count}
              </Button>
            )
          })}
        </div>
        <div className="relative w-full sm:ml-auto sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label="Search steps" placeholder="Search steps" className="pl-8" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <Button size="sm" variant="ghost" disabled={!rows.length} onClick={() => setToggled(Object.fromEntries(events.map((e) => [e.seq, !allOpen])))}>
          {allOpen ? <ChevronsDownUp aria-hidden /> : <ChevronsUpDown aria-hidden />} {allOpen ? 'Collapse all' : 'Expand all'}
        </Button>
      </div>
      <div className="overflow-hidden rounded-xl border bg-card shadow-card">
        {rows.length ? (
          <ol aria-label="Trace timeline">
            {rows.map(({ event, span }) => (
              <Row
                key={event.seq}
                event={event}
                span={span}
                total={total}
                target={event.seq === target}
                open={isOpen(event)}
                onToggle={() => setToggled((now) => ({ ...now, [event.seq]: !isOpen(event) }))}
              />
            ))}
          </ol>
        ) : (
          <EmptyState title="No steps match" action={<Button size="sm" variant="outline" onClick={() => { setKind(null); setText('') }}>Show all steps</Button>} />
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {formatMs(total)} from first to last step: {formatMs(time.model)} in agent turns, {formatMs(time.tools)} in tools, the rest is platform overhead.
        {' '}Only observable steps are recorded, never hidden reasoning.
      </p>
    </div>
  )
}
