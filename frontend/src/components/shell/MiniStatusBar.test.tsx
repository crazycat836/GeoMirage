// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, screen } from '@testing-library/react'
import MiniStatusBar from './MiniStatusBar'

const h = vi.hoisted(() => ({
  derived: { currentPos: null as { lat: number; lng: number } | null, isRunning: false },
}))

vi.mock('../../i18n', () => {
  const t = (k: string) => k
  return { useT: () => t, useI18n: () => ({ lang: 'en' }) }
})
vi.mock('../../contexts/SimContext', () => ({
  useSimState: () => ({ backendPositionSynced: true }),
  useSimActions: () => ({ handleRestore: vi.fn() }),
}))
vi.mock('../../contexts/SimDerivedContext', () => ({ useSimDerived: () => h.derived }))
vi.mock('../../contexts/DeviceContext', () => ({ useDeviceContext: () => ({ connectedDevices: [] }) }))
vi.mock('../../contexts/ConnectionHealthContext', () => ({ useConnectionHealth: () => ({ device: 'ok' }) }))
vi.mock('../../hooks/useReverseGeocode', () => ({ useReverseGeocode: () => ({ countryCode: null, country: null }) }))
vi.mock('../../hooks/useWeather', () => ({ useWeather: () => null }))
vi.mock('./WeatherChip', () => ({ default: () => null }))

afterEach(cleanup)

describe('MiniStatusBar live position', () => {
  it('shows the coordinate on one line, as the copy button copies it', () => {
    h.derived = { currentPos: { lat: -33.8688, lng: 151.2093 }, isRunning: false }
    render(<MiniStatusBar />)
    expect(screen.getByText('-33.868800, 151.209300')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'status.copy_coord' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'status.restore' })).toBeTruthy()
  })

  it('without a position says so and offers nothing to copy', () => {
    h.derived = { currentPos: null, isRunning: false }
    render(<MiniStatusBar />)
    expect(screen.getByText('status.no_position_title')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
