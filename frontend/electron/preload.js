const { contextBridge, ipcRenderer } = require('electron')

// Preload script runs with `sandbox: true` so the full `node:*` surface
// isn't available — keep this file to the minimum safe surface.
//
// Exposes these renderer-visible values:
//   - version:         the app version, forwarded via `additionalArguments`
//                      so the UI can read it synchronously (non-sensitive,
//                      argv exposure is fine).
//   - getSessionToken: async accessor for the session-scoped auth token
//                      held by the main process. Resolved over the
//                      `session:get-token` IPC channel so the value never
//                      lands on `process.argv` (visible to other same-user
//                      processes via `ps aux` / `/proc/<pid>/cmdline`).
//                      Used as the X-GPS-Token header for REST calls and
//                      the first frame of every WebSocket connection.
//   - getBackendPhase / onBackendPhase: the packaged backend's start-up
//                      phase ('awaiting_auth' | 'starting' | 'exited', or
//                      null in dev), so the UI can show a neutral "waiting
//                      for the administrator password" state at launch.
//   - getRenderMode / setRenderMode / relaunch: hardware acceleration
//                      preference (takes effect after a relaunch).
//   - updateSupported / updateDownload / updateInstall / onUpdateStatus:
//                      in-app update of the packaged macOS app (see
//                      updater.js). Each maps to one `ipcMain.handle`.
function readArg(prefix) {
  const hit = (process.argv || []).find((a) => a.startsWith(prefix))
  return hit ? hit.slice(prefix.length) : ''
}

contextBridge.exposeInMainWorld('geoMirage', {
  version: readArg('--gps-version='),
  // 'zh' | 'en' picked by main from the OS preferred-language list (same
  // rule as the administrator-password prompt). Non-sensitive, so argv.
  systemLang: readArg('--gps-lang='),
  getSessionToken: () => ipcRenderer.invoke('session:get-token'),
  getBackendPhase: () => ipcRenderer.invoke('backend:get-phase'),
  onBackendPhase: (cb) => {
    const handler = (_event, phase) => cb(phase)
    ipcRenderer.on('backend:phase', handler)
    return () => ipcRenderer.removeListener('backend:phase', handler)
  },
  getRenderMode: () => ipcRenderer.invoke('render-mode:get'),
  setRenderMode: (mode) => ipcRenderer.invoke('render-mode:set', mode),
  relaunch: () => ipcRenderer.invoke('app:relaunch'),
  updateSupported: () => ipcRenderer.invoke('update:supported'),
  updateDownload: () => ipcRenderer.invoke('update:download'),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (cb) => {
    const handler = (_event, status) => cb(status)
    ipcRenderer.on('update:status', handler)
    return () => ipcRenderer.removeListener('update:status', handler)
  },
})
