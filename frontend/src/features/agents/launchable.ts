import { useAuth } from '@/app/auth/context'

import { useAgents, useProviders } from './api'

/** The agents, and for each why this user can't launch it right now (null if they can). */
export function useLaunchableAgents() {
  const { isOwner } = useAuth()
  const agents = useAgents()
  const providers = useProviders()
  const statusOf = (provider: string) => providers.data?.find((p) => p.provider === provider)

  function blocked(provider: string): string | null {
    if (provider === 'rule_based') return null
    if (!isOwner) return 'owner only'
    const p = statusOf(provider)
    if (!p?.configured) return 'not configured'
    if (!p.available) return 'not available yet'
    if (p.runs_left_today === 0) return 'daily limit reached'
    return null
  }

  return {
    agents,
    choices: (agents.data ?? []).map((agent) => ({ agent, blocked: blocked(agent.provider) })),
    /** Quota of the language model behind an agent; undefined for rule-based agents. */
    llmFor(agentId: string) {
      const agent = agents.data?.find((a) => a.id === agentId)
      return agent && agent.provider !== 'rule_based' ? statusOf(agent.provider) : undefined
    },
  }
}
