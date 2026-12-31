import { useSyncExternalStore } from 'react'

import { getPreference, subscribePreferences } from './preferences'

export type Theme = 'dark' | 'light'

const systemQuery = () => window.matchMedia?.('(prefers-color-scheme: light)')

/** The theme on screen; "system" follows the device. */
export function currentTheme(): Theme {
  const choice = getPreference('theme')
  if (choice === 'system') return systemQuery()?.matches ? 'light' : 'dark'
  return choice
}

function subscribe(callback: () => void): () => void {
  const system = systemQuery()
  const stop = subscribePreferences(callback)
  system?.addEventListener('change', callback)
  return () => {
    stop()
    system?.removeEventListener('change', callback)
  }
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme)
}

function show(theme: Theme) {
  const root = document.documentElement
  // Without transitions: fading colours would be caught halfway by a printout.
  root.classList.add('switching-theme')
  root.classList.toggle('dark', theme === 'dark')
  void root.offsetHeight // applies the new colours before transitions come back
  root.classList.remove('switching-theme')
  const background = getComputedStyle(root).getPropertyValue('--background').trim()
  if (background) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background)
}

/** Keeps the page in the chosen theme. Printing always uses the light one, which suits paper. */
export function startTheme(): () => void {
  const apply = () => show(currentTheme())
  const print = () => show('light')
  apply()
  const stop = subscribe(apply)
  window.addEventListener('beforeprint', print)
  window.addEventListener('afterprint', apply)
  return () => {
    stop()
    window.removeEventListener('beforeprint', print)
    window.removeEventListener('afterprint', apply)
  }
}
