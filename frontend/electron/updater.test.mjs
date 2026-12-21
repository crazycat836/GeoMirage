// @vitest-environment node
import { describe, it, expect } from 'vitest'
import updater from './updater.js'

const { isNewerVersion, pickMacAsset, parseDigest, resolveBundle, shq, buildInstallScript } = updater

const DL = 'https://github.com/crazycat836/GeoMirage/releases/download/v0.31.0/'

describe('isNewerVersion', () => {
  it('compares numerically', () => {
    expect(isNewerVersion('v0.31.0', '0.30.0')).toBe(true)
    expect(isNewerVersion('0.30.10', '0.30.9')).toBe(true)
    expect(isNewerVersion('0.30.0', '0.30.0')).toBe(false)
    expect(isNewerVersion('0.29.9', '0.30.0')).toBe(false)
  })
})

describe('pickMacAsset', () => {
  const release = {
    assets: [
      { name: 'GeoMirage-0.31.0-arm64.dmg', browser_download_url: DL + 'GeoMirage-0.31.0-arm64.dmg', size: 1 },
      { name: 'GeoMirage-0.31.0-arm64-mac.zip', browser_download_url: DL + 'GeoMirage-0.31.0-arm64-mac.zip', size: 42, digest: 'sha256:' + 'AB'.repeat(32) },
    ],
  }
  it('picks the zip for this CPU with its digest', () => {
    expect(pickMacAsset(release, 'arm64')).toEqual({
      name: 'GeoMirage-0.31.0-arm64-mac.zip',
      url: DL + 'GeoMirage-0.31.0-arm64-mac.zip',
      size: 42,
      sha256: 'ab'.repeat(32),
    })
    expect(pickMacAsset(release, 'x64')).toBeNull()
  })
  it('refuses a download URL outside this repo', () => {
    const bad = { assets: [{ name: 'x-arm64-mac.zip', browser_download_url: 'https://evil.example/x-arm64-mac.zip' }] }
    expect(pickMacAsset(bad, 'arm64')).toBeNull()
  })
})

describe('parseDigest', () => {
  it('accepts only sha256', () => {
    expect(parseDigest('sha512:abc')).toBeNull()
    expect(parseDigest(undefined)).toBeNull()
  })
})

describe('resolveBundle', () => {
  const exec = '/Applications/GeoMirage.app/Contents/MacOS/GeoMirage'
  it('returns the installed bundle', () => {
    expect(resolveBundle(exec, { canWrite: () => true })).toEqual({ bundle: '/Applications/GeoMirage.app', reason: null })
  })
  it('refuses a read-only folder, the DMG and App Translocation', () => {
    expect(resolveBundle(exec, { canWrite: () => false }).reason).toBe('not_writable')
    expect(resolveBundle('/Volumes/GeoMirage/GeoMirage.app/Contents/MacOS/GeoMirage', { canWrite: () => true }).reason).toBe('not_installed')
    expect(resolveBundle('/private/var/folders/x/AppTranslocation/y/d/GeoMirage.app/Contents/MacOS/GeoMirage', { canWrite: () => true }).reason).toBe('not_installed')
    expect(resolveBundle('/usr/local/bin/electron', { canWrite: () => true }).reason).toBe('not_app_bundle')
  })
})

describe('buildInstallScript', () => {
  it('quotes paths and restores the old bundle on failure', () => {
    expect(shq("a'b")).toBe(`'a'\\''b'`)
    const s = buildInstallScript({ pid: 123, oldApp: "/Applications/Geo Mirage.app", newApp: '/Applications/.geomirage-update/GeoMirage.app', stagingDir: '/Applications/.geomirage-update' })
    expect(s).toContain('kill -0 123')
    expect(s).toContain(`mv '/Applications/Geo Mirage.app' '/Applications/Geo Mirage.app.old'`)
    expect(s).toContain(`else mv '/Applications/Geo Mirage.app.old' '/Applications/Geo Mirage.app'; fi`)
    expect(s).toContain(`open '/Applications/Geo Mirage.app'`)
  })
})
