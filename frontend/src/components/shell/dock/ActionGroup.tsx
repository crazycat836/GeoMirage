import React from 'react'
import { Play, Square, Pause, ArrowRight } from 'lucide-react'
import { useSimActions, useSimState } from '../../../contexts/SimContext'
import { useSimDerived } from '../../../contexts/SimDerivedContext'
import { useConnectionHealth } from '../../../contexts/ConnectionHealthContext'
import { SimMode } from '../../../hooks/useSimulation'
import { useT } from '../../../i18n'
import type { StringKey } from '../../../i18n/strings'

const MIN_WAYPOINTS_FOR_PATH = 2

// Start / Stop / Pause / Resume / Move at the right end of the dock's last
// row. What shows depends on mode + run-state:
//   * Teleport: single "Move" (disabled without dest, or no device).
//   * Running:  Pause/Resume + Stop.
//   * Idle:     single "Start" (disabled until setup is valid, or no device).
export default function ActionGroup() {
  const t = useT()
  const {
    handleStart, handleStop, handlePause, handleResume, handleTeleport,
  } = useSimActions()
  const { mode, waypoints } = useSimState()
  const { isRunning, isPaused, destPos } = useSimDerived()
  const { canOperate } = useConnectionHealth()
  const reason = blockReason(mode, destPos, waypoints.length, canOperate)

  if (mode === SimMode.Teleport) {
    return (
      <ActionBtn
        tone="accent"
        disabled={reason != null}
        title={reason ? t(reason) : undefined}
        onClick={() => { if (destPos) handleTeleport(destPos.lat, destPos.lng) }}
      >
        <ArrowRight className="w-3 h-3" strokeWidth={3} />
        {t('teleport.move')}
      </ActionBtn>
    )
  }

  if (isRunning) {
    return (
      <div className="flex gap-2 shrink-0">
        {isPaused ? (
          <ActionBtn tone="accent" half onClick={handleResume}>
            <Play className="w-3 h-3" fill="currentColor" />
            {t('generic.resume')}
          </ActionBtn>
        ) : (
          <ActionBtn tone="secondary" half onClick={handlePause}>
            <Pause className="w-3 h-3" fill="currentColor" />
            {t('generic.pause')}
          </ActionBtn>
        )}
        <ActionBtn tone="danger" half onClick={handleStop}>
          <Square className="w-[10px] h-[10px]" fill="currentColor" />
          {t('generic.stop')}
        </ActionBtn>
      </div>
    )
  }

  // Idle: Start (disabled until setup is valid, or no device).
  return (
    <ActionBtn
      tone="accent"
      disabled={reason != null}
      title={reason ? t(reason) : undefined}
      onClick={handleStart}
    >
      <Play className="w-3 h-3" fill="currentColor" />
      {t('generic.start')}
    </ActionBtn>
  )
}

// Most-urgent-first: no device beats an incomplete setup, since fixing the
// setup wouldn't help until a device is connected anyway.
function blockReason(
  mode: SimMode,
  destPos: { lat: number; lng: number } | null,
  waypointCount: number,
  canOperate: boolean,
): StringKey | null {
  if (!canOperate) return 'action.disabled_no_device'
  if (mode === SimMode.Navigate || mode === SimMode.Teleport) {
    return destPos ? null : 'action.disabled_no_destination'
  }
  if (mode === SimMode.Loop || mode === SimMode.MultiStop) {
    return waypointCount < MIN_WAYPOINTS_FOR_PATH ? 'action.disabled_min_waypoints' : null
  }
  if (mode === SimMode.Flower) {
    return waypointCount < 1 ? 'action.disabled_min_one_waypoint' : null
  }
  return null
}

const TONE_CLASS = {
  accent: 'bg-[var(--color-accent)] enabled:hover:bg-[var(--color-accent-hover)] text-[var(--color-surface-0)] border-transparent',
  secondary: 'bg-[var(--color-surface-2)] enabled:hover:bg-[var(--color-surface-hover)] text-[var(--color-text-1)] border-[var(--color-border)]',
  danger: 'bg-[var(--color-danger-dim)] enabled:hover:bg-[var(--color-danger-dim-hover)] text-[var(--color-danger-text)] border-transparent',
} as const

interface ActionBtnProps {
  tone: keyof typeof TONE_CLASS
  onClick: () => void
  disabled?: boolean
  title?: string
  /** One of a pair (Pause + Stop) instead of the single main button. */
  half?: boolean
  children: React.ReactNode
}

function ActionBtn({ tone, onClick, disabled, title, half, children }: ActionBtnProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={[
        half ? 'w-[110px]' : 'w-40',
        'shrink-0 inline-flex items-center justify-center gap-2 h-10 rounded-md border',
        'text-[13px] font-semibold whitespace-nowrap',
        'transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)] focus-visible:outline-offset-2',
        disabled
          ? 'bg-[var(--color-surface-3)] text-[var(--color-text-3)] border-transparent'
          : TONE_CLASS[tone],
      ].join(' ')}
    >
      {children}
    </button>
  )
}
