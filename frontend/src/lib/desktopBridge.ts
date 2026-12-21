// Typed access to the Electron preload bridge (`window.geoMirage`) for the
// render-mode and in-app update calls. Every member is optional: a browser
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

export type UpdateUnsupportedReason =
  | 'unsupported_platform' | 'not_app_bundle' | 'not_installed' | 'not_writable'

export interface UpdateSupport {
  supported: boolean
  reason: UpdateUnsupportedReason | null
}

export type UpdateStatus =
  | { phase: 'downloading'; percent: number }
  | { phase: 'verifying' }
  | { phase: 'ready'; version: string }
  | { phase: 'error'; message: string }

export interface UpdateDownloadResult {
  ok: boolean
  version?: string
  code?: 'UNSUPPORTED' | 'BUSY' | 'NO_UPDATE' | 'NO_ASSET' | 'ERROR'
  message?: string
}

export interface DesktopBridge {
  getRenderMode?: () => Promise<RenderModeInfo>
  setRenderMode?: (mode: RenderMode) => Promise<{ ok: boolean }>
  relaunch?: () => Promise<void>
  updateSupported?: () => Promise<UpdateSupport>
  updateDownload?: () => Promise<UpdateDownloadResult>
  updateInstall?: () => Promise<{ ok: boolean }>
  onUpdateStatus?: (cb: (status: UpdateStatus) => void) => () => void
}

export function desktopBridge(): DesktopBridge | null {
  return (globalThis as unknown as { geoMirage?: DesktopBridge }).geoMirage ?? null
}
