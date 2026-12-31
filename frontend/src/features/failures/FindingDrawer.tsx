import { ArrowRight, Lightbulb } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { DemoBadge } from '@/components/data-display'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent } from '@/components/ui/drawer'
import { Skeleton } from '@/components/ui/skeleton'
import { useTrace } from '@/features/runs/api'
import { SEVERITY_TONE } from '@/features/runs/severity'
import { stepLabel, stepPreview } from '@/features/runs/traceModel'
import { VerdictBadge } from '@/features/runs/VerdictBadge'
import { formatDateTime, humanize } from '@/lib/format'

import type { Finding } from './api'
import { STAGE_HINT } from './stages'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="font-medium">{title}</h3>
      {children}
    </section>
  )
}

/** The cited trace steps, each linking to itself on the run page. */
function CitedSteps({ finding }: { finding: Finding }) {
  const trace = useTrace(finding.run_id, false)
  if (!finding.trace_refs.length) return <p className="text-muted-foreground">No step is cited.</p>
  return (
    <ul className="flex flex-col divide-y rounded-lg border">
      {finding.trace_refs.map((ref) => {
        const event = trace.data?.events.find((e) => e.ref === ref)
        return (
          <li key={ref}>
            <Link
              to={`/runs/${finding.run_id}#${ref.replace(':', '-')}`}
              className="group flex items-center gap-3 px-3 py-2 outline-none hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/60"
            >
              <code className="shrink-0 text-xs text-muted-foreground">{ref}</code>
              <span className="min-w-0 flex-1">
                {trace.isPending ? <Skeleton className="h-4 w-40" /> : event ? (
                  <>
                    <span className="font-medium">{event.tool ? `${stepLabel(event.event_type)}: ${event.tool}` : stepLabel(event.event_type)}</span>
                    {stepPreview(event) ? <span className="block truncate text-xs text-muted-foreground">{stepPreview(event)}</span> : null}
                  </>
                ) : 'Open this step'}
              </span>
              <ArrowRight className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export function FindingDrawer({ finding, onClose }: { finding: Finding | null; onClose: () => void }) {
  return (
    <Drawer open={finding !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      {finding ? (
        <DrawerContent
          title={humanize(finding.failure_type)}
          description={`${finding.agent_name} v${finding.agent_version} on ${finding.scenario_key}`}
          footer={<Button asChild><Link to={`/runs/${finding.run_id}?tab=failures`}>Open run <ArrowRight aria-hidden /></Link></Button>}
        >
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={SEVERITY_TONE[finding.severity] ?? 'neutral'}>{humanize(finding.severity)}</Badge>
              {finding.primary ? <Badge variant="secondary">Main finding</Badge> : null}
              <VerdictBadge verdict={finding.verdict} />
              {finding.is_demo ? <DemoBadge /> : null}
              <span className="text-xs text-muted-foreground">{formatDateTime(finding.created_at)}</span>
            </div>
            <Section title="What went wrong">
              <p>{finding.summary}</p>
              {finding.diagnosis ? <p className="text-muted-foreground">{finding.diagnosis}</p> : null}
            </Section>
            <Section title="Where it went wrong">
              <p>
                {humanize(finding.likely_stage)}
                <span className="text-muted-foreground">
                  {STAGE_HINT[finding.likely_stage] ? `: ${STAGE_HINT[finding.likely_stage]}` : ''} ({finding.confidence} confidence)
                </span>
              </p>
            </Section>
            <Section title="Suggested fix">
              <p className="flex gap-2 rounded-lg bg-muted px-3 py-2.5">
                <Lightbulb className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /> {finding.debugging_recommendation}
              </p>
            </Section>
            <Section title="Trace steps that show it"><CitedSteps finding={finding} /></Section>
            <Section title="Failed checks">
              <ul className="flex flex-wrap gap-1.5">
                {finding.assertion_ids.map((id) => <li key={id}><code className="rounded bg-muted px-1.5 py-0.5 text-xs wrap-anywhere">{id}</code></li>)}
              </ul>
            </Section>
          </div>
        </DrawerContent>
      ) : null}
    </Drawer>
  )
}
