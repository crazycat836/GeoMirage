// In-app update for the packaged macOS app.
//
// electron-updater's macOS path (Squirrel.Mac) only accepts an app signed
// with a Developer ID, and GeoMirage releases are not, so the update is
// done by hand: download the release's `-mac.zip`, check its SHA-256
// against the digest GitHub reports, unpack it next to the installed
// .app, and once the app has quit a small shell script swaps the two
// bundles and opens the new one. Nothing runs on its own: the renderer
// asks for the download and for the install.
//
// Only the helpers at the top are pure; `createMacUpdater` takes its
// side-effecting pieces (fetch, spawn, exec) as arguments so the module
// never imports `electron` and can be unit-tested under plain Node (see
// updater.test.mjs).

const fs = require('fs')
const os = require('os')
const path = require('path')
const crypto = require('crypto')

const REPO = 'crazycat836/GeoMirage'
const LATEST_URL = `https://api.github.com/repos/${REPO}/releases/latest`

function parseVer(s) {
  return String(s).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
}

/** True when version `a` is strictly newer than `b`. */
function isNewerVersion(a, b) {
  const x = parseVer(a)
  const y = parseVer(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  }
  return false
}

/** The zip asset for this CPU from a GitHub release, or null. */
function pickMacAsset(release, arch) {
  const assets = (release && Array.isArray(release.assets)) ? release.assets : []
  const suffix = `-${arch}-mac.zip`
  const hit = assets.find((a) => a && typeof a.name === 'string' && a.name.endsWith(suffix))
  if (!hit || typeof hit.browser_download_url !== 'string') return null
  if (!hit.browser_download_url.startsWith(`https://github.com/${REPO}/releases/download/`)) return null
  return {
    name: hit.name,
    url: hit.browser_download_url,
    size: Number(hit.size) || 0,
    sha256: parseDigest(hit.digest),
  }
}

/** "sha256:<64 hex>" -> lowercase hex, anything else -> null. */
function parseDigest(digest) {
  const m = /^sha256:([0-9a-f]{64})$/i.exec(typeof digest === 'string' ? digest : '')
  return m ? m[1].toLowerCase() : null
}

/**
 * The .app bundle the running binary belongs to, when it can be replaced
 * in place; otherwise null with the reason. A copy started from the
 * mounted DMG or from App Translocation (an un-moved download) can't be.
 */
function resolveBundle(execPath, { canWrite }) {
  const bundle = path.resolve(execPath, '..', '..', '..')
  if (!bundle.endsWith('.app')) return { bundle: null, reason: 'not_app_bundle' }
  if (bundle.includes('/AppTranslocation/') || bundle.startsWith('/Volumes/')) {
    return { bundle: null, reason: 'not_installed' }
  }
  if (!canWrite(path.dirname(bundle)) || !canWrite(bundle)) {
    return { bundle: null, reason: 'not_writable' }
  }
  return { bundle, reason: null }
}

/** Single-quote a string for /bin/bash. */
function shq(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`
}

/**
 * Shell script that waits for `pid` to exit (at most about a minute),
 * swaps `newApp` into `oldApp`'s place, restores the old one if the move
 * fails, and opens whichever bundle ends up there.
 */
function buildInstallScript({ pid, oldApp, newApp, stagingDir }) {
  const old = shq(oldApp)
  const bak = shq(`${oldApp}.old`)
  return [
    '#!/bin/bash',
    `for i in $(seq 1 120); do kill -0 ${Number(pid)} 2>/dev/null || break; sleep 0.5; done`,
    `rm -rf ${bak}`,
    `if mv ${old} ${bak}; then`,
    `  if mv ${shq(newApp)} ${old}; then rm -rf ${bak}; else mv ${bak} ${old}; fi`,
    'fi',
    `rm -rf ${shq(stagingDir)}`,
    `xattr -dr com.apple.quarantine ${old} 2>/dev/null`,
    `open ${old}`,
    '',
  ].join('\n')
}

/**
 * deps:
 *   fetch(url, init)              -> Response (Electron `net.fetch`)
 *   execFile(cmd, args)           -> Promise<{ stdout }>
 *   spawnDetached(cmd, args)      -> void
 *   send(status)                  -> void, status pushed to the renderer
 *   execPath, arch, version, pid  -> from process / app
 *   tmpDir                        -> where the zip is downloaded
 */
function createMacUpdater(deps) {
  const canWrite = (p) => {
    try { fs.accessSync(p, fs.constants.W_OK); return true } catch { return false }
  }
  let ready = null // { version, newApp, stagingDir, bundle }
  let busy = false

  function status() {
    if (deps.platform !== 'darwin' || !deps.packaged) return { supported: false, reason: 'unsupported_platform' }
    const { bundle, reason } = resolveBundle(deps.execPath, { canWrite })
    return bundle ? { supported: true, reason: null } : { supported: false, reason }
  }

  async function fetchLatest() {
    const r = await deps.fetch(LATEST_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': `GeoMirage/${deps.version}` },
    })
    if (!r.ok) throw new Error(`GitHub API ${r.status}`)
    return r.json()
  }

  async function downloadTo(asset, file) {
    const r = await deps.fetch(asset.url, { headers: { 'User-Agent': `GeoMirage/${deps.version}` } })
    if (!r.ok || !r.body) throw new Error(`download ${r.status}`)
    const total = asset.size || Number(r.headers.get('content-length')) || 0
    const hash = crypto.createHash('sha256')
    const out = fs.createWriteStream(file)
    const reader = r.body.getReader()
    let received = 0
    let lastPct = -1
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        hash.update(value)
        received += value.length
        if (!out.write(value)) await new Promise((res) => out.once('drain', res))
        const pct = total ? Math.floor((received / total) * 100) : 0
        if (pct !== lastPct) {
          lastPct = pct
          deps.send({ phase: 'downloading', percent: pct })
        }
      }
    } finally {
      await new Promise((res) => out.end(res))
    }
    return hash.digest('hex')
  }

  async function download() {
    const st = status()
    if (!st.supported) return { ok: false, code: 'UNSUPPORTED', reason: st.reason }
    if (busy) return { ok: false, code: 'BUSY' }
    busy = true
    let started = false
    try {
      const release = await fetchLatest()
      const version = String(release.tag_name || '').replace(/^v/i, '')
      if (!version || !isNewerVersion(version, deps.version)) return { ok: false, code: 'NO_UPDATE' }
      const asset = pickMacAsset(release, deps.arch)
      if (!asset) return { ok: false, code: 'NO_ASSET' }

      // Download in the background; the result arrives as status events.
      started = true
      ;(async () => {
        const { bundle } = resolveBundle(deps.execPath, { canWrite })
        const workDir = fs.mkdtempSync(path.join(deps.tmpDir, 'geomirage-update-'))
        const zip = path.join(workDir, asset.name)
        const stagingDir = path.join(path.dirname(bundle), '.geomirage-update')
        try {
          deps.send({ phase: 'downloading', percent: 0 })
          const sha = await downloadTo(asset, zip)
          deps.send({ phase: 'verifying' })
          if (asset.sha256 && sha !== asset.sha256) throw new Error('checksum mismatch')
          fs.rmSync(stagingDir, { recursive: true, force: true })
          fs.mkdirSync(stagingDir, { recursive: true })
          await deps.execFile('/usr/bin/ditto', ['-x', '-k', zip, stagingDir])
          const appName = fs.readdirSync(stagingDir).find((n) => n.endsWith('.app'))
          if (!appName) throw new Error('no .app in the zip')
          const newApp = path.join(stagingDir, appName)
          const { stdout } = await deps.execFile('/usr/bin/plutil', [
            '-extract', 'CFBundleShortVersionString', 'raw', path.join(newApp, 'Contents', 'Info.plist'),
          ])
          if (String(stdout).trim() !== version) throw new Error(`unexpected version ${String(stdout).trim()}`)
          ready = { version, newApp, stagingDir, bundle }
          deps.send({ phase: 'ready', version })
        } catch (e) {
          fs.rmSync(stagingDir, { recursive: true, force: true })
          deps.send({ phase: 'error', message: String((e && e.message) || e).slice(0, 300) })
        } finally {
          fs.rmSync(workDir, { recursive: true, force: true })
          busy = false
        }
      })()
      return { ok: true, version }
    } catch (e) {
      return { ok: false, code: 'ERROR', message: String((e && e.message) || e).slice(0, 300) }
    } finally {
      if (!started) busy = false
    }
  }

  /** Write the swap script, start it detached, and let the caller quit. */
  function install() {
    if (!ready) return { ok: false }
    const script = path.join(fs.mkdtempSync(path.join(deps.tmpDir, 'geomirage-install-')), 'install.sh')
    fs.writeFileSync(script, buildInstallScript({
      pid: deps.pid, oldApp: ready.bundle, newApp: ready.newApp, stagingDir: ready.stagingDir,
    }), { mode: 0o700 })
    deps.spawnDetached('/bin/bash', [script])
    return { ok: true }
  }

  return { status, download, install }
}

module.exports = {
  LATEST_URL,
  isNewerVersion,
  pickMacAsset,
  parseDigest,
  resolveBundle,
  shq,
  buildInstallScript,
  createMacUpdater,
  defaultTmpDir: () => os.tmpdir(),
}
