import { ClipboardCheck, FlaskConical, ListChecks } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { DataTable } from '@/components/DataTable'
import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useSuiteRuns, useSuites } from '@/features/benchmarks/api'
import { CancelSuiteRun, SuiteProgress } from '@/features/benchmarks/components'
import { SUITE_RUN_COLUMNS } from '@/features/benchmarks/runColumns'
import { SuiteLaunchForm } from '@/features/benchmarks/SuiteLaunchForm'
import type { SuiteRun } from '@/features/benchmarks/types'
import { RunForm } from '@/features/runs/RunForm'

import { ResultMatrix } from './ResultMatrix'

const ALL = '__all__'
const agentOf = (r: SuiteRun) => `${r.agent_name} v${r.agent_version}`

function LaunchCard({ initialSuite }: { initialSuite?: string }) {
  const suites = useSuites()
  return (
    <Card className="lg:col-span-3">
      <CardHeader>
        <CardTitle>Run an evaluation</CardTitle>
        <CardDescription>Every run is scored as soon as it finishes.</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="suite" className="gap-4">
          <TabsList>
            <TabsTrigger value="suite">Whole suite</TabsTrigger>
            <TabsTrigger value="scenario">One scenario</TabsTrigger>
          </TabsList>
          <TabsContent value="suite">
            {suites.isPending ? <Skeleton className="h-32 w-full" />
              : suites.isError ? <ErrorState bare error={suites.error} what="suites" onRetry={() => void suites.refetch()} retrying={suites.isFetching} />
              : suites.data.length ? <SuiteLaunchForm key={initialSuite} suites={suites.data} initialSuite={initialSuite} />
              : <EmptyState title="No suites yet">The owner can create one under Benchmarks.</EmptyState>}
          </TabsContent>
          <TabsContent value="scenario"><RunForm /></TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}

function InProgress({ runs, pending }: { runs: SuiteRun[]; pending: boolean }) {
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>In progress</CardTitle>
        <CardDescription>Suite runs that are queued or running.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {pending ? <Skeleton className="h-24 w-full" /> : runs.length ? (
          <ul className="flex flex-col divide-y">
            {runs.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <Link to={`/suite-runs/${r.id}`} className="text-sm font-medium wrap-anywhere hover:underline">{agentOf(r)} on {r.suite_name}</Link>
                  <CancelSuiteRun run={r} />
                </div>
                <SuiteProgress run={r} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="my-auto py-6 text-center text-sm text-muted-foreground">Nothing is running right now.</p>
        )}
      </CardContent>
    </Card>
  )
}

function FilterSelect({ label, all, value, options, onChange }: {
  label: string
  all: string
  value: string | null
  options: string[]
  onChange: (value: string | null) => void
}) {
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? null : v)}>
      <SelectTrigger className="w-52" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

/** The API returns the newest 50 unless asked for more. */
const HISTORY_LIMIT = 50

export function EvaluationsPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const suites = useSuites()
  const history = useSuiteRuns()
  const [suite, setSuite] = useState<string | null>(null)
  const [agent, setAgent] = useState<string | null>(null)

  const runs = history.data ?? []
  const shown = runs.filter((r) => (!suite || r.suite_name === suite) && (!agent || agentOf(r) === agent))
  const options = (value: (r: SuiteRun) => string) => [...new Set(runs.map(value))].sort()

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Evaluations</h1>
          <p className="text-sm text-muted-foreground">Run agents against scenarios, watch progress and see what passed.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild><Link to="/scenarios"><ListChecks aria-hidden /> Scenarios</Link></Button>
          <Button size="sm" variant="outline" asChild><Link to="/suites"><FlaskConical aria-hidden /> Benchmarks</Link></Button>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-5">
        <LaunchCard initialSuite={params.get('launch') ?? undefined} />
        <InProgress runs={runs.filter((r) => r.status === 'queued' || r.status === 'running')} pending={history.isPending} />
      </div>

      {runs.some((r) => r.status === 'completed') ? (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-semibold">Results by scenario</h2>
            <p className="text-sm text-muted-foreground">
              Each agent version&apos;s newest completed run of the suite. Open a result to see its trace.
            </p>
          </div>
          <ResultMatrix
            runs={runs}
            suites={suites.data ?? []}
            suiteId={params.get('suite')}
            onSuiteChange={(id) => setParams({ suite: id }, { replace: true })}
          />
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">History</h2>
            <p className="text-sm text-muted-foreground">
              {runs.length >= HISTORY_LIMIT ? `The newest ${HISTORY_LIMIT} suite runs.` : 'Every suite run.'} Single runs are under{' '}
              <Link to="/runs" className="text-foreground underline underline-offset-4">Runs</Link>.
            </p>
          </div>
        </div>
        <DataTable
          label="suite runs"
          query={{ ...history, data: history.data && shown }}
          columns={SUITE_RUN_COLUMNS}
          rowKey={(r) => r.id}
          onRowClick={(r) => void navigate(`/suite-runs/${r.id}`)}
          initialSort={{ id: 'created', desc: true }}
          pageSize={10}
          toolbar={
            <>
              <FilterSelect label="Suite filter" all="All suites" value={suite} options={options((r) => r.suite_name)} onChange={setSuite} />
              <FilterSelect label="Agent filter" all="All agents" value={agent} options={options(agentOf)} onChange={setAgent} />
            </>
          }
          empty={
            suite || agent ? (
              <EmptyState title="No suite runs match" action={<Button size="sm" variant="outline" onClick={() => { setSuite(null); setAgent(null) }}>Clear filters</Button>} />
            ) : (
              <EmptyState icon={ClipboardCheck} title="No suite runs yet">Choose a suite and an agent above to start one.</EmptyState>
            )
          }
        />
      </section>
    </div>
  )
}
