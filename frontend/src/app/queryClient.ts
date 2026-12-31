import { QueryClient } from '@tanstack/react-query'

import { toApiError } from '@/lib/api'

/** Retries network and server problems, but not a definite "no" such as 404 or 422. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  const { status } = toApiError(error)
  if (status !== null && status >= 400 && status < 500 && status !== 408 && status !== 429) return false
  return failureCount < 3
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 10_000, refetchOnWindowFocus: false, retry: shouldRetry },
    },
  })
}
