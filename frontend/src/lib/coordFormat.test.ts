// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  bd09ToGcj02, fromInputPair, fromWgs84, gcj02ToBd09, gcj02ToWgs84,
  toDisplayPair, toWgs84, wgs84ToGcj02,
} from './coordFormat'
import { parseBulkCoords } from './parseBulkCoords'

// Tiananmen, WGS84. Reference GCJ-02 / BD-09 values from the widely used
// coordtransform implementation.
const WGS = { lat: 39.908692, lng: 116.397477 }

describe('datum conversion', () => {
  it('offsets WGS84 to GCJ-02 inside China by a few hundred metres', () => {
    const g = wgs84ToGcj02(WGS)
    expect(g.lat).toBeCloseTo(39.910096, 5)
    expect(g.lng).toBeCloseTo(116.403719, 5)
  })

  it('round-trips GCJ-02 back to WGS84 within 1e-7 degrees', () => {
    const back = gcj02ToWgs84(wgs84ToGcj02(WGS))
    expect(back.lat).toBeCloseTo(WGS.lat, 7)
    expect(back.lng).toBeCloseTo(WGS.lng, 7)
  })

  it('round-trips BD-09 through GCJ-02', () => {
    const g = wgs84ToGcj02(WGS)
    const b = gcj02ToBd09(g)
    const g2 = bd09ToGcj02(b)
    expect(g2.lat).toBeCloseTo(g.lat, 6)
    expect(g2.lng).toBeCloseTo(g.lng, 6)
    const w = toWgs84(fromWgs84(WGS, 'bd09'), 'bd09')
    expect(w.lat).toBeCloseTo(WGS.lat, 6)
    expect(w.lng).toBeCloseTo(WGS.lng, 6)
  })

  it('leaves coordinates outside China unchanged for GCJ-02', () => {
    const tokyo = { lat: 35.658034, lng: 139.701636 }
    expect(wgs84ToGcj02(tokyo)).toEqual(tokyo)
  })
})

describe('display and input', () => {
  it('swaps the axis order for lng-first display', () => {
    expect(toDisplayPair({ lat: 25, lng: 121 }, { system: 'wgs84', order: 'lnglat' })).toEqual([121, 25])
  })

  it('reads a lng-first pair and rejects out-of-range values', () => {
    expect(fromInputPair(121.5, 25.0, { system: 'wgs84', order: 'lnglat' })).toEqual({ lat: 25.0, lng: 121.5 })
    expect(fromInputPair(121.5, 25.0, { system: 'wgs84', order: 'latlng' })).toBeNull()
  })

  it('bulk paste converts each line to WGS84 using the format', () => {
    const g = wgs84ToGcj02(WGS)
    const res = parseBulkCoords(`${g.lng}, ${g.lat} 天安門`, { system: 'gcj02', order: 'lnglat' })
    expect(res.errors).toEqual([])
    expect(res.ok[0].lat).toBeCloseTo(WGS.lat, 6)
    expect(res.ok[0].lng).toBeCloseTo(WGS.lng, 6)
    expect(res.ok[0].name).toBe('天安門')
  })
})
