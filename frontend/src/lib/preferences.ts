import { useSyncExternalStore } from 'react'

/** Choices kept in this browser only. The first option of each is the default. */
export const PREFERENCES = {
  /** Also read by the inline script in index.html, so the page never flashes the wrong theme. */
  theme: { key: 'agentops.theme', options: ['dark', 'light', 'system'] },
  sidebar: { key: 'agentops.sidebar', options: ['expanded', 'collapsed'] },
  overviewDays: { key: 'agentops.overview.days', options: ['90', '7', '30', '365'] },
  overviewVisitors: { key: 'agentops.overview.visitors', options: ['0', '1'] },
} as const

export type PreferenceName = keyof typeof PREFERENCES
export type PreferenceValue<N extends PreferenceName> = (typeof PREFERENCES)[N]['options'][number]

const CHANGE_EVENT = 'agentops:preferences'
/** Used when storage is blocked; choices then last until the page reloads. */
const fallback = new Map<string, string>()

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? fallback.get(key) ?? null
  } catch {
    return fallback.get(key) ?? null
  }
}

export function getPreference<N extends PreferenceName>(name: N): PreferenceValue<N> {
  const { key, options } = PREFERENCES[name]
  const stored = read(key)
  return (options as readonly string[]).includes(stored ?? '') ? (stored as PreferenceValue<N>) : options[0]
}

export function setPreference<N extends PreferenceName>(name: N, value: PreferenceValue<N>): void {
  const { key } = PREFERENCES[name]
  try {
    window.localStorage.setItem(key, value)
    fallback.delete(key)
  } catch {
    fallback.set(key, value)
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function resetPreferences(): void {
  for (const { key } of Object.values(PREFERENCES)) {
    fallback.delete(key)
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Blocked storage holds nothing to remove.
    }
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/** Also reacts to changes made in another tab. */
export function subscribePreferences(callback: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback)
    window.removeEventListener('storage', callback)
  }
}

export function usePreference<N extends PreferenceName>(name: N) {
  const value = useSyncExternalStore(subscribePreferences, () => getPreference(name))
  return [value, (next: PreferenceValue<N>) => setPreference(name, next)] as const
}
