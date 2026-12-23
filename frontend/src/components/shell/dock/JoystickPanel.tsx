import { useCallback, useRef, useState } from 'react'
import { useSimActions, useSimState } from '../../../contexts/SimContext'
import {
  useSimSettings,
  JOYSTICK_SENSITIVITY_DEFAULT,
  JOYSTICK_SENSITIVITY_MIN,
  JOYSTICK_SENSITIVITY_MAX,
} from '../../../contexts/SimSettingsContext'
import { useSimDerived } from '../../../contexts/SimDerivedContext'
import { useConnectionHealth } from '../../../contexts/ConnectionHealthContext'
import { useT } from '../../../i18n'
import { resolveEffectiveKmh } from '../../../lib/sim-derive'
import JoystickPad, { compassLabelKey } from '../../JoystickPad'
import ActionGroup from './ActionGroup'
import { ControlRow, Spacer, Stat, Stepper } from './controls'

const PAD_SIZE_PX = 90
const KMH_PER_MPS = 3.6

// Joystick mode body: the pad on the left (drag or WASD / arrow keys drives
// the device in real time; the pad owns input handling), read-outs and
// Start on the right.
//
// The direction / intensity read-out is local state: a drag re-renders only
// this panel, never the sim context or the app shell above it.
export default function JoystickPanel() {
  const t = useT()
  const { joystickInput, handleStart } = useSimActions()
  const { isRunning } = useSimDerived()
  const { canOperate } = useConnectionHealth()
  // First push on the pad starts joystick mode, so there is no separate
  // Start to press. The ref keeps a drag from firing Start more than once
  // while the request is in flight.
  const startingRef = useRef(false)
  const idleRef = useRef(true)
  idleRef.current = !isRunning && canOperate
  const sim = useSimState()
  const { joystickSensitivity: sensitivity, setJoystickSensitivity } = useSimSettings()
  const [input, setInput] = useState({ direction: 0, intensity: 0 })

  const handleMove = useCallback((direction: number, intensity: number) => {
    // Whole percent is enough for the read-out, so round before storing to
    // skip re-renders that wouldn't change what's on screen.
    const pct = Math.round(Math.min(1, Math.max(0, intensity)) * 100) / 100
    setInput((prev) => (prev.direction === direction && prev.intensity === pct ? prev : { direction, intensity: pct }))
    if (intensity > 0 && idleRef.current && !startingRef.current) {
      startingRef.current = true
      void Promise.resolve(handleStart()).finally(() => { startingRef.current = false })
    }
    joystickInput(direction, intensity)
  }, [joystickInput, handleStart])
  const handleRelease = useCallback(() => handleMove(0, 0), [handleMove])

  const moving = input.intensity > 0
  // Same formula the backend moves at: profile speed × intensity × sensitivity.
  const speedMps =
    (resolveEffectiveKmh(sim) / KMH_PER_MPS) * input.intensity * (sensitivity / JOYSTICK_SENSITIVITY_DEFAULT)

  return (
    <div className="flex items-center gap-6">
      <JoystickPad
        size={PAD_SIZE_PX}
        onMove={handleMove}
        onRelease={handleRelease}
      />
      <div className="flex flex-1 min-w-0 flex-col gap-3">
        <p className="text-[13px] text-[var(--color-text-2)]">{t('joy.drag_or_keys')}</p>
        <ControlRow>
          <Stat label={t('dock.speed')} value={`${speedMps.toFixed(1)} m/s`} muted={!moving} />
          <Stat label={t('dock.heading')} value={moving ? t(compassLabelKey(input.direction)) : '--'} muted={!moving} />
          <Spacer />
          <Stepper
            label={t('dock.sensitivity')}
            value={String(sensitivity)}
            onDec={() => setJoystickSensitivity(Math.max(JOYSTICK_SENSITIVITY_MIN, sensitivity - 1))}
            onInc={() => setJoystickSensitivity(Math.min(JOYSTICK_SENSITIVITY_MAX, sensitivity + 1))}
          />
        </ControlRow>
        <div className="flex justify-end">
          <ActionGroup />
        </div>
      </div>
    </div>
  )
}
