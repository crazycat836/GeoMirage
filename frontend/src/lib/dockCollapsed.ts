import { useSyncExternalStore } from 'react'
import { STORAGE_KEYS } from './storage-keys'
import { readLS, writeLS } from './local-storage'

// Whether the bottom dock is folded. Shared (rather than local to the dock)
// because the ETA pill offers its own Pause only while the dock's Pause is
// folded away.

// Minimum viewport height below which the dock starts collapsed when the user
// has no saved preference, so a short window still shows some map.
const SHORT_VIEWPORT_PX = 720

// Read the persisted collapse preference. With no saved value, default to
// collapsed on short viewports and expanded otherwise. An explicit user
// choice ('1' / '0') always wins.
function readDockCollapsed(): boolean {
  const v = readLS(STORAGE_KEYS.dockCollapsed)
  if (v === '1') return true
  if (v === '0') return false
  return typeof window !== 'undefined' && window.innerHeight < SHORT_VIEWPORT_PX
}

let collapsed: boolean | null = null
const listeners = new Set<() => void>()

function get(): boolean {
  if (collapsed === null) collapsed = readDockCollapsed()
  return collapsed
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Fold or unfold the dock. `persist` saves it as the user's preference. */
export function setDockCollapsed(next: boolean, persist = false): void {
  if (persist) writeLS(STORAGE_KEYS.dockCollapsed, next ? '1' : '0')
  if (get() === next) return
  collapsed = next
  listeners.forEach((fn) => fn())
}

export function useDockCollapsed(): boolean {
  return useSyncExternalStore(subscribe, get, get)
}
