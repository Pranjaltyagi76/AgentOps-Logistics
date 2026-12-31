import type { Finding } from './api'

export interface Fix {
  recommendation: string
  failure_type: string
  /** Most severe finding it addresses. */
  severity: string
  /** Runs whose main finding it addresses. */
  runs: number
  agents: string[]
  example: Finding
}

const RANK = ['critical', 'high', 'medium', 'low']

/** Main findings that share a suggested fix, the fix that would help most runs first. */
export function rankFixes(findings: readonly Finding[]): Fix[] {
  const fixes = new Map<string, Fix>()
  for (const f of findings) {
    const agent = `${f.agent_name} v${f.agent_version}`
    const key = `${f.failure_type}|${f.debugging_recommendation}`
    const fix = fixes.get(key)
    if (!fix) {
      fixes.set(key, { recommendation: f.debugging_recommendation, failure_type: f.failure_type, severity: f.severity, runs: 1, agents: [agent], example: f })
      continue
    }
    fix.runs += 1
    if (!fix.agents.includes(agent)) fix.agents.push(agent)
    if (RANK.indexOf(f.severity) < RANK.indexOf(fix.severity)) fix.severity = f.severity
  }
  return [...fixes.values()].sort((a, b) => b.runs - a.runs || RANK.indexOf(a.severity) - RANK.indexOf(b.severity))
}
