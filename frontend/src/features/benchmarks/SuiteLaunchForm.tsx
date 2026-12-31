import { Play } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { AgentSelect } from '@/features/agents/AgentPicker'
import { useLaunchableAgents } from '@/features/agents/launchable'
import { toApiError } from '@/lib/api'

import { useLaunchSuite } from './api'
import type { Suite } from './types'

/** Runs one agent on a whole suite, then opens its progress. With one suite there is no suite picker. */
export function SuiteLaunchForm({ suites, initialSuite = '' }: { suites: Suite[]; initialSuite?: string }) {
  const navigate = useNavigate()
  const { agents, choices, llmFor } = useLaunchableAgents()
  const [chosen, setChosen] = useState(initialSuite)
  const suite = suites.find((s) => s.id === chosen) ?? suites[0]
  const launch = useLaunchSuite(suite?.id ?? '')
  const [agentId, setAgentId] = useState('')
  const [repeats, setRepeats] = useState('1')
  const [error, setError] = useState<string | null>(null)
  const llm = llmFor(agentId)
  if (!suite) return null
  const runs = suite.resolved.length * Number(repeats)
  const quotaShort = typeof llm?.runs_left_today === 'number' && llm.runs_left_today < runs

  async function onLaunch(event: FormEvent) {
    event.preventDefault()
    setError(null)
    try {
      const run = await launch.mutateAsync({ agentId, repeats: Number(repeats) })
      navigate(`/suite-runs/${run.id}`)
    } catch (err) {
      setError(toApiError(err).message)
    }
  }

  return (
    <form onSubmit={(e) => void onLaunch(e)} className="flex flex-col gap-3">
      {suites.length > 1 ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="launch-suite">Suite</Label>
          <Select value={suite.id} onValueChange={setChosen}>
            <SelectTrigger id="launch-suite" className="w-full *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate"><SelectValue /></SelectTrigger>
            <SelectContent>
              {suites.map((s) => <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-1.5 sm:max-w-80">
          <Label htmlFor={`agent-${suite.id}`}>Agent</Label>
          <AgentSelect id={`agent-${suite.id}`} value={agentId} onChange={setAgentId} choices={choices} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`repeats-${suite.id}`}>Repeats</Label>
          <Select value={repeats} onValueChange={setRepeats}>
            <SelectTrigger id={`repeats-${suite.id}`} className="w-24"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['1', '2', '3'].map((r) => <SelectItem key={r} value={r}>{r}×</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" disabled={!agentId || launch.isPending || !runs || suite.resolve_problem !== null}>
          <Play aria-hidden /> {launch.isPending ? 'Starting…' : `Start ${runs} run${runs === 1 ? '' : 's'}`}
        </Button>
      </div>
      {agents.isError ? <Alert variant="destructive"><AlertDescription>Could not load the agents. {toApiError(agents.error).message}</AlertDescription></Alert> : null}
      {suite.resolve_problem && suites.length > 1 ? <Alert variant="destructive"><AlertDescription>{suite.resolve_problem}</AlertDescription></Alert> : null}
      {llm ? (
        <p className={quotaShort ? 'text-xs text-warning' : 'text-xs text-muted-foreground'} data-testid="suite-llm-quota">
          Uses {runs} of today&apos;s {llm.daily_cap ?? '?'} LLM runs ({llm.runs_left_today ?? '?'} left). Gemini runs go one at
          a time within {llm.label}&apos;s request limit, so this can take several minutes.
        </p>
      ) : null}
      {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
    </form>
  )
}
