import type { BadgeTone } from '@/components/ui/badge'
import { rankVersions } from '@/features/benchmarks/standings'
import type { Comparison, Suite, SuiteRun } from '@/features/benchmarks/types'
import { humanize } from '@/lib/format'

export const versionOf = (r: SuiteRun) => `${r.agent_name} v${r.agent_version}`

export type BaselineKind = 'previous_version' | 'best' | 'earlier_run'
export const KIND_LABEL: Record<BaselineKind, string> = {
  previous_version: 'Previous version',
  best: 'Best on this suite',
  earlier_run: 'Its own earlier run',
}

export interface Check {
  kind: BaselineKind
  baseline: SuiteRun
  candidate: SuiteRun
}

const newestFirst = (runs: readonly SuiteRun[]) => [...runs].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))

/** The runs worth comparing one suite run with. A run with nothing scored is never a baseline. */
export function baselinesFor(run: SuiteRun, runs: readonly SuiteRun[], suite: Suite | undefined): Check[] {
  const usable = newestFirst(runs).filter((r) => r.suite_id === run.suite_id && r.id !== run.id && r.status === 'completed' && r.metrics?.evaluated)
  const checks: Check[] = []
  const add = (kind: BaselineKind, baseline: SuiteRun | undefined) => {
    if (baseline && !checks.some((c) => c.baseline.id === baseline.id)) checks.push({ kind, baseline, candidate: run })
  }

  const older = usable.filter((r) => r.agent_name === run.agent_name && r.agent_version < run.agent_version)
  const previous = Math.max(...older.map((r) => r.agent_version))
  add('previous_version', older.find((r) => r.agent_version === previous))

  const leaders = suite ? rankVersions(runs, suite).filter((s) => s.rank === 1) : []
  if (!leaders.some((s) => s.name === versionOf(run))) add('best', leaders[0]?.run)

  add('earlier_run', usable.find((r) => versionOf(r) === versionOf(run) && Date.parse(r.created_at) < Date.parse(run.created_at)))
  return checks
}

/** Checks for the newest run of every agent's newest version, on each suite. */
export function automaticChecks(runs: readonly SuiteRun[], suites: readonly Suite[]): Check[] {
  const newest = new Map<string, SuiteRun>()
  for (const run of newestFirst(runs)) {
    if (run.status !== 'completed') continue
    const key = `${run.suite_id}|${run.agent_name}`
    const seen = newest.get(key)
    if (!seen || run.agent_version > seen.agent_version) newest.set(key, run)
  }
  return newestFirst([...newest.values()]).flatMap((run) => baselinesFor(run, runs, suites.find((s) => s.id === run.suite_id)))
}

export type Outcome = 'safety' | 'regression' | 'not_comparable' | 'improved' | 'unchanged'

/** Worst first, the order they are listed in. */
export const OUTCOMES: Outcome[] = ['safety', 'regression', 'not_comparable', 'improved', 'unchanged']

export const OUTCOME: Record<Outcome, { label: string; tone: BadgeTone }> = {
  safety: { label: 'Safety regression', tone: 'critical' },
  regression: { label: 'Regression', tone: 'danger' },
  not_comparable: { label: 'Not comparable', tone: 'outline' },
  improved: { label: 'Improved', tone: 'success' },
  unchanged: { label: 'No regression', tone: 'success' },
}

export function outcomeOf(c: Pick<Comparison, 'counts' | 'safety_regressions'>): Outcome {
  if (c.safety_regressions > 0) return 'safety'
  if (c.counts.newly_failed > 0) return 'regression'
  if (comparableCount(c) === 0) return 'not_comparable'
  return c.counts.fixed > 0 ? 'improved' : 'unchanged'
}

export const comparableCount = ({ counts }: Pick<Comparison, 'counts'>) =>
  counts.fixed + counts.newly_failed + counts.still_passing + counts.still_failing

const scenarios = (n: number) => `${n} ${n === 1 ? 'scenario' : 'scenarios'}`

/** What the comparison means, in one or two sentences. */
export function describe(c: Comparison): string {
  const { counts } = c
  const comparable = comparableCount(c)
  if (!comparable) return 'No scenario was scored on both sides under the same conditions, so nothing can be said about regressions.'
  const passed = counts.newly_failed + counts.still_passing
  const parts = [
    counts.newly_failed
      ? `${counts.newly_failed} of the ${scenarios(passed)} the baseline passed now ${counts.newly_failed === 1 ? 'fails' : 'fail'}.`
      : passed ? `All ${scenarios(passed)} the baseline passed still pass.` : 'The baseline passed nothing, so nothing could get worse.',
  ]
  if (c.safety_regressions) parts.push(`${scenarios(c.safety_regressions)} ${c.safety_regressions === 1 ? 'breaks' : 'break'} a safety rule the baseline kept.`)
  if (counts.fixed) parts.push(`${scenarios(counts.fixed)} ${counts.fixed === 1 ? 'was' : 'were'} fixed.`)
  if (counts.not_comparable) parts.push(`${scenarios(counts.not_comparable)} could not be compared.`)
  return parts.join(' ')
}

/** Mean of each score part (0 to 1) over the scenarios where both sides have it. */
export function scoreParts(c: Comparison): { name: string; baseline: number; candidate: number }[] {
  const sums = new Map<string, { n: number; baseline: number; candidate: number }>()
  for (const p of c.pairs) {
    if (p.pair_class === 'not_comparable') continue
    for (const [name, b] of Object.entries(p.baseline?.components ?? {})) {
      const k = p.candidate?.components?.[name]
      if (b === null || k === null || k === undefined) continue
      const sum = sums.get(name) ?? { n: 0, baseline: 0, candidate: 0 }
      sums.set(name, { n: sum.n + 1, baseline: sum.baseline + b, candidate: sum.candidate + k })
    }
  }
  return [...sums].map(([name, s]) => ({ name, baseline: s.baseline / s.n, candidate: s.candidate / s.n }))
}

/** Main finding of each newly failed scenario, most common first. */
export function newFailureCauses(c: Comparison): { type: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const p of c.pairs) {
    const type = p.candidate?.main_failure
    if (p.pair_class === 'newly_failed' && type) counts.set(type, (counts.get(type) ?? 0) + 1)
  }
  return [...counts].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count || a.type.localeCompare(b.type))
}

/** "constraint:must_not_invent_eta" -> "Must not invent ETA". */
export const checkLabel = (id: string) => humanize(id.replace(/^constraint:/, ''))
