import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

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

/** One health check as this browser saw it. `ms` is the full round trip, network included. */
export interface HealthCheck {
  at: number
  ms: number
  api: CheckState
  db: CheckState
}

const KEEP_CHECKS = 40
let checks: readonly HealthCheck[] = []
const listeners = new Set<() => void>()

function record(started: number, error: unknown) {
  const states = checkStates({ isPending: false, error })
  checks = [...checks, { at: Date.now(), ms: Math.round(performance.now() - started), ...states }].slice(-KEEP_CHECKS)
  listeners.forEach((notify) => notify())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The checks made since this tab was opened, oldest first. The server keeps no history. */
export function useHealthChecks(): readonly HealthCheck[] {
  return useSyncExternalStore(subscribe, () => checks)
}

export async function fetchHealth(): Promise<HealthResponse> {
  const started = performance.now()
  try {
    const { data } = await api.get<HealthResponse>('/health')
    record(started, null)
    return data
  } catch (error) {
    record(started, error)
    throw error
  }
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
