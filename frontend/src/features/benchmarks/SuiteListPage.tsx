import { FlaskConical, GitCompareArrows, Pencil, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { DataTable } from '@/components/DataTable'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

import { useSuiteRuns, useSuites } from './api'
import { SUITE_RUN_COLUMNS } from './runColumns'
import { SuiteLaunchForm } from './SuiteLaunchForm'

export function SuiteListPage() {
  const { isOwner } = useAuth()
  const suites = useSuites()
  const runs = useSuiteRuns()
  const navigate = useNavigate()

  if (suites.isPending) return <PageSkeleton />

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Benchmarks</h1>
          <p className="text-sm text-muted-foreground">
            Run one agent across a whole suite of scenarios, then compare two suite runs to see what was fixed and what broke.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link to="/compare"><GitCompareArrows aria-hidden /> Compare</Link>
          </Button>
          {isOwner ? (
            <Button size="sm" asChild>
              <Link to="/suites/new"><Plus aria-hidden /> New suite</Link>
            </Button>
          ) : null}
        </div>
      </header>

      {suites.isError ? (
        <ErrorState error={suites.error} what="suites" onRetry={() => void suites.refetch()} retrying={suites.isFetching} />
      ) : (
        (suites.data ?? []).map((suite) => (
          <Card key={suite.id}>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle className="text-base">{suite.title}</CardTitle>
                <p className="font-mono text-xs text-muted-foreground">
                  {suite.name} · {suite.tag ? `tag "${suite.tag}"` : 'explicit list'} · {suite.resolved.length} scenarios
                </p>
                {suite.description ? <p className="text-sm text-muted-foreground">{suite.description}</p> : null}
              </div>
              {isOwner ? (
                <Button size="sm" variant="ghost" asChild>
                  <Link to={`/suites/${suite.id}/edit`}><Pencil aria-hidden /> Edit</Link>
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-1">
                {suite.resolved.map((s) => (
                  <Badge key={s.scenario_key} variant="secondary" className="font-mono text-[11px]">
                    {s.scenario_key} v{s.version}
                  </Badge>
                ))}
              </div>
              {suite.resolve_problem ? (
                <Alert variant="destructive"><AlertDescription>{suite.resolve_problem}</AlertDescription></Alert>
              ) : (
                <SuiteLaunchForm suites={[suite]} />
              )}
            </CardContent>
          </Card>
        ))
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Suite runs</h2>
        <DataTable
          label="suite runs"
          query={runs}
          columns={SUITE_RUN_COLUMNS}
          rowKey={(r) => r.id}
          onRowClick={(r) => void navigate(`/suite-runs/${r.id}`)}
          searchText={(r) => `${r.suite_name} ${r.agent_name} v${r.agent_version} ${r.status}`}
          initialSort={{ id: 'created', desc: true }}
          empty={<EmptyState icon={FlaskConical} title="No suite runs yet">Choose an agent above and run a suite.</EmptyState>}
        />
      </section>
    </div>
  )
}
