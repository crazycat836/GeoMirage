import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useSimActions, useSimState } from '../../../contexts/SimContext'
import { useSimDerived } from '../../../contexts/SimDerivedContext'
import { useSimSettings } from '../../../contexts/SimSettingsContext'
import { SimMode } from '../../../hooks/useSimulation'
import { useT } from '../../../i18n'
import { haversineM, polylineDistanceM } from '../../../lib/geo'
import { resolveEffectiveKmh } from '../../../lib/sim-derive'
import { KM_THRESHOLD_M, formatCooldownS, formatDistanceM, formatDurationS } from '../../../lib/format'
import { RADIUS_PRESETS, cooldownForDistM } from '../../../lib/constants'
import {
  FLOWER_LIMITS,
  estimateFlowerPlan,
  flowerPlanDistanceM,
  flowerPlanSeconds,
  stepFlowerRounds,
  stepFlowerWait,
  type FlowerSettings,
} from '../../../lib/flower'
import { ControlRow, LabeledToggle, Segmented, Spacer, Stat, Stepper } from './controls'

type Translate = ReturnType<typeof useT>

const NO_VALUE = '--'
const FOREVER = '∞'

function formatEta(distM: number, speedKmh: number, laps: number | null, t: Translate): string {
  if (distM <= 0 || speedKmh <= 0) return NO_VALUE
  if (laps === null) return FOREVER
  const hours = (distM * laps) / 1000 / speedKmh
  return formatDurationS(hours * 3600, t)
}

/** Distance + estimated time, muted until there is a route to measure. */
function TripStats({ distM, eta }: { distM: number; eta: string }) {
  const t = useT()
  return (
    <>
      <Stat label={t('dock.distance')} value={formatDistanceM(distM)} muted={distM <= 0} />
      <Stat label={t('dock.est_time')} value={eta} muted={eta === NO_VALUE} />
    </>
  )
}

function useWaypointDist(closed: boolean): number {
  const { waypoints } = useSimState()
  return useMemo(() => {
    if (waypoints.length < 2) return 0
    const d = polylineDistanceM(waypoints)
    return closed ? d + haversineM(waypoints[waypoints.length - 1], waypoints[0]) : d
  }, [waypoints, closed])
}

function useNavDist(): number {
  const { currentPos, destPos } = useSimDerived()
  return useMemo(() => {
    if (!currentPos || !destPos) return 0
    return haversineM(currentPos, destPos)
  }, [currentPos, destPos])
}

// ── Teleport ──────────────────────────────────────────────────────────
// Rendered on the same row as the Teleport button (see BottomDock).

export function TeleportStats() {
  const t = useT()
  const distM = useNavDist()
  const cooldownS = cooldownForDistM(distM)
  const { autoJitter, setAutoJitter } = useSimSettings()
  return (
    <div className="flex flex-1 min-w-0 items-center gap-4">
      <Stat label={t('dock.distance')} value={formatDistanceM(distM)} muted={distM <= 0} />
      <Stat
        label={t('dock.cooldown')}
        value={distM > 0 ? formatCooldownS(cooldownS, t) : NO_VALUE}
        muted={distM <= 0}
      />
      <LabeledToggle label={t('dock.auto_jitter')} checked={autoJitter} onChange={setAutoJitter} />
    </div>
  )
}

// ── Navigate ──────────────────────────────────────────────────────────

function NavigateControls() {
  const t = useT()
  const distM = useNavDist()
  const speedKmh = resolveEffectiveKmh(useSimState())
  return (
    <ControlRow>
      <TripStats distM={distM} eta={formatEta(distM, speedKmh, 1, t)} />
    </ControlRow>
  )
}

// ── Loop ──────────────────────────────────────────────────────────────

const MAX_LAPS = 99
/** Lap count to land on when leaving "endless" with the − button. */
const LAPS_AFTER_ENDLESS = 10

function LoopControls() {
  const t = useT()
  const sim = useSimState()
  const { loopLapCount } = sim
  const { setLoopLapCount } = useSimActions()
  const endless = loopLapCount === null
  // One lap still walks back to the start, so the closing leg always counts.
  const distM = useWaypointDist(true)
  const eta = formatEta(distM, resolveEffectiveKmh(sim), loopLapCount, t)

  const handleDec = () => {
    if (endless) setLoopLapCount(LAPS_AFTER_ENDLESS)
    else if (loopLapCount > 1) setLoopLapCount(loopLapCount - 1)
  }
  const handleInc = () => {
    if (endless) return
    setLoopLapCount(loopLapCount >= MAX_LAPS ? null : loopLapCount + 1)
  }

  return (
    <ControlRow>
      <TripStats distM={distM} eta={eta} />
      <Spacer />
      <Stepper
        label={t('dock.laps')}
        value={endless ? FOREVER : String(loopLapCount)}
        onDec={handleDec}
        onInc={handleInc}
      />
      <LabeledToggle
        label={t('dock.endless')}
        checked={endless}
        onChange={(on) => setLoopLapCount(on ? null : 1)}
      />
    </ControlRow>
  )
}

// ── Multi-stop ────────────────────────────────────────────────────────

function MultiStopControls() {
  const t = useT()
  const sim = useSimState()
  const { pauseMultiStop } = sim
  const { setPauseMultiStop } = useSimActions()
  const distM = useWaypointDist(false)
  return (
    <ControlRow>
      {/* A single pass through the stops (laps = 1), unlike Loop. */}
      <TripStats distM={distM} eta={formatEta(distM, resolveEffectiveKmh(sim), 1, t)} />
      <Spacer />
      <LabeledToggle
        label={t('dock.pause_toggle')}
        checked={pauseMultiStop.enabled}
        onChange={(on) => setPauseMultiStop({ ...pauseMultiStop, enabled: on })}
      />
    </ControlRow>
  )
}

// ── Flower ────────────────────────────────────────────────────────────

function formatWait(secs: number): string {
  return secs >= 60 ? `${secs / 60}m` : `${secs}s`
}

function FlowerControls() {
  const t = useT()
  const sim = useSimState()
  const { waypoints } = sim
  const { currentPos } = useSimDerived()
  const { flowerSettings: s, setFlowerSettings } = useSimSettings()
  // Planning speed: the same rule the backend moves at.
  const speedKmh = resolveEffectiveKmh(sim)

  const { distM, eta } = useMemo(() => {
    if (waypoints.length === 0) return { distM: 0, eta: NO_VALUE }
    const plan = estimateFlowerPlan(waypoints, s, currentPos)
    const secs = flowerPlanSeconds(plan, speedKmh)
    return {
      distM: flowerPlanDistanceM(plan),
      eta: secs == null ? FOREVER : formatDurationS(secs, t),
    }
  }, [waypoints, s, currentPos, speedKmh, t])

  const set = (patch: Partial<FlowerSettings>) => setFlowerSettings({ ...s, ...patch })
  // Rounds and the two waits are rarely touched: folded under "More".
  const [more, setMore] = useState(false)
  const step = (key: 'radiusM' | 'segments' | 'laps', dir: 1 | -1) => {
    const lim = FLOWER_LIMITS[key]
    set({ [key]: Math.min(lim.max, Math.max(lim.min, s[key] + dir * lim.step)) })
  }

  return (
    <>
      <ControlRow>
        <span className="text-[12px] text-[var(--color-text-2)]">{t('dock.flower_transfer')}</span>
        <Segmented
          label={t('dock.flower_transfer')}
          isSelected={(v) => v === s.transfer}
          onSelect={(transfer) => set({ transfer })}
          options={[
            { value: 'walk' as const, label: t('dock.flower_walk') },
            { value: 'teleport' as const, label: t('dock.flower_teleport') },
          ]}
        />
        <Spacer />
        {distM == null
          ? <Stat label={t('dock.est_time')} value={eta} />
          : <TripStats distM={distM} eta={eta} />}
      </ControlRow>
      <div className="grid grid-cols-3 gap-x-8 gap-y-2">
        <Stepper spread label={t('dock.radius')} value={`${s.radiusM}m`}
          onDec={() => step('radiusM', -1)} onInc={() => step('radiusM', 1)} />
        <Stepper spread label={t('dock.flower_segments')} value={String(s.segments)}
          onDec={() => step('segments', -1)} onInc={() => step('segments', 1)} />
        <Stepper spread label={t('dock.flower_laps')} value={String(s.laps)}
          onDec={() => step('laps', -1)} onInc={() => step('laps', 1)} />
        {more && <>
        <Stepper spread label={t('dock.flower_rounds')} value={s.rounds === null ? FOREVER : String(s.rounds)}
          onDec={() => set({ rounds: stepFlowerRounds(s.rounds, -1) })}
          onInc={() => set({ rounds: stepFlowerRounds(s.rounds, 1) })} />
        <Stepper spread label={t('dock.flower_wait_before')} value={formatWait(s.waitBeforeS)}
          onDec={() => set({ waitBeforeS: stepFlowerWait(s.waitBeforeS, -1) })}
          onInc={() => set({ waitBeforeS: stepFlowerWait(s.waitBeforeS, 1) })} />
        <Stepper spread label={t('dock.flower_wait_after')} value={formatWait(s.waitAfterS)}
          onDec={() => set({ waitAfterS: stepFlowerWait(s.waitAfterS, -1) })}
          onInc={() => set({ waitAfterS: stepFlowerWait(s.waitAfterS, 1) })} />
        </>}
      </div>
      <button
        type="button"
        onClick={() => setMore((v) => !v)}
        aria-expanded={more}
        className="self-start inline-flex items-center gap-1 h-6 text-[12px] text-[var(--color-text-3)] hover:text-[var(--color-text-1)] transition-colors cursor-pointer rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
      >
        {t('generic.more')}
        <ChevronDown className={['w-3 h-3 transition-transform duration-200', more ? 'rotate-180' : ''].join(' ')} aria-hidden="true" />
      </button>
    </>
  )
}

// ── Random walk ───────────────────────────────────────────────────────

/** 200 m … 2 km presets, shared with the "random waypoints" row. */
export function RadiusPicker({ value, onChange }: { value: number; onChange: (r: number) => void }) {
  const t = useT()
  return (
    <>
      <span className="text-[12px] text-[var(--color-text-2)]">{t('dock.radius')}</span>
      <Segmented
        label={t('dock.radius')}
        isSelected={(r) => r === value}
        onSelect={onChange}
        options={RADIUS_PRESETS.map((r) => ({
          value: r as number,
          label: (
            <span className="font-mono">
              {r >= KM_THRESHOLD_M ? `${r / KM_THRESHOLD_M} km` : `${r} m`}
            </span>
          ),
        }))}
      />
    </>
  )
}

function RandomWalkControls() {
  const { randomWalkRadius, setRandomWalkRadius } = useSimSettings()
  return (
    <ControlRow>
      <RadiusPicker value={randomWalkRadius} onChange={setRandomWalkRadius} />
    </ControlRow>
  )
}

// ── Public component ──────────────────────────────────────────────────

/** The settings and read-outs between the point list and the last row.
 *  Teleport and Joystick lay theirs out themselves. */
export default function ModeControls() {
  const { mode } = useSimState()
  switch (mode) {
    case SimMode.Navigate:
      return <NavigateControls />
    case SimMode.Loop:
      return <LoopControls />
    case SimMode.MultiStop:
      return <MultiStopControls />
    case SimMode.RandomWalk:
      return <RandomWalkControls />
    case SimMode.Flower:
      return <FlowerControls />
    default:
      return null
  }
}
