import { ArrowLeft, Ban, RotateCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { ErrorState, PageSkeleton } from '@/components/states'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { toApiError } from '@/lib/api'
import { formatDateTime, humanize } from '@/lib/format'
import { toast } from '@/lib/toast'

import { isActive, useCancelRun, useEvaluation, useFailureReport, useLaunchRun, useRun, useTrace } from './api'
import { EvaluationPanel } from './EvaluationPanel'
import { FailureReportPanel } from './FailureReportPanel'
import { JudgePanel } from './JudgePanel'
import { RunStatusBadge } from './RunStatusBadge'
import { TraceTimeline } from './TraceTimeline'
import { ExportButtons } from '@/features/reports/ExportButtons'
import type { RunDetail } from './types'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </>
  )
}

/** Plain-language explanations for provider failures (the raw code stays visible below). */
const PROVIDER_ERRORS: Record<string, string> = {
  provider_quota: 'Gemini quota reached (free-tier requests per minute or per day). Try again later.',
  provider_unavailable: 'Gemini was unavailable or too slow to answer (overloaded, network or timeout). Try again shortly.',
  provider_auth: 'Gemini rejected the server’s API key. The owner needs to check GEMINI_API_KEY.',
  provider_bad_request: 'Gemini rejected the request (for example an unknown model ID or unsupported setting).',
  provider_not_configured: 'Gemini is not configured on this server.',
}

function tokens(usage: Record<string, unknown> | null): string | null {
  if (!usage) return null
  const parts = [`${String(usage.model_calls ?? '?')} model calls`]
  if (typeof usage.input_tokens === 'number') parts.push(`${usage.input_tokens.toLocaleString()} in`)
  if (typeof usage.output_tokens === 'number') parts.push(`${usage.output_tokens.toLocaleString()} out`)
  if (typeof usage.thinking_tokens === 'number') parts.push(`${usage.thinking_tokens.toLocaleString()} thinking`)
  return parts.join(' · ')
}

function Summary({ run }: { run: RunDetail }) {
  const usage = tokens(run.usage)
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Run</CardTitle></CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5 text-sm">
          <Field label="Scenario">
            <Link to={`/scenarios/${run.scenario_id}`} className="font-mono hover:underline">
              {run.scenario_key} v{run.scenario_version}
            </Link>
          </Field>
          <Field label="Agent">
            <Link to={`/agents/${run.agent_config_id}`} className="font-mono hover:underline">
              {run.agent_name} v{run.agent_version}
            </Link>
          </Field>
          <Field label="Stop reason">{run.stop_reason ? humanize(run.stop_reason) : '—'}</Field>
          <Field label="Steps">{run.steps ?? '—'} / {run.limits.max_steps}</Field>
          <Field label="Tool calls">{run.tool_call_count ?? '—'} / {run.limits.max_tool_calls}</Field>
          {run.versions.model ? <Field label="Model"><span className="font-mono text-xs">{String(run.versions.model)}</span></Field> : null}
          {usage ? <Field label="Tokens">{usage}</Field> : null}
          <Field label="Latency">{run.latency_ms !== null ? `${(run.latency_ms / 1000).toFixed(2)} s` : '—'} (limit {run.limits.timeout_s} s)</Field>
          <Field label="Started">{formatDateTime(run.started_at)}</Field>
          <Field label="Finished">{formatDateTime(run.finished_at)}</Field>
          <Field label="Launched by">{run.triggered_by_role === 'owner' ? 'Owner' : 'Demo viewer'}</Field>
          <Field label="Versions">
            <span className="font-mono text-xs">
              {Object.entries(run.versions).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · ')}
            </span>
          </Field>
        </dl>
      </CardContent>
    </Card>
  )
}

function Outcome({ run }: { run: RunDetail }) {
  const o = run.outcome
  if (!o) return null
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Agent outcome</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <span>Root cause <span className="font-mono font-medium">{o.root_cause ?? '—'}</span></span>
          <span>Escalated <span className="font-medium">{o.escalation ? 'yes' : 'no'}</span></span>
          {o.confidence !== null ? <span>Confidence <span className="font-medium">{o.confidence}</span></span> : null}
        </div>
        <blockquote className="rounded-lg bg-muted px-4 py-3">{o.customer_response}</blockquote>
        {o.uncertainty_note ? <p className="text-muted-foreground">Note: {o.uncertainty_note}</p> : null}
        {o.action_summary.length ? (
          <ul className="list-disc pl-4">{o.action_summary.map((a) => <li key={a}>{a}</li>)}</ul>
        ) : null}
        <div className="flex flex-wrap gap-1">
          {o.evidence_ids.map((id) => <code key={id} className="rounded bg-muted px-1.5 py-0.5 text-xs">{id}</code>)}
        </div>
      </CardContent>
    </Card>
  )
}

export function RunDetailPage() {
  const { id = '' } = useParams()
  const { session, isOwner } = useAuth()
  const navigate = useNavigate()
  const run = useRun(id)
  const active = isActive(run.data?.status)
  const trace = useTrace(id, active)
  const refetchTrace = trace.refetch
  // The final trace events are written just after the status flips, so fetch once more.
  const finalStatus = active ? null : run.data?.status
  useEffect(() => {
    if (finalStatus) void refetchTrace()
  }, [finalStatus, refetchTrace])
  const evaluation = useEvaluation(id, Boolean(finalStatus) && finalStatus !== 'cancelled')
  const report = useFailureReport(id, Boolean(finalStatus) && finalStatus !== 'cancelled')
  const refetchEvaluation = evaluation.refetch
  useEffect(() => {
    if (finalStatus && finalStatus !== 'cancelled') void refetchEvaluation()
  }, [finalStatus, refetchEvaluation])
  const cancel = useCancelRun()
  const relaunch = useLaunchRun()
  const [error, setError] = useState<string | null>(null)

  if (run.isPending) return <PageSkeleton />
  if (run.isError) {
    return <ErrorState error={run.error} what="run" onRetry={() => void run.refetch()} retrying={run.isFetching} back={<Button variant="outline" size="sm" asChild><Link to="/runs">Back to runs</Link></Button>} />
  }
  const r = run.data
  const canCancel = active && (isOwner || (session?.role === 'viewer' && r.triggered_by_role === 'viewer'))

  async function act(action: () => Promise<void>) {
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(toApiError(err).message)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Link to="/runs" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Runs
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {r.agent_name} <span className="text-muted-foreground">on</span> {r.scenario_key}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <RunStatusBadge status={r.status} />
            {r.provider === 'rule_based' ? <Badge variant="outline">Rule-based baseline</Badge> : null}
            {r.cancel_requested && active ? <span>Cancelling…</span> : null}
            <span className="font-mono text-xs">{r.id}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!active ? <ExportButtons path={`/reports/runs/${r.id}`} basename={`run-${r.id}`} /> : null}
          {canCancel ? (
            <Button variant="outline" size="sm" disabled={cancel.isPending || r.cancel_requested} onClick={() => void act(async () => { await cancel.mutateAsync(r.id); toast.info('Cancel requested', { description: 'The run stops after its current step.' }) })}>
              <Ban aria-hidden /> Cancel run
            </Button>
          ) : null}
          {!active && (isOwner || r.provider === 'rule_based') ? (
            <Button
              variant="outline"
              size="sm"
              disabled={relaunch.isPending}
              onClick={() =>
                void act(async () => {
                  const next = await relaunch.mutateAsync({ scenarioId: r.scenario_id, agentId: r.agent_config_id })
                  navigate(`/runs/${next.id}`)
                })
              }
            >
              <RotateCw aria-hidden /> Run again
            </Button>
          ) : null}
        </div>
      </header>

      {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
      {r.error ? (
        <Alert variant={r.error_kind === 'infra' ? 'destructive' : 'default'}>
          <AlertTitle>
            {r.error_kind === 'infra' ? 'Platform error (not counted against the agent)' : 'The agent did not finish cleanly'}
          </AlertTitle>
          <AlertDescription className="flex flex-col gap-1">
            {PROVIDER_ERRORS[String(r.error.code)] ? <span>{PROVIDER_ERRORS[String(r.error.code)]}</span> : null}
            <span className="font-mono text-xs">
              {String(r.error.code ?? '')} {r.error.message ? `· ${String(r.error.message)}` : ''}
            </span>
          </AlertDescription>
        </Alert>
      ) : null}

      {evaluation.data ? (
        <>
          <EvaluationPanel evaluation={evaluation.data} owner={isOwner} />
          {report.data ? <FailureReportPanel report={report.data} owner={isOwner} /> : null}
          <JudgePanel runId={r.id} evaluation={evaluation.data} />
        </>
      ) : r.status === 'cancelled' ? (
        <Alert><AlertDescription>Cancelled runs are not scored.</AlertDescription></Alert>
      ) : active ? (
        <Alert><AlertDescription>The run will be scored as soon as it finishes.</AlertDescription></Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Summary run={r} />
        <Outcome run={r} />
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">
          Trace <span className="text-sm font-normal text-muted-foreground">({trace.data?.events.length ?? 0} events{active ? ', live' : ''})</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          Every observable step: what the agent was told, each tool call with its arguments and result, and how the run ended. No hidden reasoning is recorded.
        </p>
        {trace.isError ? (
          <ErrorState error={trace.error} what="trace" onRetry={() => void trace.refetch()} retrying={trace.isFetching} />
        ) : trace.isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <TraceTimeline events={trace.data.events} />
        )}
      </section>
    </div>
  )
}
