import { useDashboard } from '@/features/dashboard/api'

/** Every scored run counts, whoever started it. Kept constant so the pages share one request. */
const EVERYTHING = { include_demo: true, include_visitors: true }

/** All-time results by agent version. `of` gives undefined when that version has no scored run. */
export function usePerformance() {
  const query = useDashboard(EVERYTHING)
  return {
    query,
    of: (name: string, version: number) => query.data?.agent_versions.find((a) => a.agent_name === name && a.agent_version === version),
  }
}
