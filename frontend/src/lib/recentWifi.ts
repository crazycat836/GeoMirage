/**
 * Remembered WiFi iPhone addresses, kept per network.
 *
 * The same iPhone gets a different IPv4 on every WiFi, so one saved IP
 * went stale as soon as the user changed networks. Entries are keyed by
 * (network, ip); the network is this computer's /24 at the time of the
 * successful connection, so switching networks no longer overwrites the
 * address from the previous one.
 */

import { STORAGE_KEYS } from './storage-keys'
import { readJSON, readLS, writeJSON } from './local-storage'

export interface RecentWifiEntry {
  ip: string
  port: number
  /** Device name at connect time ('' when unknown). */
  name: string
  /** e.g. "192.168.1.0/24"; '' when the network could not be read. */
  network: string
  /** epoch ms */
  lastUsed: number
}

export const RECENT_WIFI_MAX = 10

function isEntry(v: unknown): v is RecentWifiEntry {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return typeof o.ip === 'string' && typeof o.port === 'number'
    && typeof o.name === 'string' && typeof o.network === 'string'
    && typeof o.lastUsed === 'number'
}

export function loadRecentWifi(): RecentWifiEntry[] {
  const raw = readJSON(STORAGE_KEYS.recentWifi)
  if (Array.isArray(raw)) return raw.filter(isEntry)
  // First run after the upgrade: carry over the single saved IP.
  const ip = readLS(STORAGE_KEYS.tunnelIp)?.trim()
  if (!ip) return []
  const port = parseInt(readLS(STORAGE_KEYS.tunnelPort) || '', 10)
  return [{ ip, port: Number.isFinite(port) ? port : 49152, name: '', network: '', lastUsed: 0 }]
}

function save(list: RecentWifiEntry[]): RecentWifiEntry[] {
  const trimmed = [...list].sort((a, b) => b.lastUsed - a.lastUsed).slice(0, RECENT_WIFI_MAX)
  writeJSON(STORAGE_KEYS.recentWifi, trimmed)
  return trimmed
}

/** Record a successful connection; replaces the same IP on the same network. */
export function rememberWifi(entry: Omit<RecentWifiEntry, 'lastUsed'>, now = Date.now()): RecentWifiEntry[] {
  const rest = loadRecentWifi().filter((e) => !(e.ip === entry.ip && e.network === entry.network))
  return save([{ ...entry, lastUsed: now }, ...rest])
}

export function forgetWifi(ip: string, network: string): RecentWifiEntry[] {
  return save(loadRecentWifi().filter((e) => !(e.ip === ip && e.network === network)))
}

/** Drop every entry saved under a device name (used when unpairing). */
export function forgetWifiByName(name: string): RecentWifiEntry[] {
  if (!name) return loadRecentWifi()
  return save(loadRecentWifi().filter((e) => e.name !== name))
}

/** Split into the current network's entries and everything else. */
export function groupRecentWifi(list: RecentWifiEntry[], currentNetwork: string | null) {
  const current: RecentWifiEntry[] = []
  const others: RecentWifiEntry[] = []
  for (const e of list) {
    if (currentNetwork && e.network === currentNetwork) current.push(e)
    else others.push(e)
  }
  return { current, others }
}
