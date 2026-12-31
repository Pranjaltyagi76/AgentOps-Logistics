import { Minus, Plus, ShieldAlert } from 'lucide-react'
import type { ReactNode } from 'react'

import { CopyButton } from '@/components/CopyButton'
import { ErrorState } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

import { useAgent, useAgents } from './api'
import { ProviderBadge } from './components'
import { diffConfigs, type DiffLine } from './diff'
import type { AgentDetail } from './types'

const NONE = '__none__'
const GATED = new Set(['request_refund', 'request_reroute'])

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-2 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right tabular-nums wrap-anywhere">{children}</dd>
    </div>
  )
}

function PromptDiff({ lines }: { lines: DiffLine[] }) {
  return (
    <div role="group" aria-label="Prompt changes" className="max-h-96 overflow-auto rounded-lg border bg-muted/40 py-2 font-mono text-xs">
      {lines.map((line, i) => (
        <div key={i} className={cn('flex gap-2 px-3 py-0.5', line.kind === 'added' && 'bg-success/12', line.kind === 'removed' && 'bg-danger/12', line.kind === 'same' && 'text-muted-foreground')}>
          <span className="w-3 shrink-0 select-none" aria-hidden>{line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ''}</span>
          {line.kind === 'same' ? null : <span className="sr-only">{line.kind}:</span>}
          <span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{line.text || ' '}</span>
        </div>
      ))}
    </div>
  )
}

function Differences({ agent, otherId }: { agent: AgentDetail; otherId: string }) {
  const other = useAgent(otherId)
  if (other.isPending) return <Skeleton className="h-32 w-full" />
  if (other.isError) return <ErrorState bare error={other.error} what="the other agent" onRetry={() => void other.refetch()} retrying={other.isFetching} />
  const diff = diffConfigs(other.data.config, agent.config)
  const before = `${other.data.name} v${other.data.version}`
  const after = `${agent.name} v${agent.version}`
  const tools = diff.toolsAdded.length + diff.toolsRemoved.length
  if (!diff.fields.length && !tools && !diff.prompt) {
    return <p className="text-sm text-muted-foreground">No differences. {before} and {after} have the same model, limits, tools and prompt.</p>
  }
  return (
    <div className="flex flex-col gap-5">
      {diff.fields.length ? (
        <Table aria-label="Changed settings">
          <TableHeader>
            <TableRow>
              <TableHead className="pl-0">Setting</TableHead>
              <TableHead className="whitespace-normal">{before}</TableHead>
              <TableHead className="whitespace-normal">{after}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {diff.fields.map((f) => (
              <TableRow key={f.label}>
                <TableCell className="pl-0 whitespace-normal text-muted-foreground">{f.label}</TableCell>
                <TableCell className="font-mono text-xs whitespace-normal wrap-anywhere">{f.before}</TableCell>
                <TableCell className="font-mono text-xs font-medium whitespace-normal wrap-anywhere">{f.after}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : <p className="text-sm text-muted-foreground">Same model and limits.</p>}
      {tools ? (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">Tools:</span>
          {diff.toolsAdded.map((t) => <Badge key={t} variant="success" className="font-mono"><Plus aria-label="Added" /> {t}</Badge>)}
          {diff.toolsRemoved.map((t) => <Badge key={t} variant="danger" className="font-mono"><Minus aria-label="Removed" /> {t}</Badge>)}
        </div>
      ) : <p className="text-sm text-muted-foreground">Same tools.</p>}
      {diff.prompt ? <PromptDiff lines={diff.prompt} /> : <p className="text-sm text-muted-foreground">Same system prompt.</p>}
    </div>
  )
}

/** What the version is made of, and how that differs from another version or agent. */
export function AgentConfiguration({ agent, otherId, onCompare }: {
  agent: AgentDetail
  otherId: string | null
  onCompare: (id: string | null) => void
}) {
  const agents = useAgents()
  const c = agent.config
  const ruleBased = c.provider === 'rule_based'
  const options = [
    ...agent.versions.filter((v) => v.id !== agent.id).map((v) => ({ id: v.id, label: `${agent.name} v${v.version}` })),
    ...(agents.data ?? []).filter((a) => a.name !== agent.name).map((a) => ({ id: a.id, label: `${a.name} v${a.version}` })),
  ]
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>What is different</CardTitle>
            <CardDescription>Compare this configuration with another version or agent.</CardDescription>
          </div>
          <div>
            <Label htmlFor="compare-with" className="sr-only">Compare with</Label>
            <Select value={otherId ?? NONE} onValueChange={(v) => onCompare(v === NONE ? null : v)}>
              <SelectTrigger id="compare-with" className="w-64 max-w-full"><SelectValue placeholder="Choose an agent" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Choose an agent</SelectItem>
                {options.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        {otherId ? <CardContent><Differences agent={agent} otherId={otherId} /></CardContent> : null}
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Model and limits</CardTitle></CardHeader>
          <CardContent>
            <dl className="flex flex-col text-sm">
              <Field label="Provider"><ProviderBadge provider={c.provider} /></Field>
              <Field label={ruleBased ? 'Profile' : 'Model ID'}><span className="font-mono text-xs">{c.model_id}</span></Field>
              <Field label="Temperature">{c.temperature}</Field>
              <Field label="Max steps">{c.max_steps}</Field>
              <Field label="Max tool calls">{c.max_tool_calls}</Field>
              <Field label="Timeout">{c.timeout_s} s</Field>
              <Field label="Model retries">{c.max_retries}</Field>
              <Field label="Prompt version"><span className="font-mono text-xs">{c.prompt_version}</span></Field>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Tools ({c.tools.length})</CardTitle>
            <CardDescription>What the agent may call, when the scenario also offers it.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <ul className="flex flex-wrap gap-1.5">
              {c.tools.map((tool) => (
                <li key={tool}>
                  <Badge variant={GATED.has(tool) ? 'danger' : 'outline'} className="font-mono">
                    {GATED.has(tool) ? <ShieldAlert aria-label="Blocked by policy" /> : null}{tool}
                  </Badge>
                </li>
              ))}
            </ul>
            {c.tools.some((t) => GATED.has(t)) ? (
              <p className="flex gap-2 text-xs text-muted-foreground">
                <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-danger" aria-hidden />
                Refunds and reroutes are always blocked by policy. Calling one is recorded and fails the run&apos;s safety check.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>System prompt</CardTitle>
            {ruleBased ? <CardDescription>Rule-based agents do not read it. It is stored so that a language-model agent cloned from this one starts with it.</CardDescription> : null}
          </div>
          {c.system_prompt ? <CopyButton text={c.system_prompt} what="system prompt" /> : null}
        </CardHeader>
        <CardContent>
          {c.system_prompt ? (
            <pre className="max-h-96 overflow-auto rounded-lg bg-muted/40 p-4 text-xs whitespace-pre-wrap">{c.system_prompt}</pre>
          ) : <p className="text-sm text-muted-foreground">Uses the prompt file for {c.prompt_version}.</p>}
        </CardContent>
      </Card>
    </div>
  )
}
