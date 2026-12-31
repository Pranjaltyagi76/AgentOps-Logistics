import { Bot, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { DataTable, type Column } from '@/components/DataTable'
import { EmptyState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { LockedBadge, StatusBadge } from '@/features/scenarios/badges'

import { useAgents, useProviders } from './api'
import { ProviderBadge, ProviderStatusCards } from './components'
import type { AgentSummary } from './types'

const COLUMNS: Column<AgentSummary>[] = [
  {
    id: 'name',
    header: 'Agent',
    className: 'max-w-md whitespace-normal',
    sort: (agent) => agent.name,
    cell: (agent) => (
      <>
        <Link to={`/agents/${agent.id}`} className="font-mono font-medium hover:underline">{agent.name}</Link>
        <p className="line-clamp-2 min-w-56 text-xs text-muted-foreground">{agent.description}</p>
      </>
    ),
  },
  { id: 'provider', header: 'Provider', sort: (agent) => agent.provider, cell: (agent) => <ProviderBadge provider={agent.provider} /> },
  { id: 'model', header: 'Model / profile', cellClassName: 'font-mono text-xs', sort: (agent) => agent.model_id, cell: (agent) => agent.model_id },
  { id: 'tools', header: 'Tools', align: 'right', descFirst: true, sort: (agent) => agent.tool_count, cell: (agent) => agent.tool_count },
  { id: 'version', header: 'Version', align: 'right', descFirst: true, sort: (agent) => agent.version, cell: (agent) => `v${agent.version}` },
  {
    id: 'status',
    header: 'Status',
    sort: (agent) => agent.status,
    cell: (agent) => (
      <div className="flex gap-1">
        <StatusBadge status={agent.status} />
        {agent.is_locked ? <LockedBadge /> : null}
      </div>
    ),
  },
]

export function AgentListPage() {
  const { isOwner } = useAuth()
  const navigate = useNavigate()
  const [includeArchived, setIncludeArchived] = useState(false)
  const agents = useAgents(includeArchived)
  const providers = useProviders()

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Agents</h1>
          <p className="text-sm text-muted-foreground">
            Versioned agent configurations: provider, model, prompt, tools and limits.
          </p>
        </div>
        {isOwner ? (
          <Button size="sm" asChild>
            <Link to="/agents/new">
              <Plus aria-hidden /> New agent
            </Link>
          </Button>
        ) : null}
      </header>

      {providers.data ? <ProviderStatusCards providers={providers.data} /> : null}

      <DataTable
        label="agents"
        query={agents}
        columns={COLUMNS}
        rowKey={(agent) => agent.id}
        onRowClick={(agent) => void navigate(`/agents/${agent.id}`)}
        searchText={(agent) => `${agent.name} ${agent.description} ${agent.provider} ${agent.model_id}`}
        initialSort={{ id: 'name', desc: false }}
        toolbar={
          <div className="flex items-center gap-2 px-1">
            <Checkbox id="archived" checked={includeArchived} onCheckedChange={(v) => setIncludeArchived(v === true)} />
            <Label htmlFor="archived" className="text-sm font-normal">Show archived</Label>
          </div>
        }
        empty={<EmptyState icon={Bot} title="No agents yet">Seed the database to add the rule-based baselines.</EmptyState>}
      />
    </div>
  )
}
