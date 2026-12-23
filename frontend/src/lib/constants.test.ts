import { describe, expect, it } from 'vitest'
import { DEFAULT_RANDOM_WALK_RADIUS, DEFAULT_WP_GEN_RADIUS, RADIUS_PRESETS } from './constants'

describe('radius defaults', () => {
  // The picker only offers the presets: any other default opens with
  // nothing selected.
  it.each([DEFAULT_RANDOM_WALK_RADIUS, DEFAULT_WP_GEN_RADIUS])('%i m is a preset', (radius) => {
    expect(RADIUS_PRESETS).toContain(radius)
  })
})
