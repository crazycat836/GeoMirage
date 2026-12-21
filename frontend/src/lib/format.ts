// Shared display-formatting helpers. Precision is a parameter so each
// call site keeps the exact output it had before these were extracted.

import type { StringKey } from '../i18n'
import { fromWgs84, getCoordFormat, toDisplayPair } from './coordFormat'

interface LatLng {
  lat: number
  lng: number
}

export const KM_THRESHOLD_M = 1000

// Display helpers below take WGS84 input and render it in the user's
// coordinate format (datum + axis order, see lib/coordFormat). With the
// default format (WGS84, lat first) the output is unchanged.

/** "25.033000, 121.565400" — plain comma-joined pair. */
export function formatCoord(c: LatLng, precision = 6): string {
  const [a, b] = toDisplayPair(c)
  return `${a.toFixed(precision)}, ${b.toFixed(precision)}`
}

/** One axis of a cardinal coordinate, split for layouts that style the
 *  number and the hemisphere separately: -33.8688 lat → "33.868800", "S". */
export function formatCardinalAxis(
  v: number,
  axis: 'lat' | 'lng',
  precision = 5,
): { value: string; hemisphere: 'N' | 'S' | 'E' | 'W' } {
  // Sign is taken from the rounded value so a coordinate that prints as
  // 0.00000 never reads "°S" / "°W" (-0 >= 0 is true).
  const r = Number(v.toFixed(precision))
  const hemisphere = axis === 'lat' ? (r >= 0 ? 'N' : 'S') : (r >= 0 ? 'E' : 'W')
  return { value: Math.abs(r).toFixed(precision), hemisphere }
}

/** "25.03300°N · 121.56540°E" — dock/waypoint cardinal style. Negative
 *  latitudes read °S and negative longitudes °W, as absolute values. */
export function formatCoordCardinal(c: LatLng, precision = 5): string {
  // Hemisphere letters label each axis, so the order stays lat first; only
  // the datum follows the setting.
  const d = fromWgs84(c, getCoordFormat().system)
  const lat = formatCardinalAxis(d.lat, 'lat', precision)
  const lng = formatCardinalAxis(d.lng, 'lng', precision)
  return `${lat.value}°${lat.hemisphere} · ${lng.value}°${lng.hemisphere}`
}

/** "25.033000°, 121.565400°" — degree-suffixed list-row style. */
export function formatCoordDegrees(c: LatLng, precision = 6): string {
  const [a, b] = toDisplayPair(c)
  return `${a.toFixed(precision)}°, ${b.toFixed(precision)}°`
}

/** Compact "lat,lng" signature for memo/marker identity keys. */
export function coordKey(c: LatLng, precision = 7): string {
  return `${c.lat.toFixed(precision)},${c.lng.toFixed(precision)}`
}

/** "999 m" below the km threshold, "1.23 km" above it. */
export function formatDistanceM(m: number, kmPrecision: 1 | 2 = 2): string {
  if (m >= KM_THRESHOLD_M) return `${(m / KM_THRESHOLD_M).toFixed(kmPrecision)} km`
  return `${Math.round(m)} m`
}

type Translate = (key: StringKey, vars?: Record<string, string | number>) => string

/** Whole minutes as "< 1 min" / "12 min" / "2 h" / "1 h 5 m" (localised). */
function formatMinutes(mins: number, t: Translate): string {
  if (mins < 1) return t('unit.lt_1_min')
  if (mins < 60) return t('unit.min', { n: mins })
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m === 0 ? t('unit.h', { n: h }) : t('unit.h_min', { h, m })
}

/** Coarse duration for estimates: "< 1 min", "12 min", "1 h 5 m". */
export function formatDurationS(totalSeconds: number, t: Translate): string {
  return formatMinutes(Math.round(totalSeconds / 60), t)
}

/** Cooldown length: seconds below a minute, then floored minutes / hours. */
export function formatCooldownS(secs: number, t: Translate): string {
  if (secs < 60) return t('unit.s', { n: Math.max(0, secs) })
  return formatMinutes(Math.floor(secs / 60), t)
}

/** Cooldown countdown: "M:SS" under an hour, "H:MM:SS" from one hour up. */
export function formatCountdown(totalSeconds: number): string {
  const total = Math.round(totalSeconds)
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const pad = (n: number) => n.toString().padStart(2, '0')
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`
}
