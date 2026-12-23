interface ToggleProps {
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  ariaLabel?: string
  /** Optional DOM id used by a sibling `<label for>` so clicking the
   *  label also flips the switch. */
  id?: string
}

/**
 * Shared `role="switch"` toggle: 32×18 track, 14px thumb. On = tinted
 * accent track with a light accent thumb, off = grey on grey, so a row of
 * switches never outshines the main button (DESIGN.md §4).
 *
 * Rendered as a real `<button>` so keyboard Enter/Space activation
 * comes for free; aria-checked reflects the bound state.
 */
export default function Toggle({ checked, onChange, disabled, ariaLabel, id }: ToggleProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        'relative w-8 h-[18px] rounded-full shrink-0 transition-colors cursor-pointer',
        'shadow-[inset_0_0_0_1px_var(--color-border)]',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]',
        'disabled:opacity-40 disabled:cursor-not-allowed',
        checked ? 'bg-[var(--color-accent-track)]' : 'bg-[var(--color-surface-3)]',
      ].join(' ')}
    >
      <span
        className={[
          'absolute top-[2px] left-[2px] w-3.5 h-3.5 rounded-full transition-transform',
          checked
            ? 'translate-x-[14px] bg-[var(--color-accent-strong)]'
            : 'translate-x-0 bg-[var(--color-text-3)]',
        ].join(' ')}
      />
    </button>
  )
}
