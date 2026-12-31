import { describe, expect, it } from 'vitest'

import { ApiError, isMissing } from '@/lib/api'

import { shouldRetry } from './queryClient'

const error = (status: number | null) => new ApiError({ code: 'x', message: 'x', status })

describe('query retries', () => {
  it('gives up at once on a bad link but retries server and network problems', () => {
    expect(shouldRetry(0, error(404))).toBe(false)
    expect(shouldRetry(0, error(422))).toBe(false)
    expect(shouldRetry(0, error(429))).toBe(true)
    expect(shouldRetry(0, error(503))).toBe(true)
    expect(shouldRetry(0, error(null))).toBe(true)
    expect(shouldRetry(3, error(503))).toBe(false)
  })

  it('treats a malformed ID like a missing item', () => {
    expect(isMissing(error(404))).toBe(true)
    expect(isMissing(error(422))).toBe(true)
    expect(isMissing(error(500))).toBe(false)
  })
})
