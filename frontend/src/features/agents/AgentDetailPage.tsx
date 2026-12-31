import { Archive, ArchiveRestore, ArrowLeft, Copy, Pencil, Play } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { ErrorState, PageSkeleton } from '@/components/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { LockedBadge, StatusBadge } from '@/features/scenarios/badges'
import { toApiError } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { toast } from '@/lib/toast'

import { AgentConfiguration } from './AgentConfiguration'
import { AgentOverview } from './AgentOverview'
import { AgentVersions } from './AgentVersions'
import { useAgent, useCloneAgent, useSetAgentArchived } from './api'
import { ProviderBadge } from './components'
import { useLaunchableAgents } from './launchable'

const TABS = ['overview', 'configuration', 'versions'] as const

export function AgentDetailPage() {
  const { id = '' } = useParams()
  const { isOwner } = useAuth()
  const navigate = useNavigate()
  const notice = (useLocation().state as { notice?: string } | null)?.notice
  const agent = useAgent(id)
  const clone = useCloneAgent()
  const archive = useSetAgentArchived()
  const { choices } = useLaunchableAgents()
  const [params, setParams] = useSearchParams()
  const [error, setError] = useState<string | null>(null)

  if (agent.isPending) return <PageSkeleton />
  if (agent.isError) {
    return <ErrorState error={agent.error} what="agent" onRetry={() => void agent.refetch()} retrying={agent.isFetching} back={<Button variant="outline" size="sm" asChild><Link to="/agents">Back to agents</Link></Button>} />
  }
  const a = agent.data
  const archived = a.status === 'archived'

  async function run(action: () => Promise<void>) {
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(toApiError(err).message)
    }
  }

  const blocked = choices.find((x) => x.agent.id === a.id)?.blocked
  const tab = TABS.find((t) => t === params.get('tab')) ?? 'overview'
  const newest = a.versions.reduce((x, y) => (y.version > x.version ? y : x), a.versions[0]!)

  return (
    <div className="flex flex-col gap-6">
      <Link to="/agents" className="flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Agents
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-3xl flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{a.name} <span className="text-muted-foreground">v{a.version}</span></h1>
          <div className="flex flex-wrap items-center gap-1.5">
            <ProviderBadge provider={a.provider} />
            <StatusBadge status={a.status} />
            {a.is_locked ? <LockedBadge /> : null}
            <span className="ml-1 text-xs text-muted-foreground">Updated {formatDateTime(a.updated_at)}</span>
          </div>
          {a.description ? <p className="text-sm text-pretty text-muted-foreground">{a.description}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {blocked ? <span className="text-xs text-muted-foreground">Cannot be run: {blocked}</span> : null}
          {isOwner ? (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={archive.isPending}
                onClick={() => void run(async () => {
                  await archive.mutateAsync({ id: a.id, archived: !archived })
                  toast.success(archived ? `Restored ${a.name}` : `Archived ${a.name}`, { description: a.versions.length > 1 ? 'This applies to all its versions.' : undefined })
                })}
              >
                {archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
                {archived ? 'Restore' : 'Archive'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={clone.isPending}
                onClick={() => void run(async () => {
                  const result = await clone.mutateAsync(a.id)
                  navigate(`/agents/${result.agent.id}`, { state: { notice: `Cloned as ${result.agent.name}.` } })
                })}
              >
                <Copy aria-hidden /> Clone
              </Button>
              {a.can_edit ? <Button size="sm" variant="outline" asChild><Link to={`/agents/${a.id}/edit`}><Pencil aria-hidden /> Edit</Link></Button> : null}
            </>
          ) : null}
          {blocked === null ? <Button size="sm" asChild><Link to={`/runs/new?agent=${a.id}`}><Play aria-hidden /> Run</Link></Button> : null}
        </div>
      </header>

      {notice ? <Alert><AlertDescription>{notice}</AlertDescription></Alert> : null}
      {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
      {newest.id !== a.id ? (
        <Alert><AlertDescription><span>This is an older version. <Link to={`/agents/${newest.id}`} className="font-medium text-foreground underline underline-offset-4">Go to v{newest.version}</Link></span></AlertDescription></Alert>
      ) : null}

      <Tabs value={tab} onValueChange={(next) => setParams(next === 'overview' ? {} : { tab: next }, { replace: true })} className="gap-5">
        <TabsList variant="line">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="configuration">Configuration</TabsTrigger>
          <TabsTrigger value="versions">Versions <span className="rounded-full bg-muted px-1.5 text-xs text-muted-foreground tabular-nums">{a.versions.length}</span></TabsTrigger>
        </TabsList>
        <TabsContent value="overview"><AgentOverview agent={a} /></TabsContent>
        <TabsContent value="configuration">
          <AgentConfiguration agent={a} otherId={params.get('with')} onCompare={(other) => setParams(other ? { tab: 'configuration', with: other } : { tab: 'configuration' }, { replace: true })} />
        </TabsContent>
        <TabsContent value="versions"><AgentVersions agent={a} /></TabsContent>
      </Tabs>
    </div>
  )
}
