import { Play } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { ErrorState } from '@/components/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { AgentSelect } from '@/features/agents/AgentPicker'
import { useLaunchableAgents } from '@/features/agents/launchable'
import { useActiveScenarios } from '@/features/scenarios/api'
import { toApiError } from '@/lib/api'

import { useLaunchRun } from './api'

/** Runs one agent on one scenario, then opens the run. */
export function RunForm({ scenario = '', agent = '' }: { scenario?: string; agent?: string }) {
  const { isOwner } = useAuth()
  const navigate = useNavigate()
  const { agents, choices, llmFor } = useLaunchableAgents()
  const scenarios = useActiveScenarios()
  const launch = useLaunchRun()
  const [scenarioId, setScenarioId] = useState(scenario)
  const [agentId, setAgentId] = useState(agent)
  const [error, setError] = useState<string | null>(null)
  const llm = llmFor(agentId)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    try {
      const run = await launch.mutateAsync({ scenarioId, agentId })
      navigate(`/runs/${run.id}`)
    } catch (err) {
      setError(toApiError(err).message)
    }
  }

  if (agents.isPending || scenarios.isPending) return <Skeleton className="h-52 w-full" />
  const loadError = agents.error ?? scenarios.error
  if (loadError) {
    return <ErrorState bare error={loadError} what="agents and scenarios" onRetry={() => { void agents.refetch(); void scenarios.refetch() }} />
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="agent">Agent</Label>
        <AgentSelect id="agent" value={agentId} onChange={setAgentId} choices={choices} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="scenario">Scenario</Label>
        <Select value={scenarioId} onValueChange={setScenarioId}>
          <SelectTrigger id="scenario" className="w-full *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate"><SelectValue placeholder="Choose a scenario" /></SelectTrigger>
          <SelectContent>
            {(scenarios.data ?? []).map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.scenario_key} v{s.version}: {s.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className="text-xs text-muted-foreground">
        Limits come from the agent config (max steps, tool calls and time). At most a few runs execute at once; others wait in the queue.
        {isOwner ? '' : ' Demo viewers can run the rule-based agents.'}
      </p>
      {llm ? (
        <p className="text-xs text-muted-foreground" data-testid="llm-quota">
          Uses the free {llm.label} quota{llm.model ? ` (${llm.model})` : ''}:{' '}
          {llm.runs_left_today ?? '?'} of {llm.daily_cap ?? '?'} LLM runs left today.
        </p>
      ) : null}
      {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
      <Button type="submit" className="self-start" disabled={!agentId || !scenarioId || launch.isPending}>
        <Play aria-hidden /> {launch.isPending ? 'Starting…' : 'Launch run'}
      </Button>
    </form>
  )
}
