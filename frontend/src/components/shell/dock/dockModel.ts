import { SimMode } from '../../../hooks/useSimulation'
import type { StringKey } from '../../../i18n'

type LatLng = { lat: number; lng: number }

/** One row in the dock's waypoint list; id is `wp-<index in waypoints>`. */
export interface ChainPoint {
  id: string
  position: LatLng | null
}

export function toChainPoints(waypoints: readonly LatLng[]): ChainPoint[] {
  return waypoints.map((position, i) => ({ id: `wp-${i}`, position }))
}

/** Index back out of a row id, or null when the id isn't one of ours. */
export function chainIndex(id: string): number | null {
  const m = /^wp-(\d+)$/.exec(id)
  return m ? Number(m[1]) : null
}

/** The dock title names the tab the user picked, not the run state. */
export const MODE_TITLE_KEY: Record<SimMode, StringKey> = {
  [SimMode.Teleport]: 'mode.teleport',
  [SimMode.Navigate]: 'mode.navigate',
  [SimMode.Loop]: 'mode.route',
  [SimMode.MultiStop]: 'mode.multi_stop',
  [SimMode.RandomWalk]: 'mode.random_walk',
  [SimMode.Flower]: 'mode.route',
  [SimMode.Joystick]: 'mode.joystick',
}
