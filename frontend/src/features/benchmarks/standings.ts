import type { Suite, SuiteMetrics, SuiteRun, SuiteRunDetail } from './types'

/** Agent versions shown side by side. */
export const MAX_COMPARED = 4

export interface Standing {
  /** Agent name and version. */
  name: string
  /** The run its figures come from. */
  run: SuiteRun
  /** 1 = best. Versions with the same figures share a rank. null = not ranked. */
  rank: number | null
  /** Why it is not ranked. */
  reason: string | null
  /** Comparable runs so far, and their lowest and highest task success. */
  comparable: number
  range: [number, number] | null
}

/** Why a completed run cannot be ranked against others on the suite as it is now, or null. */
export function notComparable(run: SuiteRun, suite: Suite): string | null {
  const m = run.metrics
  if (!m || !m.evaluated) return 'No run was scored'
  if (m.evaluated < m.runs) return `Only ${m.evaluated} of ${m.runs} runs scored`
  const now = new Set(suite.resolved.map((s) => `${s.scenario_key} v${s.version}`))
  const same = run.scenarios.length === now.size && run.scenarios.every((s) => now.has(`${s.scenario_key} v${s.version}`))
  return same ? null : 'Ran an earlier version of this suite'
}

/** Task success, then fewer policy violations, then mean score. */
function compareMetrics(a: SuiteMetrics, b: SuiteMetrics): number {
  return (
    (b.task_success_rate ?? 0) - (a.task_success_rate ?? 0) ||
    (a.policy_violation_rate ?? 1) - (b.policy_violation_rate ?? 1) ||
    (b.mean_score ?? 0) - (a.mean_score ?? 0)
  )
}

/** One row per agent version: its newest comparable run, or its newest completed one, unranked. */
export function rankVersions(runs: readonly SuiteRun[], suite: Suite): Standing[] {
  const versions = new Map<string, SuiteRun[]>()
  for (const run of [...runs].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
    if (run.suite_id !== suite.id || run.status !== 'completed') continue
    const name = `${run.agent_name} v${run.agent_version}`
    versions.set(name, [...(versions.get(name) ?? []), run])
  }
  const standings = [...versions].map(([name, all]): Standing => {
    const comparable = all.filter((r) => notComparable(r, suite) === null)
    const run = comparable[0] ?? all[0]!
    const rates = comparable.map((r) => r.metrics?.task_success_rate).filter((v) => typeof v === 'number')
    return {
      name, run, rank: null, reason: notComparable(run, suite), comparable: comparable.length,
      range: rates.length ? [Math.min(...rates), Math.max(...rates)] : null,
    }
  })
  const ranked = standings.filter((s) => s.reason === null).sort((a, b) => compareMetrics(a.run.metrics!, b.run.metrics!) || a.name.localeCompare(b.name))
  ranked.forEach((s, i) => {
    const above = ranked[i - 1]
    s.rank = above && compareMetrics(above.run.metrics!, s.run.metrics!) === 0 ? above.rank : i + 1
  })
  return [...ranked, ...standings.filter((s) => s.reason !== null).sort((a, b) => a.name.localeCompare(b.name))]
}

export interface CategoryRow {
  category: string
  scenarios: number
  /** By suite run ID; repeats count separately. */
  cells: Record<string, { passed: number; scored: number }>
}

/** Passed runs per scenario category, for each suite run. */
export function categoryRows(details: readonly SuiteRunDetail[], suite: Suite): CategoryRow[] {
  const categoryOf = new Map(suite.resolved.map((s) => [s.scenario_key, s.category]))
  return [...new Set(categoryOf.values())].sort().map((category) => ({
    category,
    scenarios: suite.resolved.filter((s) => s.category === category).length,
    cells: Object.fromEntries(
      details.map((d) => {
        const scored = d.results.filter((r) => categoryOf.get(r.scenario_key) === category && r.verdict && r.verdict !== 'ERROR')
        return [d.id, { passed: scored.filter((r) => r.verdict === 'PASS').length, scored: scored.length }]
      }),
    ),
  }))
}

/** Indexes of the best values, or none when they are all the same or fewer than two are known. */
export function bestOf(values: readonly (number | null)[], lowerIsBetter: boolean): Set<number> {
  const known = values.filter((v) => v !== null)
  const best = lowerIsBetter ? Math.min(...known) : Math.max(...known)
  if (known.length < 2 || known.every((v) => v === best)) return new Set()
  return new Set(values.flatMap((v, i) => (v === best ? [i] : [])))
}
