// Typed access to the Electron preload bridge (`window.geoMirage`) for the
// render-mode calls. Every member is optional: a browser
// or dev run has no bridge, and an older main process may lack a call.

export type RenderMode = 'hardware' | 'software'

export interface RenderModeInfo {
  /** Mode this launch is running in. */
  current: RenderMode
  /** Mode the next launch will use. */
  saved: RenderMode
  /** True when software mode was turned on automatically after a GPU crash. */
  auto: boolean
}

export interface DesktopBridge {
  getRenderMode?: () => Promise<RenderModeInfo>
  setRenderMode?: (mode: RenderMode) => Promise<{ ok: boolean }>
  relaunch?: () => Promise<void>
}

export function desktopBridge(): DesktopBridge | null {
  return (globalThis as unknown as { geoMirage?: DesktopBridge }).geoMirage ?? null
}
