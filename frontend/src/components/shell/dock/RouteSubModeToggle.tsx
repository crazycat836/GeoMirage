import { Flower, Repeat } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useSimActions, useSimState } from '../../../contexts/SimContext'
import { useSimDerived } from '../../../contexts/SimDerivedContext'
import { SimMode } from '../../../hooks/useSimulation'
import { useT, type StringKey } from '../../../i18n'
import { Segmented } from './controls'

const OPTIONS: ReadonlyArray<{ mode: SimMode; Icon: LucideIcon; labelKey: StringKey }> = [
  { mode: SimMode.Loop, Icon: Repeat, labelKey: 'dock.route_loop' },
  { mode: SimMode.Flower, Icon: Flower, labelKey: 'mode.flower' },
]

// Loop | Flower switch shown in the dock header while the Route tab is
// active. Both share the staged waypoint chain (setMode keeps it within
// the Route family). Locked while a run is in flight so the dock never
// shows controls for a mode other than the one running.
export default function RouteSubModeToggle() {
  const t = useT()
  const { mode } = useSimState()
  const { setMode } = useSimActions()
  const { isRunning } = useSimDerived()

  return (
    <Segmented
      label={t('dock.route_submode_aria')}
      isSelected={(m) => m === mode}
      onSelect={setMode}
      options={OPTIONS.map(({ mode: m, Icon, labelKey }) => ({
        value: m,
        Icon,
        label: t(labelKey),
        disabled: isRunning && m !== mode,
      }))}
    />
  )
}
