import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

import type { useLaunchableAgents } from './launchable'

export function AgentSelect({ id, value, onChange, choices, className }: {
  id: string
  value: string
  onChange: (id: string) => void
  choices: ReturnType<typeof useLaunchableAgents>['choices']
  className?: string
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className={cn('w-full', className)}><SelectValue placeholder="Choose an agent" /></SelectTrigger>
      <SelectContent>
        {choices.map(({ agent, blocked }) => (
          <SelectItem key={agent.id} value={agent.id} disabled={blocked !== null}>
            {agent.name} v{agent.version}{blocked ? ` (${blocked})` : ''}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
