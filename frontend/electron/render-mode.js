// Render mode (hardware vs software) and the boot-health marker that
// switches to software rendering when the GPU keeps crashing. Kept free of
// any `electron` import so it can be unit-tested under plain Node (see
// render-mode.test.mjs); main.js passes in the folder and calls Electron.
//
// Some machines (old or broken GPU drivers, VMs, remote desktop) kill the
// GPU process so early that the window stays black and no Electron event
// fires. Every launch in hardware mode bumps `pending`; a loaded page
// resets it. Two launches in a row that never loaded switch the saved
// mode to software, and so does a GPU or renderer crash while running.

const fs = require('fs')
const path = require('path')

const BOOT_FAIL_THRESHOLD = 2

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function writeJson(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(value), 'utf8')
    return true
  } catch (e) {
    console.error('[render-mode] write failed:', file, e && e.message)
    return false
  }
}

/** Saved preference: { mode: 'hardware' | 'software', auto: boolean } or null. */
function normalizePref(raw) {
  if (!raw || (raw.mode !== 'hardware' && raw.mode !== 'software')) return null
  return { mode: raw.mode, auto: raw.auto === true }
}

/**
 * Pure decision for one launch.
 * Returns the mode to use, the next `pending` count, and the preference to
 * save (null when it does not change).
 */
function decideLaunch(pref, pending, threshold = BOOT_FAIL_THRESHOLD) {
  const mode = pref ? pref.mode : 'hardware'
  if (mode === 'software') return { mode, pending: 0, savePref: null }
  if (pending >= threshold) {
    return { mode: 'software', pending: 0, savePref: { mode: 'software', auto: true } }
  }
  return { mode: 'hardware', pending: pending + 1, savePref: null }
}

function createRenderMode(dir) {
  const prefFile = path.join(dir, 'render-mode.json')
  const bootFile = path.join(dir, 'boot-state.json')

  function readPref() {
    return normalizePref(readJson(prefFile))
  }

  function savePref(pref) {
    return writeJson(prefFile, pref)
  }

  /** Call once, before `app.ready`. Returns the mode for this launch. */
  function startLaunch() {
    const boot = readJson(bootFile)
    const pending = Number(boot && boot.pending) || 0
    const decision = decideLaunch(readPref(), pending)
    if (decision.savePref) {
      console.warn(`[render-mode] ${pending} launches never loaded in hardware mode, switching to software rendering`)
      savePref(decision.savePref)
    }
    writeJson(bootFile, { pending: decision.pending })
    return decision.mode
  }

  /** The page loaded: this launch is healthy. */
  function markHealthy() {
    writeJson(bootFile, { pending: 0 })
  }

  return { readPref, savePref, startLaunch, markHealthy }
}

// `child-process-gone` / `render-process-gone` reasons that mean a crash
// rather than a normal shutdown or an out-of-memory kill.
const GPU_CRASH_REASONS = ['crashed', 'killed', 'launch-failed', 'abnormal-exit', 'integrity-failure']
const RENDERER_CRASH_REASONS = ['crashed', 'launch-failed', 'abnormal-exit', 'integrity-failure']

function isGpuCrash(details) {
  return !!details && details.type === 'GPU' && GPU_CRASH_REASONS.includes(details.reason)
}

function isRendererCrash(details) {
  return !!details && RENDERER_CRASH_REASONS.includes(details.reason)
}

module.exports = {
  BOOT_FAIL_THRESHOLD,
  normalizePref,
  decideLaunch,
  createRenderMode,
  isGpuCrash,
  isRendererCrash,
}
