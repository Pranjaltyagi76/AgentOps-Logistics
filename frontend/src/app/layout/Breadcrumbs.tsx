import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router'

import { agentKeys } from '@/features/agents/api'
import type { AgentDetail } from '@/features/agents/types'
import type { SuiteRun } from '@/features/benchmarks/types'
import { runKeys } from '@/features/runs/api'
import type { RunDetail } from '@/features/runs/types'
import { scenarioKeys } from '@/features/scenarios/api'
import type { ScenarioDetail } from '@/features/scenarios/types'
import { cn } from '@/lib/utils'

import { findNav } from './nav'

/** Reads what the page itself already loaded; never sends a request of its own. */
function useCached<T>(key: QueryKey): T | undefined {
  const client = useQueryClient()
  const subscribe = useCallback((onChange: () => void) => client.getQueryCache().subscribe(onChange), [client])
  return useSyncExternalStore(subscribe, () => client.getQueryData<T>(key))
}

const NEW_LABELS: Record<string, string> = {
  runs: 'New run',
  scenarios: 'New scenario',
  agents: 'New agent',
  suites: 'New suite',
}

function detailKey(section: string, id: string): QueryKey {
  if (section === 'runs') return runKeys.detail(id)
  if (section === 'agents') return agentKeys.detail(id)
  if (section === 'scenarios') return scenarioKeys.detail(id)
  if (section === 'suites') return ['suites', id]
  if (section === 'reports') return ['reports', 'suite-run', id]
  return ['suite-runs', 'detail', id]
}

function detailLabel(section: string, id: string, data: unknown): string {
  if (!data) return id.slice(0, 8)
  if (section === 'runs') return (data as RunDetail).scenario_key
  if (section === 'agents') {
    const agent = data as AgentDetail
    return `${agent.name} v${agent.version}`
  }
  if (section === 'scenarios') return (data as ScenarioDetail).scenario_key
  if (section === 'suites') return (data as { name: string }).name
  if (section === 'reports') {
    const report = data as { agent: { name: string }; suite_run: { suite_name: string } }
    return `${report.agent.name} on ${report.suite_run.suite_name}`
  }
  const run = data as SuiteRun
  return `${run.agent_name} on ${run.suite_name}`
}

export function Breadcrumbs() {
  const { pathname } = useLocation()
  const [, section = '', id = '', action] = pathname.split('/')
  const cached = useCached(detailKey(section, id))
  const nav = findNav(pathname)

  const crumbs: { label: string; to?: string }[] = nav
    ? [{ label: nav.item.label, to: nav.item.to }]
    : [{ label: import.meta.env.DEV && section === 'dev' ? 'Components (development)' : 'Page not found' }]
  if (nav && id) {
    crumbs.push(id === 'new'
      ? { label: NEW_LABELS[section] ?? 'New' }
      : { label: detailLabel(section, id, cached), to: section === 'suites' ? undefined : `/${section}/${id}` })
    if (action === 'edit') crumbs.push({ label: 'Edit' })
  }

  const title = crumbs.map((c) => c.label).reverse().join(' · ')
  useEffect(() => {
    document.title = `${title} · AgentOps Logistics`
  }, [title])

  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {nav ? (
          <li className="hidden shrink-0 items-center gap-1.5 text-muted-foreground xl:flex">
            {nav.group.label} <ChevronRight className="size-3.5" aria-hidden />
          </li>
        ) : null}
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1
          return (
            <li key={`${i}-${crumb.label}`} className={cn('items-center gap-1.5', last ? 'flex min-w-0' : 'hidden shrink-0 sm:flex')}>
              {last ? (
                <span aria-current="page" className="truncate font-medium">{crumb.label}</span>
              ) : (
                <>
                  {crumb.to ? (
                    <Link to={crumb.to} className="max-w-48 truncate rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="max-w-48 truncate text-muted-foreground">{crumb.label}</span>
                  )}
                  <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
                </>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
