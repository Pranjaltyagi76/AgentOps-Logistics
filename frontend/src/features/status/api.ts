import { useQuery } from '@tanstack/react-query'

import { api, toApiError } from '@/lib/api'

// Hand-written for Phase 0; replaced by types generated from /openapi.json later.
export interface HealthResponse {
  status: 'ok'
  db: 'ok'
}

export interface VersionResponse {
  name: string
  version: string
  git_sha: string
  environment: string
}

export async function fetchHealth(): Promise<HealthResponse> {
  const { data } = await api.get<HealthResponse>('/health')
  return data
}

export async function fetchVersion(): Promise<VersionResponse> {
  const { data } = await api.get<VersionResponse>('/version')
  return data
}

export function useHealth(refetchInterval = 15_000) {
  return useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    refetchInterval,
    retry: false,
  })
}

export type CheckState = 'loading' | 'ok' | 'down' | 'unreachable'

/** The latest check decides: after a failed one, the previous good answer no longer counts. */
export function checkStates(health: { isPending: boolean; error: unknown }): { api: CheckState; db: CheckState } {
  if (health.isPending) return { api: 'loading', db: 'loading' }
  if (!health.error) return { api: 'ok', db: 'ok' }
  // A 503 means the API answered but its database did not; no status means no API at all.
  if (toApiError(health.error).status === null) return { api: 'unreachable', db: 'unreachable' }
  return { api: 'ok', db: 'down' }
}

export function useVersion() {
  return useQuery({ queryKey: ['version'], queryFn: fetchVersion, retry: false })
}
