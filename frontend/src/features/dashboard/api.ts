import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'
import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']
export type Dashboard = Schemas['DashboardOut']
export type Kpi = Schemas['KpiOut']
export type Trends = Schemas['TrendsOut']
export type Failures = Schemas['FailurePageOut']

/** Whose runs count: seeded demo runs and runs launched by demo viewers can be left out. */
export interface Scope {
  include_demo: boolean
  include_visitors: boolean
}

export const PERIODS = [
  { days: 7, bucket: 'day', label: '7 days' },
  { days: 30, bucket: 'day', label: '30 days' },
  { days: 90, bucket: 'week', label: '90 days' },
  { days: 365, bucket: 'week', label: '1 year' },
] as const
export type Period = (typeof PERIODS)[number]

export function useDashboard(scope: Scope) {
  return useQuery({
    queryKey: ['dashboard', 'summary', scope],
    placeholderData: keepPreviousData,
    queryFn: async () => (await api.get<Dashboard>('/dashboard/summary', { params: scope })).data,
  })
}

export function useTrends({ days, bucket }: Period, scope: Scope) {
  const params = { days, bucket, ...scope }
  return useQuery({
    queryKey: ['dashboard', 'trends', params],
    placeholderData: keepPreviousData,
    queryFn: async () => (await api.get<Trends>('/dashboard/trends', { params })).data,
  })
}

export function useFailures(filters: Scope & { days: number; severity?: string; main_only?: boolean; limit: number }) {
  return useQuery({
    queryKey: ['failures', filters],
    placeholderData: keepPreviousData,
    queryFn: async () => (await api.get<Failures>('/failures', { params: filters })).data,
  })
}
