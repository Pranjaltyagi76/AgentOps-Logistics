import type { SuiteRun, SuiteRunDetail, SuiteRunResult } from '@/features/benchmarks/types'
import type { Verdict } from '@/features/runs/types'

export const MAX_VERSIONS = 4

/** The newest completed run of a suite for each agent version, by agent name. */
export function latestPerVersion(runs: readonly SuiteRun[], suiteId: string): SuiteRun[] {
  const latest = new Map<string, SuiteRun>()
  for (const run of [...runs].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
    if (run.suite_id !== suiteId || run.status !== 'completed') continue
    const key = `${run.agent_name} v${run.agent_version}`
    if (!latest.has(key)) latest.set(key, run)
  }
  return [...latest.values()]
    .slice(0, MAX_VERSIONS)
    .sort((a, b) => a.agent_name.localeCompare(b.agent_name) || a.agent_version - b.agent_version)
}

export interface Cell {
  /** The worst result across repeats, so one failure is never hidden by passes. */
  worst: SuiteRunResult
  passed: number
  scored: number
}

const BADNESS: Record<Verdict, number> = { ERROR: 0, PASS: 1, FAIL: 2, FAILED_POLICY: 3 }

export function toCell(results: readonly SuiteRunResult[]): Cell | null {
  if (!results.length) return null
  const bad = (r: SuiteRunResult) => (r.verdict ? BADNESS[r.verdict] : -1)
  return {
    worst: results.reduce((a, b) => (bad(b) > bad(a) ? b : a)),
    passed: results.filter((r) => r.verdict === 'PASS').length,
    scored: results.filter((r) => r.verdict && r.verdict !== 'ERROR').length,
  }
}

export interface MatrixRow {
  key: string
  /** By suite run ID. */
  cells: Record<string, Cell | null>
  /** At least one version did not pass every scored run. */
  failing: boolean
  /** Some versions passed and others did not. Unscored results count as neither. */
  differs: boolean
}

export function matrixRows(details: readonly SuiteRunDetail[]): MatrixRow[] {
  const keys = [...new Set(details.flatMap((d) => d.results.map((r) => r.scenario_key)))].sort()
  return keys.map((key) => {
    const cells = Object.fromEntries(details.map((d) => [d.id, toCell(d.results.filter((r) => r.scenario_key === key))]))
    const scored = Object.values(cells).filter((c): c is Cell => c !== null && c.scored > 0)
    const failing = scored.filter((c) => c.passed < c.scored).length
    return { key, cells, failing: failing > 0, differs: failing > 0 && failing < scored.length }
  })
}
