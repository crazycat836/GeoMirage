// Shared building blocks for the dock: one look each for "pick one",
// "adjust a number", "read a number" and "secondary action".
import React from 'react'
import { Minus, Plus } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import Toggle from '../../ui/Toggle'

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]'

// ── Segmented control ─────────────────────────────────────────────────

export interface SegmentOption<V extends string | number> {
  value: V
  label: React.ReactNode
  Icon?: LucideIcon
  disabled?: boolean
}

interface SegmentedProps<V extends string | number> {
  label: string
  options: ReadonlyArray<SegmentOption<V>>
  isSelected: (value: V) => boolean
  onSelect: (value: V) => void
  /** `sm` = 26px options (header / settings rows), `md` = 32px (speed). */
  size?: 'sm' | 'md'
  /** Stretch to the available width with equal options. */
  fill?: boolean
}

export function Segmented<V extends string | number>({
  label, options, isSelected, onSelect, size = 'sm', fill = false,
}: SegmentedProps<V>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={[
        'flex gap-0.5 p-[3px] rounded-md border border-[var(--color-border)] bg-[var(--color-surface-2)]',
        fill ? 'flex-1 min-w-0' : 'shrink-0',
      ].join(' ')}
    >
      {options.map(({ value, label: text, Icon, disabled }) => {
        const on = isSelected(value)
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onSelect(value)}
            className={[
              'inline-flex items-center justify-center gap-1.5 px-2.5 rounded-sm',
              'text-[12px] whitespace-nowrap transition-colors duration-150 cursor-pointer',
              'disabled:text-[var(--color-text-3)] disabled:cursor-not-allowed',
              FOCUS_RING,
              size === 'md' ? 'h-8' : 'h-[26px]',
              fill ? 'flex-1' : '',
              on
                ? 'bg-[var(--color-surface-3)] text-[var(--color-accent-strong)] font-medium'
                : 'text-[var(--color-text-2)] enabled:hover:text-[var(--color-text-1)]',
            ].join(' ')}
          >
            {Icon && <Icon className="w-[13px] h-[13px]" aria-hidden="true" />}
            {text}
          </button>
        )
      })}
    </div>
  )
}

// ── Stepper ───────────────────────────────────────────────────────────

interface StepperProps {
  /** Visible label; also names the −/+ buttons. */
  label: string
  value: string
  onDec: () => void
  onInc: () => void
  /** Push the control to the right edge (settings grids). */
  spread?: boolean
}

const STEP_BTN = [
  'w-7 h-full grid place-items-center rounded-sm text-[var(--color-text-2)]',
  'hover:text-[var(--color-text-1)] hover:bg-[var(--color-surface-hover)] transition-colors cursor-pointer',
  FOCUS_RING,
].join(' ')

export function Stepper({ label, value, onDec, onInc, spread = false }: StepperProps) {
  return (
    <div
      className={[
        'flex items-center gap-2.5 text-[12px] text-[var(--color-text-2)] whitespace-nowrap',
        spread ? 'justify-between' : '',
      ].join(' ')}
    >
      <span>{label}</span>
      <div className="flex items-center h-7 rounded-sm border border-[var(--color-border)] bg-[var(--color-surface-2)]">
        <button type="button" className={STEP_BTN} onClick={onDec} aria-label={`${label} −`}>
          <Minus className="w-3 h-3" aria-hidden="true" />
        </button>
        <span className="min-w-[34px] text-center font-mono text-[13px] tabular-nums text-[var(--color-text-1)]">
          {value}
        </span>
        <button type="button" className={STEP_BTN} onClick={onInc} aria-label={`${label} +`}>
          <Plus className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

// ── Labelled switch ───────────────────────────────────────────────────

export function LabeledToggle({ label, checked, onChange }: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <span className="flex items-center gap-2 text-[12px] text-[var(--color-text-2)] whitespace-nowrap">
      {label}
      <Toggle checked={checked} onChange={onChange} ariaLabel={label} />
    </span>
  )
}

// ── Read-out ──────────────────────────────────────────────────────────

/** "Distance 1.20 km" on one line. `muted` = nothing to show yet. */
export function Stat({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return (
    <span className="text-[12px] text-[var(--color-text-3)] whitespace-nowrap">
      {label}
      <span
        className={[
          'ml-1.5 font-mono text-[13px] font-medium tabular-nums',
          muted ? 'text-[var(--color-text-3)]' : 'text-[var(--color-text-1)]',
        ].join(' ')}
      >
        {value}
      </span>
    </span>
  )
}

// ── Secondary button (32px) ───────────────────────────────────────────

export function SmallButton({ Icon, children, onClick, title }: {
  Icon?: LucideIcon
  children: React.ReactNode
  onClick: () => void
  title?: string
}) {
  return (
    <button type="button" onClick={onClick} title={title} className="action-btn sm">
      {Icon && <Icon className="w-3 h-3" aria-hidden="true" />}
      {children}
    </button>
  )
}

// ── Layout rows ───────────────────────────────────────────────────────

export function ControlRow({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center flex-wrap gap-x-4 gap-y-2 min-h-8">{children}</div>
}

export function Spacer() {
  return <span className="flex-1" aria-hidden="true" />
}

/** 22px round badge in front of a point: green crosshair for the start /
 *  current position, accent for everything else. */
export function PointBadge({ origin = false, children }: { origin?: boolean; children: React.ReactNode }) {
  return (
    <span
      className={[
        'w-[22px] h-[22px] shrink-0 rounded-full grid place-items-center font-mono text-[11px]',
        origin
          ? 'bg-[var(--color-origin-dim)] text-[var(--color-origin-text)]'
          : 'bg-[var(--color-accent-dim)] text-[var(--color-accent-strong)]',
      ].join(' ')}
      aria-hidden="true"
    >
      {children}
    </span>
  )
}

/** 28px borderless icon button at the end of a row. */
export function RowIconButton({ label, onClick, children }: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={[
        'w-7 h-7 shrink-0 rounded-sm grid place-items-center text-[var(--color-text-3)]',
        'hover:text-[var(--color-text-1)] hover:bg-[var(--color-surface-hover)] transition-colors cursor-pointer',
        FOCUS_RING,
      ].join(' ')}
    >
      {children}
    </button>
  )
}
