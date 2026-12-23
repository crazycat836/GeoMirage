// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, fireEvent, screen } from '@testing-library/react'
import ModeControls, { TeleportStats } from './ModeControls'
import JoystickPanel from './JoystickPanel'
import { SimMode } from '../../../hooks/useSimulation'
import { I18nProvider } from '../../../i18n'
import { STRINGS } from '../../../i18n/strings'

const setLoopLapCount = vi.fn()
const handleStart = vi.fn(() => new Promise<void>(() => {}))
const simState = {
  mode: SimMode.Loop as SimMode,
  loopLapCount: 3 as number | null,
  waypoints: [] as { lat: number; lng: number }[],
  customSpeedKmh: null,
  moveMode: 'walking',
  pauseMultiStop: { enabled: false, min: 5, max: 20 },
}

vi.mock('../../../contexts/SimContext', () => ({
  useSimState: () => simState,
  useSimActions: () => ({ setLoopLapCount: (v: number | null) => setLoopLapCount(v), joystickInput: vi.fn(), handleStart, setPauseMultiStop: vi.fn() }),
}))
vi.mock('../../../contexts/SimDerivedContext', () => ({
  useSimDerived: () => ({ currentPos: null, destPos: null }),
}))
vi.mock('../../../contexts/SimSettingsContext', () => ({
  JOYSTICK_SENSITIVITY_DEFAULT: 3,
  JOYSTICK_SENSITIVITY_MIN: 1,
  JOYSTICK_SENSITIVITY_MAX: 5,
  useSimSettings: () => ({
    autoJitter: false,
    setAutoJitter: vi.fn(),
    joystickSensitivity: 3,
    setJoystickSensitivity: vi.fn(),
  }),
}))

vi.mock('../../../contexts/ConnectionHealthContext', () => ({
  useConnectionHealth: () => ({ canOperate: true }),
}))

vi.mock('./ActionGroup', () => ({ default: () => null }))

afterEach(() => {
  cleanup()
  setLoopLapCount.mockClear()
  handleStart.mockClear()
  simState.loopLapCount = 3
  simState.waypoints = []
})

function label(key: keyof typeof STRINGS): string {
  const lang = navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
  return STRINGS[key][lang]
}

function renderMode(mode: SimMode, ui = <ModeControls />) {
  simState.mode = mode
  render(<I18nProvider>{ui}</I18nProvider>)
}

const endless = () => screen.getByRole('switch', { name: label('dock.endless') })

describe('dock controls are named', () => {
  it('Teleport auto-jitter is a named switch', () => {
    renderMode(SimMode.Teleport, <TeleportStats />)
    const sw = screen.getByRole('switch', { name: label('dock.auto_jitter') })
    expect(sw.getAttribute('aria-checked')).toBe('false')
  })

  it('Loop endless switch and lap stepper buttons are named', () => {
    renderMode(SimMode.Loop)
    expect(endless()).toBeTruthy()
    expect(screen.getByRole('button', { name: `${label('dock.laps')} −` })).toBeTruthy()
    expect(screen.getByRole('button', { name: `${label('dock.laps')} +` })).toBeTruthy()
  })

  it('Multi-stop pause toggle is a named switch', () => {
    renderMode(SimMode.MultiStop)
    expect(screen.getByRole('switch', { name: label('dock.pause_toggle') })).toBeTruthy()
  })

  it('Joystick sensitivity stepper buttons are named', () => {
    renderMode(SimMode.Joystick, <JoystickPanel />)
    expect(screen.getByRole('button', { name: `${label('dock.sensitivity')} +` })).toBeTruthy()
  })
})

describe('Joystick', () => {
  it('starts on the first push and only once while the request is pending', () => {
    renderMode(SimMode.Joystick, <JoystickPanel />)
    expect(handleStart).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'w' })
    fireEvent.keyDown(document.body, { key: 'd' })
    expect(handleStart).toHaveBeenCalledOnce()
  })
})

describe('Loop laps', () => {
  it('Endless is on only when there is no lap limit, not for "more than one lap"', () => {
    renderMode(SimMode.Loop)
    expect(endless().getAttribute('aria-checked')).toBe('false')
    fireEvent.click(endless())
    expect(setLoopLapCount).toHaveBeenCalledWith(null)
  })

  it('turning Endless off goes back to one lap', () => {
    simState.loopLapCount = null
    renderMode(SimMode.Loop)
    expect(endless().getAttribute('aria-checked')).toBe('true')
    fireEvent.click(endless())
    expect(setLoopLapCount).toHaveBeenCalledWith(1)
  })

  it('steps down to one lap and no further', () => {
    simState.loopLapCount = 2
    renderMode(SimMode.Loop)
    fireEvent.click(screen.getByRole('button', { name: `${label('dock.laps')} −` }))
    expect(setLoopLapCount).toHaveBeenCalledWith(1)
    cleanup()
    setLoopLapCount.mockClear()
    simState.loopLapCount = 1
    renderMode(SimMode.Loop)
    fireEvent.click(screen.getByRole('button', { name: `${label('dock.laps')} −` }))
    expect(setLoopLapCount).not.toHaveBeenCalled()
  })

  it('counts the leg back to the start even for a single lap (the backend always walks it)', () => {
    simState.loopLapCount = 1
    simState.waypoints = [{ lat: 25, lng: 121 }, { lat: 25.01, lng: 121 }]
    renderMode(SimMode.Loop)
    expect(screen.getByText('2.22 km')).toBeTruthy()
  })
})
