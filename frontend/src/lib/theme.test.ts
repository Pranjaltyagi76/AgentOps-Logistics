import { afterEach, describe, expect, it, vi } from 'vitest'

import { getPreference, resetPreferences, setPreference } from './preferences'
import { currentTheme, startTheme } from './theme'

const isDark = () => document.documentElement.classList.contains('dark')

describe('preferences and theme', () => {
  afterEach(() => {
    resetPreferences()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('saves a choice, ignores unknown stored values and resets', () => {
    expect(getPreference('overviewDays')).toBe('90')
    setPreference('overviewDays', '30')
    expect(window.localStorage.getItem('agentops.overview.days')).toBe('30')
    window.localStorage.setItem('agentops.overview.days', '12')
    expect(getPreference('overviewDays')).toBe('90')
    setPreference('sidebar', 'collapsed')
    resetPreferences()
    expect(getPreference('sidebar')).toBe('expanded')
  })

  it('still works for this visit when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    setPreference('theme', 'light')
    expect(getPreference('theme')).toBe('light')
  })

  it('applies the theme at once and prints in light', () => {
    const stop = startTheme()
    expect(isDark()).toBe(true)
    setPreference('theme', 'light')
    expect(isDark()).toBe(false)
    setPreference('theme', 'dark')
    window.dispatchEvent(new Event('beforeprint'))
    expect(isDark()).toBe(false)
    window.dispatchEvent(new Event('afterprint'))
    expect(isDark()).toBe(true)
    stop()
  })

  it('follows the device when set to system', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
    expect(currentTheme()).toBe('dark')
    setPreference('theme', 'system')
    expect(currentTheme()).toBe('light')
  })
})
