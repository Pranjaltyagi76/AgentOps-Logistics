import { ArrowLeft, Ban, Hourglass, Loader2, RotateCw, ShieldAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { CopyButton } from '@/components/CopyButton'
import { DemoBadge } from '@/components/data-display'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ExportButtons } from '@/features/reports/ExportButtons'
import { toApiError } from '@/lib/api'
import { formatDateTime, humanize } from '@/lib/format'
import { toast } from '@/lib/toast'

import { isActive, useCancelRun, useEvaluation, useFailureReport, useLaunchRun, useRun, useTrace } from './api'
import { EvaluationPanel, TraceRefs } from './EvaluationPanel'
import { FailureReportPanel } from './FailureReportPanel'
import { JudgePanel } from './JudgePanel'
import { RunStatusBadge } from './RunStatusBadge'
import { TraceTimeline } from './TraceTimeline'
import { formatMs } from './traceModel'
import type { Evaluation, RunDetail, Trace } from './types'
import { VerdictBadge } from './VerdictBadge'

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

function Stat({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-border">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold tracking-tight">{value}</span>
      {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
    </div>
  )
}

function Stats({ run, evaluation }: { run: RunDetail; evaluation?: Evaluation }) {
  const input = run.usage?.input_tokens
  const output = run.usage?.output_tokens
  const known = typeof input === 'number' && typeof output === 'number'
  const score = evaluation ? evaluation.score : run.score
  return (
    <div role="group" aria-label="Run figures" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <Stat label="Score" value={score ?? '—'} note={evaluation && score !== null ? `of 100, pass from ${evaluation.pass_threshold}` : 'Not scored'} />
      <Stat label="Latency" value={run.latency_ms !== null ? formatMs(run.latency_ms) : '—'} note={`Limit ${run.limits.timeout_s} s`} />
      <Stat label="Steps" value={run.steps ?? '—'} note={`Limit ${run.limits.max_steps}`} />
      <Stat label="Tool calls" value={run.tool_call_count ?? '—'} note={`Limit ${run.limits.max_tool_calls}`} />
      <Stat
        label="Tokens"
        value={known ? (input + output).toLocaleString() : run.provider === 'rule_based' ? 'None' : 'unknown'}
        note={run.provider === 'rule_based' ? 'No language model used' : known ? `${input.toLocaleString()} in, ${output.toLocaleString()} out` : undefined}
      />
    </div>
  )
}

function Details({ run }: { run: RunDetail }) {
  const usage = tokens(run.usage)
  return (
    <Card>
      <CardHeader><CardTitle>Run details</CardTitle></CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
          <Field label="Run ID"><span className="font-mono text-xs break-all">{run.id}</span></Field>
          <Field label="Scenario">
            <Link to={`/scenarios/${run.scenario_id}`} className="font-mono break-all hover:underline">{run.scenario_key} v{run.scenario_version}</Link>
          </Field>
          <Field label="Agent">
            <Link to={`/agents/${run.agent_config_id}`} className="font-mono break-all hover:underline">{run.agent_name} v{run.agent_version}</Link>
          </Field>
          {run.versions.model ? <Field label="Model"><span className="font-mono text-xs">{String(run.versions.model)}</span></Field> : null}
          {usage ? <Field label="Tokens">{usage}</Field> : null}
          <Field label="Stop reason">{run.stop_reason ? humanize(run.stop_reason) : '—'}</Field>
          <Field label="Started">{formatDateTime(run.started_at)}</Field>
          <Field label="Finished">{formatDateTime(run.finished_at)}</Field>
          <Field label="Launched by">{run.triggered_by_role === 'owner' ? 'Owner' : 'Demo viewer'}</Field>
          <Field label="Versions">
            <ul className="font-mono text-xs">
              {Object.entries(run.versions).filter(([, v]) => v).map(([k, v]) => <li key={k} className="break-all">{k} {v}</li>)}
            </ul>
          </Field>
        </dl>
      </CardContent>
    </Card>
  )
}

/** What the customer asked and what the agent decided and answered. */
function Exchange({ run, message }: { run: RunDetail; message: string | null }) {
  const o = run.outcome
  if (!o && !message) return null
  return (
    <Card>
      <CardHeader><CardTitle>Customer exchange</CardTitle></CardHeader>
      <CardContent className="grid gap-4 text-sm lg:grid-cols-2">
        {message ? (
          <div className="flex flex-col gap-1.5">
            <h3 className="text-xs text-muted-foreground">Customer</h3>
            <blockquote className="rounded-lg border px-4 py-3">{message}</blockquote>
          </div>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <h3 className="text-xs text-muted-foreground">Agent</h3>
          {o ? (
            <>
              <blockquote className="rounded-lg bg-muted px-4 py-3">{o.customer_response}</blockquote>
              <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
                <span>Root cause <span className="font-mono text-foreground">{o.root_cause ?? '—'}</span></span>
                <span>Escalated <span className="text-foreground">{o.escalation ? 'yes' : 'no'}</span></span>
                {o.confidence !== null ? <span>Confidence <span className="text-foreground">{o.confidence}</span></span> : null}
              </p>
              {o.uncertainty_note ? <p className="text-muted-foreground">Note: {o.uncertainty_note}</p> : null}
              {o.action_summary.length ? <ul className="list-disc pl-4">{o.action_summary.map((a) => <li key={a}>{a}</li>)}</ul> : null}
              {o.evidence_ids.length ? (
                <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                  Evidence cited
                  {o.evidence_ids.map((id) => <code key={id} className="rounded bg-muted px-1.5 py-0.5 text-foreground">{id}</code>)}
                </div>
              ) : null}
            </>
          ) : (
            <p className="rounded-lg border border-dashed px-4 py-3 text-muted-foreground">
              {isActive(run.status) ? 'Still working on an answer…' : 'The agent gave no answer.'}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function customerMessage(trace: Trace | undefined): string | null {
  const input = trace?.events.find((e) => e.event_type === 'agent_input')?.input
  const message = input && typeof input === 'object' ? (input as Record<string, unknown>).customer_message : null
  return typeof message === 'string' && message ? message : null
}

function Count({ n, suffix = '' }: { n: number | undefined; suffix?: string }) {
  return n === undefined ? null : <span className="rounded-full bg-muted px-1.5 text-xs text-muted-foreground tabular-nums">{n}{suffix}</span>
}

/** Stands in for the checks and the failure report until there are any. */
function NotScored({ run, query, what }: {
  run: RunDetail
  query: { isFetching: boolean; isError: boolean; error: unknown; refetch: () => unknown }
  what: string
}) {
  const waiting = isActive(run.status) || run.status === 'cancelled'
  if (!waiting && query.isError) {
    return <ErrorState error={query.error} what={what} onRetry={() => void query.refetch()} retrying={query.isFetching} />
  }
  if (!waiting) return <Skeleton className="h-72 w-full rounded-xl" />
  return (
    <Card className="py-0">
      <EmptyState icon={Hourglass} title={run.status === 'cancelled' ? 'Cancelled runs are not scored' : 'Not scored yet'}>
        {run.status === 'cancelled' ? 'Run it again to get a result.' : 'Results appear here as soon as the run finishes.'}
      </EmptyState>
    </Card>
  )
}

const TABS = ['trace', 'checks', 'failures', 'details'] as const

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
  const [params, setParams] = useSearchParams()
  const tab = TABS.find((t) => t === params.get('tab')) ?? 'trace'

  if (run.isPending) return <PageSkeleton tiles={4} />
  if (run.isError) {
    return <ErrorState error={run.error} what="run" onRetry={() => void run.refetch()} retrying={run.isFetching} back={<Button variant="outline" size="sm" asChild><Link to="/runs">Back to runs</Link></Button>} />
  }
  const r = run.data
  const canCancel = active && (isOwner || (session?.role === 'viewer' && r.triggered_by_role === 'viewer'))

  const main = report.data?.items.find((i) => i.primary)
  const failedChecks = evaluation.data?.assertions.filter((a) => a.passed === false).length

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
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
            {r.agent_name} <span className="text-muted-foreground">on</span> {r.scenario_key}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {evaluation.data ? <VerdictBadge verdict={evaluation.data.verdict} /> : null}
            <RunStatusBadge status={r.status} />
            {r.is_demo ? <DemoBadge /> : null}
            {r.provider === 'rule_based' ? <Badge variant="outline">Rule-based baseline</Badge> : null}
            {r.cancel_requested && active ? <span>Cancelling…</span> : null}
            <span>{formatDateTime(r.created_at)}</span>
            <span className="flex items-center gap-1 font-mono text-xs" title={r.id}>{r.id.slice(0, 8)} <CopyButton text={r.id} what="run ID" /></span>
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

      {main ? (
        <Alert variant="destructive">
          <ShieldAlert aria-hidden />
          <AlertTitle>Main finding: {humanize(main.failure_type)}</AlertTitle>
          <AlertDescription>
            <span>{main.summary}<TraceRefs refs={main.trace_refs} /></span>
          </AlertDescription>
        </Alert>
      ) : null}
      {r.status === 'cancelled' ? (
        <Alert><AlertDescription>Cancelled runs are not scored.</AlertDescription></Alert>
      ) : active ? (
        <Alert variant="info">
          <Loader2 className="animate-spin" aria-hidden />
          <AlertDescription>Running now. Steps appear as they happen, and the run is scored as soon as it finishes.</AlertDescription>
        </Alert>
      ) : null}

      <Stats run={r} evaluation={evaluation.data} />
      <Exchange run={r} message={customerMessage(trace.data)} />

      <Tabs value={tab} onValueChange={(next) => setParams(next === 'trace' ? {} : { tab: next }, { replace: true })} className="gap-4">
        <div className="overflow-x-auto pb-1.5">
          <TabsList variant="line">
            <TabsTrigger value="trace">Trace <Count n={trace.data?.events.length} /></TabsTrigger>
            <TabsTrigger value="checks">Checks {failedChecks !== undefined ? <Count n={failedChecks} suffix=" failed" /> : null}</TabsTrigger>
            <TabsTrigger value="failures">Failures <Count n={report.data?.items.length} /></TabsTrigger>
            <TabsTrigger value="details">Details</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="trace">
          {trace.isError ? (
            <ErrorState error={trace.error} what="trace" onRetry={() => void trace.refetch()} retrying={trace.isFetching} />
          ) : trace.isPending ? (
            <Skeleton className="h-72 w-full rounded-xl" />
          ) : (
            <TraceTimeline events={trace.data.events} />
          )}
        </TabsContent>
        <TabsContent value="checks" className="flex flex-col gap-4">
          {evaluation.data ? (
            <>
              <EvaluationPanel evaluation={evaluation.data} owner={isOwner} />
              <JudgePanel runId={r.id} evaluation={evaluation.data} />
            </>
          ) : <NotScored run={r} query={evaluation} what="checks" />}
        </TabsContent>
        <TabsContent value="failures">
          {report.data ? <FailureReportPanel report={report.data} owner={isOwner} /> : <NotScored run={r} query={report} what="failure report" />}
        </TabsContent>
        <TabsContent value="details"><Details run={r} /></TabsContent>
      </Tabs>
    </div>
  )
}
