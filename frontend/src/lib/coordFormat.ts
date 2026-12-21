/**
 * Coordinate format preference: which datum (WGS84 / GCJ-02 / BD-09) and
 * which axis order coordinates are shown, copied and typed in.
 *
 * Everything the app stores or sends to the backend stays WGS84 — the map,
 * bookmarks, routes, GPX and backups. Only the text the user reads or types
 * goes through `toDisplay` / `fromInput`.
 *
 * GCJ-02 is the offset datum used by Chinese map apps (Amap, Tencent);
 * BD-09 is Baidu's further offset on top of GCJ-02. The conversions are the
 * widely published approximations; GCJ-02 → WGS84 is solved iteratively and
 * is accurate to well under a metre.
 */

import { useSyncExternalStore } from 'react'
import { STORAGE_KEYS } from './storage-keys'
import { readJSON, writeJSON } from './local-storage'

export type CoordSystem = 'wgs84' | 'gcj02' | 'bd09'
export type CoordOrder = 'latlng' | 'lnglat'

export interface CoordFormat {
  system: CoordSystem
  order: CoordOrder
}

export interface LatLng {
  lat: number
  lng: number
}

export const DEFAULT_COORD_FORMAT: CoordFormat = { system: 'wgs84', order: 'latlng' }

// ── Datum conversion ────────────────────────────────────────────────────

const A = 6378245.0
const EE = 0.00669342162296594323
const X_PI = (Math.PI * 3000.0) / 180.0

/** GCJ-02 is only defined inside (roughly) mainland China's bounding box;
 *  outside it the offset is zero. */
function outOfChina(c: LatLng): boolean {
  return c.lng < 72.004 || c.lng > 137.8347 || c.lat < 0.8293 || c.lat > 55.8271
}

function transformLat(x: number, y: number): number {
  let r = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  r += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0
  r += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0
  r += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0
  return r
}

function transformLng(x: number, y: number): number {
  let r = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  r += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0
  r += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0
  r += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0
  return r
}

export function wgs84ToGcj02(c: LatLng): LatLng {
  if (outOfChina(c)) return { lat: c.lat, lng: c.lng }
  let dLat = transformLat(c.lng - 105.0, c.lat - 35.0)
  let dLng = transformLng(c.lng - 105.0, c.lat - 35.0)
  const radLat = (c.lat / 180.0) * Math.PI
  let magic = Math.sin(radLat)
  magic = 1 - EE * magic * magic
  const sqrtMagic = Math.sqrt(magic)
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * Math.PI)
  dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * Math.PI)
  return { lat: c.lat + dLat, lng: c.lng + dLng }
}

export function gcj02ToWgs84(c: LatLng): LatLng {
  if (outOfChina(c)) return { lat: c.lat, lng: c.lng }
  // Fixed-point iteration: find w such that wgs84ToGcj02(w) == c.
  let w = { lat: c.lat, lng: c.lng }
  for (let i = 0; i < 10; i++) {
    const g = wgs84ToGcj02(w)
    const dLat = g.lat - c.lat
    const dLng = g.lng - c.lng
    w = { lat: w.lat - dLat, lng: w.lng - dLng }
    if (Math.abs(dLat) < 1e-9 && Math.abs(dLng) < 1e-9) break
  }
  return w
}

export function gcj02ToBd09(c: LatLng): LatLng {
  const z = Math.sqrt(c.lng * c.lng + c.lat * c.lat) + 0.00002 * Math.sin(c.lat * X_PI)
  const theta = Math.atan2(c.lat, c.lng) + 0.000003 * Math.cos(c.lng * X_PI)
  return { lat: z * Math.sin(theta) + 0.006, lng: z * Math.cos(theta) + 0.0065 }
}

export function bd09ToGcj02(c: LatLng): LatLng {
  const x = c.lng - 0.0065
  const y = c.lat - 0.006
  const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI)
  const theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI)
  return { lat: z * Math.sin(theta), lng: z * Math.cos(theta) }
}

/** WGS84 → the chosen datum. */
export function fromWgs84(c: LatLng, system: CoordSystem): LatLng {
  if (system === 'gcj02') return wgs84ToGcj02(c)
  if (system === 'bd09') return gcj02ToBd09(wgs84ToGcj02(c))
  return { lat: c.lat, lng: c.lng }
}

/** The chosen datum → WGS84. */
export function toWgs84(c: LatLng, system: CoordSystem): LatLng {
  if (system === 'gcj02') return gcj02ToWgs84(c)
  if (system === 'bd09') return gcj02ToWgs84(bd09ToGcj02(c))
  return { lat: c.lat, lng: c.lng }
}

// ── Preference store ────────────────────────────────────────────────────

function isFormat(v: unknown): v is CoordFormat {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (o.system === 'wgs84' || o.system === 'gcj02' || o.system === 'bd09')
    && (o.order === 'latlng' || o.order === 'lnglat')
}

let current: CoordFormat = (() => {
  const saved = readJSON(STORAGE_KEYS.coordFormat)
  return isFormat(saved) ? saved : DEFAULT_COORD_FORMAT
})()
const listeners = new Set<() => void>()

export function getCoordFormat(): CoordFormat {
  return current
}

export function setCoordFormat(next: CoordFormat): void {
  current = { system: next.system, order: next.order }
  writeJSON(STORAGE_KEYS.coordFormat, current)
  listeners.forEach((l) => l())
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

/** React binding: re-renders the caller when the preference changes. */
export function useCoordFormat(): CoordFormat {
  return useSyncExternalStore(subscribe, getCoordFormat, getCoordFormat)
}

// ── Display / input helpers ─────────────────────────────────────────────

/** WGS84 → the [first, second] numbers to show, in the chosen datum and
 *  axis order. */
export function toDisplayPair(c: LatLng, fmt: CoordFormat = current): [number, number] {
  const d = fromWgs84(c, fmt.system)
  return fmt.order === 'lnglat' ? [d.lng, d.lat] : [d.lat, d.lng]
}

/** Two numbers the user typed, in the chosen axis order and datum → WGS84.
 *  Returns null when the pair is out of range. */
export function fromInputPair(first: number, second: number, fmt: CoordFormat = current): LatLng | null {
  const [lat, lng] = fmt.order === 'lnglat' ? [second, first] : [first, second]
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  return toWgs84({ lat, lng }, fmt.system)
}

/** Short label for the active format, e.g. "GCJ-02 · lng, lat". Empty for
 *  the default so the default UI stays unchanged. */
export function coordFormatBadge(fmt: CoordFormat = current): string {
  if (fmt.system === 'wgs84' && fmt.order === 'latlng') return ''
  const sys = fmt.system === 'gcj02' ? 'GCJ-02' : fmt.system === 'bd09' ? 'BD-09' : 'WGS84'
  return `${sys} · ${fmt.order === 'lnglat' ? 'lng, lat' : 'lat, lng'}`
}
