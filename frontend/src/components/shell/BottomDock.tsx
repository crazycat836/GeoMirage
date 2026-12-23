import { useCallback, useEffect, useMemo, useState } from 'react'
import { Route, Shuffle, Crosshair, Navigation, Gamepad2, SquareCheckBig, X, Check, ChevronDown, Dices, Wand2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useSimActions, useSimState } from '../../contexts/SimContext'
import { useSimSettings } from '../../contexts/SimSettingsContext'
import { useBookmarkContext } from '../../contexts/BookmarkContext'
import { SimMode, isRouteSubMode } from '../../hooks/useSimulation'
import { useT } from '../../i18n'
import { MIN_WAYPOINTS_FOR_OPTIMIZE } from '../../lib/constants'
import { STORAGE_KEYS } from '../../lib/storage-keys'
import { readLS, writeLS } from '../../lib/local-storage'
import DockRouteCard from './dock/DockRouteCard'
import WaypointList from './dock/WaypointList'
import JoystickPanel from './dock/JoystickPanel'
import ModeControls, { RadiusPicker, TeleportStats } from './dock/ModeControls'
import SpeedToggle from './dock/SpeedToggle'
import ActionGroup from './dock/ActionGroup'
import RouteSubModeToggle from './dock/RouteSubModeToggle'
import { ControlRow, SmallButton, Spacer, Stepper } from './dock/controls'
import { MODE_TITLE_KEY, chainIndex, toChainPoints } from './dock/dockModel'

const MODE_ICON: Record<SimMode, LucideIcon> = {
  [SimMode.Teleport]:   Crosshair,
  [SimMode.Navigate]:   Navigation,
  [SimMode.Loop]:       SquareCheckBig,
  [SimMode.MultiStop]:  Route,
  [SimMode.RandomWalk]: Shuffle,
  [SimMode.Flower]:     SquareCheckBig,
  [SimMode.Joystick]:   Gamepad2,
}

const DOCK_COLLAPSE_MS = 240

// Minimum viewport height below which the dock starts collapsed when the user
// has no saved preference, so a short window still shows some map.
const SHORT_VIEWPORT_PX = 720

// Read the persisted collapse preference. With no saved value, default to
// collapsed on short viewports and expanded otherwise. An explicit user
// choice ('1' / '0') always wins.
function readDockCollapsed(): boolean {
  const v = readLS(STORAGE_KEYS.dockCollapsed)
  if (v === '1') return true
  if (v === '0') return false
  return typeof window !== 'undefined' && window.innerHeight < SHORT_VIEWPORT_PX
}

export default function BottomDock() {
  const t = useT()
  const { handleGenerateRandomWaypoints, handleOptimizeWaypoints } = useSimActions()
  const { mode, waypoints } = useSimState()
  const [showRandomConfig, setShowRandomConfig] = useState(false)
  const [collapsed, setCollapsed] = useState(readDockCollapsed)

  useEffect(() => { setShowRandomConfig(false) }, [mode])

  const saveCollapsed = useCallback((next: boolean) => {
    setCollapsed(next)
    writeLS(STORAGE_KEYS.dockCollapsed, next ? '1' : '0')
  }, [])

  // Opened from the header too, which stays visible while collapsed.
  const openRandomConfig = useCallback(() => {
    setShowRandomConfig(true)
    setCollapsed(false)
  }, [])

  const isRoute = isRouteSubMode(mode)
  // The first waypoint is the start, listed as "Start" and not counted.
  const stopCount = Math.max(0, waypoints.length - 1)
  const Icon = MODE_ICON[mode]

  return (
    <section
      data-fc="bottom.dock"
      aria-label={t('shell.dock_aria')}
      className={[
        'surface-dock',
        'fixed bottom-[78px] left-1/2 z-[var(--z-ui)]',
        // Reserve room on the right for the floating MapControls column
        // (right-3 margin + ~40px toolbar) so the two panels never overlap
        // at the app's 900px minimum window width.
        'w-[min(760px,calc(100vw-104px))] p-4',
        'anim-fade-slide-up-centered',
      ].join(' ')}
    >
      <div className="flex items-center gap-2.5 min-h-8">
        <Icon className="w-4 h-4 shrink-0 text-[var(--color-accent-strong)]" aria-hidden="true" />
        <h2 className="flex-1 min-w-0 truncate text-[16px] font-semibold text-[var(--color-text-1)]">
          {t(MODE_TITLE_KEY[mode])}
          {isRoute && stopCount > 0 && (
            <span className="ml-2 text-[12px] font-normal text-[var(--color-text-3)]">
              {t('dock.waypoint_count', { n: stopCount })}
            </span>
          )}
        </h2>
        {isRoute && waypoints.length > 0 && (
          <SmallButton Icon={Dices} onClick={openRandomConfig}>{t('chain.random_stop')}</SmallButton>
        )}
        {isRoute && waypoints.length >= MIN_WAYPOINTS_FOR_OPTIMIZE && (
          <SmallButton Icon={Wand2} onClick={handleOptimizeWaypoints} title={t('chain.optimize_hint')}>
            {t('chain.optimize_order')}
          </SmallButton>
        )}
        {isRoute && <RouteSubModeToggle />}
        <button
          type="button"
          onClick={() => saveCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? t('shell.dock_expand') : t('shell.dock_collapse')}
          title={collapsed ? t('shell.dock_expand') : t('shell.dock_collapse')}
          className="w-8 h-8 shrink-0 rounded-md grid place-items-center text-[var(--color-text-3)] hover:text-[var(--color-text-1)] hover:bg-[var(--color-surface-hover)] transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
        >
          <ChevronDown
            className={[
              'w-3.5 h-3.5 transition-transform duration-200',
              collapsed ? 'rotate-180' : '',
            ].join(' ')}
          />
        </button>
      </div>

      {/* The body is as tall as its content. Animating the grid row between
          0fr and 1fr folds it away without a hard-coded height. `inert`
          keeps the hidden controls out of the tab order. */}
      <div
        className="grid"
        inert={collapsed}
        style={{
          gridTemplateRows: collapsed ? '0fr' : '1fr',
          transition: `grid-template-rows ${DOCK_COLLAPSE_MS}ms var(--ease-out-expo)`,
        }}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col gap-3 pt-3">
            {isRoute && <RoutePoints onRandom={openRandomConfig} />}
            {isRoute && showRandomConfig ? (
              <RandomConfig
                onCancel={() => setShowRandomConfig(false)}
                onGenerate={() => {
                  handleGenerateRandomWaypoints()
                  setShowRandomConfig(false)
                }}
              />
            ) : (
              <ModeBody mode={mode} />
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

// ── Body per mode ─────────────────────────────────────────────────────

function ModeBody({ mode }: { mode: SimMode }) {
  if (mode === SimMode.Joystick) return <JoystickPanel />
  if (mode === SimMode.Teleport) {
    return (
      <>
        <DockRouteCard mode={mode} />
        <div className="flex items-center gap-4">
          <TeleportStats />
          <ActionGroup />
        </div>
      </>
    )
  }
  return (
    <>
      {mode === SimMode.Navigate && <DockRouteCard mode={mode} />}
      <ModeControls />
      <div className="flex items-center gap-3">
        <SpeedToggle />
        <ActionGroup />
      </div>
    </>
  )
}

function RoutePoints({ onRandom }: { onRandom: () => void }) {
  const { handleRemoveWaypoint, setWaypoints } = useSimActions()
  const { waypoints } = useSimState()
  const { handleAddBookmark } = useBookmarkContext()
  const points = useMemo(() => toChainPoints(waypoints), [waypoints])

  // Reorder the in-progress stops (index >= 1). The start (index 0, the
  // current position) stays fixed.
  const handleReorder = useCallback((orderedStopIds: string[]) => {
    setWaypoints((prev) => {
      if (prev.length <= 2) return prev
      const stops = orderedStopIds
        .map((id) => chainIndex(id))
        .filter((i): i is number => i != null && prev[i] != null)
        .map((i) => prev[i])
      return stops.length === prev.length - 1 ? [prev[0], ...stops] : prev
    })
  }, [setWaypoints])

  return (
    <WaypointList
      points={points}
      onRandom={onRandom}
      onRemove={(id) => {
        const i = chainIndex(id)
        if (i != null) handleRemoveWaypoint(i)
      }}
      onBookmark={(p) => handleAddBookmark(p.lat, p.lng)}
      onReorder={handleReorder}
    />
  )
}

// ── Random waypoints: replaces the settings rows until confirmed ──────

const RANDOM_COUNT_MIN = 2
const RANDOM_COUNT_MAX = 20

function RandomConfig({ onCancel, onGenerate }: { onCancel: () => void; onGenerate: () => void }) {
  const t = useT()
  const { wpGenRadius, setWpGenRadius, wpGenCount, setWpGenCount } = useSimSettings()
  return (
    <>
      <ControlRow>
        <RadiusPicker value={wpGenRadius} onChange={setWpGenRadius} />
        <Spacer />
        <Stepper
          label={t('dock.waypoints')}
          value={String(wpGenCount)}
          onDec={() => setWpGenCount(Math.max(RANDOM_COUNT_MIN, wpGenCount - 1))}
          onInc={() => setWpGenCount(Math.min(RANDOM_COUNT_MAX, wpGenCount + 1))}
        />
      </ControlRow>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="action-btn lg">
          <X className="w-3.5 h-3.5" />
          {t('action.cancel')}
        </button>
        <button type="button" onClick={onGenerate} className="action-btn primary lg">
          <Check className="w-3.5 h-3.5" />
          {t('dock.generate_waypoints')}
        </button>
      </div>
    </>
  )
}
