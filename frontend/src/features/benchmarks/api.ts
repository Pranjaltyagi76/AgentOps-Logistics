import { queryOptions, useMutation, useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'

import { api } from '@/lib/api'

import type { Comparison, Suite, SuiteIn, SuiteRun, SuiteRunDetail } from './types'

const POLL_MS = 2000
const isActive = (status?: string) => status === 'queued' || status === 'running'

export function useSuites() {
  return useQuery({
    queryKey: ['suites'],
    queryFn: async () => (await api.get<Suite[]>('/suites')).data,
  })
}

export function useSuite(id: string | undefined) {
  return useQuery({
    queryKey: ['suites', id],
    queryFn: async () => (await api.get<Suite>(`/suites/${id}`)).data,
    enabled: Boolean(id),
  })
}

export function useSaveSuite(id?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body: SuiteIn) =>
      (id ? await api.put<Suite>(`/suites/${id}`, body) : await api.post<Suite>('/suites', body)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suites'] }),
  })
}

export function useSuiteRuns(params: { suiteId?: string; status?: string; limit?: number } = {}) {
  return useQuery({
    queryKey: ['suite-runs', params.suiteId ?? 'all', params.status ?? 'all', params.limit ?? 'default'],
    queryFn: async () =>
      (await api.get<SuiteRun[]>('/suite-runs', { params: { suite_id: params.suiteId, status: params.status, limit: params.limit } })).data,
    refetchInterval: (query) => (query.state.data?.some((r) => isActive(r.status)) ? POLL_MS : false),
  })
}

/** Completed runs of one suite, to rank agent versions. 100 is the API's limit. */
export const useBenchmarkRuns = (suiteId: string) => useSuiteRuns({ suiteId, status: 'completed', limit: 100 })

const suiteRunDetail = (id: string) =>
  queryOptions({
    queryKey: ['suite-runs', 'detail', id],
    queryFn: async () => (await api.get<SuiteRunDetail>(`/suite-runs/${id}`)).data,
    refetchInterval: (query) => (isActive(query.state.data?.status) ? POLL_MS : false),
  })

export function useSuiteRun(id: string) {
  return useQuery(suiteRunDetail(id))
}

/** Several suite runs as one query: data only once all of them have loaded. */
export function useSuiteRunDetails(ids: string[]) {
  return useQueries({ queries: ids.map(suiteRunDetail), combine: combine<SuiteRunDetail> })
}

export function useLaunchSuite(suiteId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (vars: { agentId: string; repeats: number }) =>
      (await api.post<SuiteRun>(`/suites/${suiteId}/runs`, { agent_config_id: vars.agentId, repeats: vars.repeats }))
        .data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suite-runs'] }),
  })
}

export function useCancelSuiteRun(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => (await api.post<SuiteRun>(`/suite-runs/${id}/cancel`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suite-runs'] }),
  })
}

const comparison = (baseline: string | null, candidate: string | null) =>
  queryOptions({
    queryKey: ['comparisons', baseline, candidate],
    queryFn: async () =>
      (
        await api.get<Comparison>('/comparisons', {
          params: { baseline_suite_run_id: baseline, candidate_suite_run_id: candidate },
        })
      ).data,
    enabled: Boolean(baseline && candidate),
    retry: false,
  })

export function useComparison(baseline: string | null, candidate: string | null) {
  return useQuery(comparison(baseline, candidate))
}

/** Several queries as one: data only once all of them have loaded. */
function combine<T>(results: UseQueryResult<T>[]) {
  return {
    data: results.every((r) => r.data) ? results.map((r) => r.data!) : undefined,
    isPending: results.some((r) => r.isPending),
    isFetching: results.some((r) => r.isFetching),
    error: results.find((r) => r.error)?.error ?? null,
    refetch: () => results.forEach((r) => void r.refetch()),
  }
}

/** Comparisons of [baseline, candidate] pairs. Kept for a while: finished suite runs rarely change. */
export function useComparisons(pairs: [string, string][]) {
  return useQueries({
    queries: pairs.map(([b, c]) => ({ ...comparison(b, c), staleTime: 5 * 60_000 })),
    combine: combine<Comparison>,
  })
}
