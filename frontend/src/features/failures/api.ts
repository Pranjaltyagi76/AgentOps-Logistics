import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'
import type { components } from '@/lib/api-schema'

export type FailurePage = components['schemas']['FailurePageOut']
export type Finding = components['schemas']['FailureListItemOut']

export interface FailureFilters {
  /** Left out for all time. */
  days?: number
  failure_type?: string
  severity?: string
  likely_stage?: string
  agent_name?: string
  agent_version?: number
  scenario_key?: string
  main_only?: boolean
  include_demo: boolean
  include_visitors: boolean
}

/** Findings, newest run first. The counts of the first page cover every page. */
export function useFindings(filters: FailureFilters) {
  return useInfiniteQuery({
    queryKey: ['failures', 'pages', filters],
    initialPageParam: null as string | null,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) =>
      (await api.get<FailurePage>('/failures', { params: { ...filters, limit: 25, cursor: pageParam ?? undefined } })).data,
    getNextPageParam: (last) => last.next_cursor,
  })
}

/** The newest main findings (one per run that has any), to rank their fixes. 100 is the API's page limit. */
export function useMainFindings(filters: FailureFilters) {
  return useQuery({
    queryKey: ['failures', 'main', filters],
    placeholderData: keepPreviousData,
    queryFn: async () => (await api.get<FailurePage>('/failures', { params: { ...filters, main_only: true, limit: 100 } })).data,
  })
}
