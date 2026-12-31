import { ArrowRight, FlaskConical, GitCompareArrows, Plus } from 'lucide-react'
import { Link } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { DemoBadge, MeterRow } from '@/components/data-display'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

import { useBenchmarkRuns, useSuites } from './api'
import { pct } from './format'
import { rankVersions } from './standings'
import type { Suite } from './types'

const SHOWN = 3

function SuiteCard({ suite }: { suite: Suite }) {
  const runs = useBenchmarkRuns(suite.id)
  const standings = rankVersions(runs.data ?? [], suite)
  const ranked = standings.filter((s) => s.rank !== null)
  const hidden = standings.length - Math.min(ranked.length, SHOWN)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          <Link to={`/suites/${suite.id}`} className="hover:underline">{suite.title}</Link>
        </CardTitle>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-mono">{suite.name}</span>
          <span>{suite.resolved.length} {suite.resolved.length === 1 ? 'scenario' : 'scenarios'}</span>
          {suite.status === 'archived' ? <Badge variant="outline">Archived</Badge> : null}
        </p>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        {suite.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{suite.description}</p> : null}
        {suite.resolve_problem ? <Alert variant="destructive"><AlertDescription>{suite.resolve_problem}</AlertDescription></Alert> : null}
        {runs.isPending ? <Skeleton className="h-20 w-full" /> : runs.isError ? (
          <ErrorState bare error={runs.error} what="results" onRetry={() => void runs.refetch()} retrying={runs.isFetching} />
        ) : ranked.length ? (
          <ol className="flex flex-col gap-3" aria-label={`Task success on ${suite.name}`}>
            {ranked.slice(0, SHOWN).map((s) => (
              <MeterRow
                key={s.name}
                name={<><span className="mr-2 text-muted-foreground tabular-nums">{s.rank}</span>{s.name}{s.run.is_demo ? <DemoBadge className="ml-2" /> : null}</>}
                figure={pct(s.run.metrics!.task_success_rate)}
                value={s.run.metrics!.task_success_rate}
                label={`${s.name}: ${pct(s.run.metrics!.task_success_rate)} task success`}
              />
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">
            {standings.length ? 'No agent version has a fully scored run of this suite yet.' : 'No agent has run this suite yet.'}
          </p>
        )}
        <div className="mt-auto flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">
            {ranked.length && hidden > 0 ? `${hidden} more ${hidden === 1 ? 'version' : 'versions'}` : ''}
          </span>
          <Button size="sm" variant="ghost" asChild>
            <Link to={`/suites/${suite.id}`} aria-label={`Open benchmark ${suite.name}`}>Open benchmark <ArrowRight aria-hidden /></Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

/** Which agent version does best on each suite. Launching and run history are on Evaluations. */
export function SuiteListPage() {
  const { isOwner } = useAuth()
  const suites = useSuites()

  if (suites.isPending) return <PageSkeleton />
  const newSuite = isOwner ? <Button size="sm" asChild><Link to="/suites/new"><Plus aria-hidden /> New suite</Link></Button> : null

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Benchmarks</h1>
          <p className="text-sm text-muted-foreground">
            How agent versions rank on the same set of scenarios. To run a suite, go to{' '}
            <Link to="/evaluations" className="text-foreground underline underline-offset-4">Evaluations</Link>.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link to="/compare"><GitCompareArrows aria-hidden /> Compare runs</Link>
          </Button>
          {newSuite}
        </div>
      </header>

      {suites.isError ? (
        <ErrorState error={suites.error} what="suites" onRetry={() => void suites.refetch()} retrying={suites.isFetching} />
      ) : suites.data.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {suites.data.map((suite) => <SuiteCard key={suite.id} suite={suite} />)}
        </div>
      ) : (
        <Card className="py-0">
          <EmptyState icon={FlaskConical} title="No suites yet" action={newSuite}>
            A suite is a fixed set of scenarios, so agents can be measured on the same work.
          </EmptyState>
        </Card>
      )}
    </div>
  )
}
