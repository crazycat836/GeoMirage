import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import Modal from '../Modal'
import { useT } from '../../i18n'
import type { StringKey } from '../../i18n'

// Step-by-step Gold Ditto tutorial: one page per step, each with a short
// looping illustration. Only step 3 is done in GeoMirage (the button on
// that page); the rest happens on the iPhone.

interface GoldDittoTutorialProps {
  open: boolean
  onClose: () => void
  onRestore: () => void
  canRestore: boolean
}

// ── Illustrations (viewBox 240 x 180) ──────────────────────────────

function Phone({ children }: { children: ReactNode }) {
  return (
    <>
      <rect className="gdt-phone" x="85" y="6" width="70" height="168" rx="12" />
      <svg x="90" y="16" width="60" height="148" viewBox="0 0 60 148" overflow="hidden">
        <rect className="gdt-screen" width="60" height="148" rx="6" />
        {children}
      </svg>
    </>
  )
}

function GameMap({ empty = false }: { empty?: boolean }) {
  return (
    <>
      <rect className="gdt-map" width="60" height="148" rx="6" />
      <line className="gdt-road" x1="0" y1="40" x2="60" y2="70" />
      <line className="gdt-road" x1="18" y1="0" x2="36" y2="148" />
      <line className="gdt-road" x1="0" y1="118" x2="60" y2="100" />
      {!empty && (
        <>
          <circle className="gdt-dot-a" cx="12" cy="24" r="3" />
          <circle className="gdt-dot-b" cx="48" cy="126" r="3" />
          <circle className="gdt-dot-c" cx="50" cy="30" r="3" />
        </>
      )}
    </>
  )
}

function BigFlower({ className }: { className?: string }) {
  return (
    <g className={className}>
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse key={deg} className="gdt-gold" cx="30" cy="66" rx="5" ry="9" transform={`rotate(${deg} 30 74)`} />
      ))}
      <circle className="gdt-white" cx="30" cy="74" r="4.5" />
    </g>
  )
}

function Pin() {
  return (
    <g>
      <path className="gdt-accent" d="M30 96c-6 0-10 4.5-10 10 0 7.5 10 17 10 17s10-9.5 10-17c0-5.5-4-10-10-10z" />
      <circle className="gdt-white" cx="30" cy="106" r="3.5" />
    </g>
  )
}

function SettingsRow({ turnOn }: { turnOn: boolean }) {
  return (
    <>
      <rect className="gdt-bar" x="8" y="20" width="30" height="5" rx="2.5" />
      <rect className="gdt-row" x="4" y="54" width="52" height="24" rx="5" />
      <path className="gdt-accent" d="M12 70l8-12 2 8 6 2z" />
      <rect className={turnOn ? 'gdt-track-on' : 'gdt-track-off'} x="30" y="59" width="22" height="14" rx="7" />
      <circle className={`gdt-white ${turnOn ? 'gdt-knob-on' : 'gdt-knob-off'}`} cx="45" cy="66" r="5.5" />
      <rect className="gdt-bar" x="4" y="90" width="52" height="4" rx="2" opacity=".5" />
      <rect className="gdt-bar" x="4" y="100" width="40" height="4" rx="2" opacity=".5" />
      <circle className="gdt-tap gdt-white" cx="41" cy="66" r="7" />
    </>
  )
}

function StepTeleport() {
  return (
    <Phone>
      <GameMap />
      <circle className="gdt-glow gdt-gold" cx="30" cy="72" r="20" />
      <BigFlower className="gdt-flower-in" />
      <g className="gdt-pin-drop"><Pin /></g>
    </Phone>
  )
}

function StepStop() {
  return (
    <>
      <rect className="gdt-phone" x="20" y="18" width="200" height="124" rx="8" />
      <rect className="gdt-screen" x="28" y="26" width="184" height="108" rx="4" />
      <rect className="gdt-bar" x="106" y="142" width="28" height="14" />
      <rect className="gdt-bar" x="86" y="154" width="68" height="6" rx="3" />
      <rect className="gdt-map" x="36" y="34" width="92" height="92" rx="4" />
      <g transform="translate(52 -14)"><g className="gdt-pin-fade"><Pin /></g></g>
      <rect className="gdt-bar" x="140" y="40" width="60" height="6" rx="3" />
      <rect className="gdt-bar" x="140" y="54" width="44" height="6" rx="3" opacity=".6" />
      <circle className="gdt-ripple gdt-ring" cx="170" cy="96" r="18" />
      <g className="gdt-press">
        <rect className="gdt-accent" x="142" y="86" width="56" height="20" rx="6" />
        <path className="gdt-line-white" d="M160 92a5 5 0 1 0 5 5" strokeWidth="2" />
        <rect className="gdt-white" x="170" y="94" width="20" height="4" rx="2" />
      </g>
      <g transform="translate(172 98)">
        <path className="gdt-cursor gdt-cursor-shape" d="M0 0l0 16 4-4 3 7 3-1-3-7 6 0z" strokeWidth=".8" />
      </g>
    </>
  )
}

function StepRestart() {
  return (
    <Phone>
      <rect className="gdt-bg-dark" width="60" height="148" />
      <g className="gdt-card-away">
        <svg width="60" height="148" viewBox="0 0 60 148"><GameMap /><BigFlower /></svg>
      </g>
      <g className="gdt-reopen">
        <svg width="60" height="148" viewBox="0 0 60 148">
          <GameMap empty />
          <circle className="gdt-spin gdt-line-white" cx="30" cy="74" r="8" strokeWidth="2" strokeDasharray="30 20" />
        </svg>
      </g>
      <circle className="gdt-swipe gdt-white" cx="30" cy="134" r="6" />
    </Phone>
  )
}

function StepLocation({ turnOn }: { turnOn: boolean }) {
  return <Phone><SettingsRow turnOn={turnOn} /></Phone>
}

function StepSwitchBack() {
  return (
    <Phone>
      <rect className="gdt-home" width="60" height="148" />
      {[0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => (
        <rect key={`${r}-${c}`} x={8 + c * 16} y={20 + r * 22} width="12" height="12" rx="3" className="gdt-app-icon" />
      )))}
      <g className="gdt-card-in">
        <svg width="60" height="148" viewBox="0 0 60 148"><GameMap empty /></svg>
      </g>
    </Phone>
  )
}

function StepPull() {
  return (
    <Phone>
      <GameMap empty />
      <circle className="gdt-glow gdt-gold" cx="30" cy="72" r="20" />
      <BigFlower className="gdt-pop" />
      <circle className="gdt-pull gdt-white" cx="30" cy="62" r="6" />
      <g className="gdt-reward">
        <circle className="gdt-ok" cx="30" cy="124" r="10" />
        <path className="gdt-line-white" d="M25 124l4 4 7-8" strokeWidth="2.2" />
      </g>
    </Phone>
  )
}

interface Step {
  text: StringKey
  art: ReactNode
  restore?: boolean
}

const STEPS: readonly Step[] = [
  { text: 'settings.gold_ditto_step1', art: <StepTeleport /> },
  { text: 'settings.gold_ditto_step2', art: <StepLocation turnOn={false} /> },
  { text: 'settings.gold_ditto_step3', art: <StepStop />, restore: true },
  { text: 'settings.gold_ditto_step4', art: <StepRestart /> },
  { text: 'settings.gold_ditto_step5', art: <StepLocation turnOn /> },
  { text: 'settings.gold_ditto_step6', art: <StepSwitchBack /> },
  { text: 'settings.gold_ditto_step7', art: <StepPull /> },
]

export default function GoldDittoTutorial({ open, onClose, onRestore, canRestore }: GoldDittoTutorialProps) {
  const t = useT()
  const [index, setIndex] = useState(0)
  const last = STEPS.length - 1
  const step = STEPS[index]

  useEffect(() => { if (open) setIndex(0) }, [open])

  const go = useCallback((delta: number) => {
    setIndex((i) => Math.min(last, Math.max(0, i + delta)))
  }, [last])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, go])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('settings.gold_ditto_tutorial_title')}
      size="lg"
      dataFc="modal.gold-ditto-tutorial"
      actions={
        <>
          <button type="button" className="action-btn lg" onClick={() => go(-1)} disabled={index === 0}>
            <ChevronLeft width={14} height={14} />
            {t('settings.gold_ditto_prev')}
          </button>
          {index < last ? (
            <button type="button" className="action-btn primary lg flex-1" onClick={() => go(1)}>
              {t('settings.gold_ditto_next')}
              <ChevronRight width={14} height={14} />
            </button>
          ) : (
            <button type="button" className="action-btn primary lg flex-1" onClick={onClose}>
              {t('settings.gold_ditto_done')}
            </button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-[12px] leading-relaxed text-[var(--color-text-2)]">{t('settings.gold_ditto_guided_help')}</p>

        {/* key restarts the animation from frame 0 on every page */}
        <div key={index} className="gdt-stage" aria-hidden="true">
          <svg viewBox="0 0 240 180">{step.art}</svg>
        </div>

        <div className="flex items-start gap-2" aria-live="polite">
          <span className="shrink-0 w-6 h-6 rounded-full grid place-items-center text-[11px] font-semibold bg-[var(--color-accent-dim)] text-[var(--color-accent-strong)]">
            {index + 1}
          </span>
          <p className="text-[13px] leading-relaxed text-[var(--color-text-1)]">{t(step.text)}</p>
        </div>

        {step.restore && (
          <button
            type="button"
            className="action-btn primary lg self-start"
            onClick={onRestore}
            disabled={!canRestore}
          >
            <RotateCcw width={12} height={12} />
            {t('settings.gold_ditto_restore_now')}
          </button>
        )}

        {index === last && (
          <p className="text-[12px] leading-relaxed text-[var(--color-text-2)]">{t('settings.gold_ditto_cooldown_note')}</p>
        )}

        <div className="flex justify-center gap-1.5" role="tablist" aria-label={t('settings.gold_ditto_tutorial_title')}>
          {STEPS.map((s, i) => (
            <button
              key={s.text}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={t('settings.gold_ditto_step_n', { n: i + 1 })}
              onClick={() => setIndex(i)}
              className={[
                'h-1.5 rounded-full transition-all duration-200',
                i === index ? 'w-5 bg-[var(--color-accent)]' : 'w-1.5 bg-[var(--color-border-strong)]',
              ].join(' ')}
            />
          ))}
        </div>
      </div>
    </Modal>
  )
}
