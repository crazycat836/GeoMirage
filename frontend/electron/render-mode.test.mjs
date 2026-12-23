// @vitest-environment node
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import renderMode from './render-mode.js'

const { decideLaunch, normalizePref, createRenderMode, isGpuCrash, isRendererCrash } = renderMode

describe('decideLaunch', () => {
  it('stays on hardware and counts the launch', () => {
    expect(decideLaunch(null, 0)).toEqual({ mode: 'hardware', pending: 1, savePref: null })
  })
  it('switches to software after two launches that never loaded', () => {
    expect(decideLaunch(null, 2)).toEqual({ mode: 'software', pending: 0, savePref: { mode: 'software', auto: true } })
  })
  it('keeps a saved software preference', () => {
    expect(decideLaunch({ mode: 'software', auto: false }, 5).mode).toBe('software')
  })
})

describe('normalizePref', () => {
  it('rejects unknown values', () => {
    expect(normalizePref({ mode: 'gpu' })).toBeNull()
    expect(normalizePref(null)).toBeNull()
    expect(normalizePref({ mode: 'hardware' })).toEqual({ mode: 'hardware', auto: false })
  })
})

describe('createRenderMode', () => {
  it('falls back on the third launch when none loaded, and resets when one does', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-'))
    const rm = createRenderMode(dir)
    expect(rm.startLaunch()).toBe('hardware')
    expect(rm.startLaunch()).toBe('hardware')
    expect(rm.startLaunch()).toBe('software')
    expect(rm.readPref()).toEqual({ mode: 'software', auto: true })

    rm.savePref({ mode: 'hardware', auto: false })
    expect(rm.startLaunch()).toBe('hardware')
    rm.markHealthy()
    expect(rm.startLaunch()).toBe('hardware')
    expect(rm.startLaunch()).toBe('hardware')
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('crash detection', () => {
  it('only counts GPU crashes', () => {
    expect(isGpuCrash({ type: 'GPU', reason: 'crashed' })).toBe(true)
    expect(isGpuCrash({ type: 'GPU', reason: 'clean-exit' })).toBe(false)
    expect(isGpuCrash({ type: 'Utility', reason: 'crashed' })).toBe(false)
    expect(isRendererCrash({ reason: 'oom' })).toBe(false)
    expect(isRendererCrash({ reason: 'crashed' })).toBe(true)
  })
})
