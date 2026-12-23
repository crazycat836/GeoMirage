import { Footprints, Rabbit, Car } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useSimActions, useSimState } from '../../../contexts/SimContext'
import { useSimDerived } from '../../../contexts/SimDerivedContext'
import { MoveMode } from '../../../hooks/useSimulation'
import { useT, type StringKey } from '../../../i18n'
import {
  SPEED_PRESETS as BASE_SPEED_PRESETS,
  isSpeedPresetActive,
  type SpeedPresetMode,
} from '../../../lib/constants'
import { Segmented } from './controls'

interface SpeedPreset {
  mode: MoveMode
  Icon: LucideIcon
  labelKey: StringKey
  value: number
}

// Per-preset UI metadata layered on top of the canonical km/h presets in
// `lib/constants`. Icons map to design's Walk / Run / Drive glyphs; lucide's
// Footprints / Rabbit / Car are the closest analogues.
const PRESET_UI: Record<SpeedPresetMode, { Icon: LucideIcon; labelKey: StringKey }> = {
  walking: { Icon: Footprints, labelKey: 'move.walking' },
  running: { Icon: Rabbit,     labelKey: 'move.running' },
  driving: { Icon: Car,        labelKey: 'move.driving' },
}

const SPEED_PRESETS: readonly SpeedPreset[] = BASE_SPEED_PRESETS.map((p) => ({
  mode: p.mode as MoveMode,
  value: p.kmh,
  ...PRESET_UI[p.mode],
}))

export default function SpeedToggle() {
  const t = useT()
  const {
    handleApplySpeed, setMoveMode, setCustomSpeedKmh, setSpeedMinKmh, setSpeedMaxKmh,
  } = useSimActions()
  const sim = useSimState()
  const { isRunning } = useSimDerived()

  const onPreset = (mode: MoveMode) => {
    setMoveMode(mode)
    setCustomSpeedKmh(null)
    setSpeedMinKmh(null)
    setSpeedMaxKmh(null)
    // While a route is running, the dock toggle is a *live* speed switch:
    // hot-swap the new preset onto the engine immediately. Pass the values
    // explicitly — reading them back off `sim` here would see the pre-update
    // state (the setMoveMode above hasn't re-rendered yet).
    if (isRunning) {
      void handleApplySpeed({
        moveMode: mode,
        customSpeedKmh: null,
        speedMinKmh: null,
        speedMaxKmh: null,
      })
    }
  }

  return (
    <div className="flex flex-1 min-w-0 items-center gap-3">
      <Segmented
        fill
        size="md"
        label={t('panel.speed')}
        isSelected={(mode) => isSpeedPresetActive(mode, sim)}
        onSelect={onPreset}
        options={SPEED_PRESETS.map(({ mode, Icon, labelKey, value }) => ({
          value: mode,
          Icon,
          label: <>{t(labelKey)}<span className="font-mono tabular-nums">{value}</span></>,
        }))}
      />
      <span className="text-[11px] text-[var(--color-text-3)]">km/h</span>
    </div>
  )
}
