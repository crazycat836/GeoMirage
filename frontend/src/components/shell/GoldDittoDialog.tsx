import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronRight, Locate } from 'lucide-react'
import Modal from '../Modal'
import GoldDittoTutorial from './GoldDittoTutorial'
import { useT } from '../../i18n'
import { useToastContext } from '../../contexts/ToastContext'
import { useSimActions, useSimState } from '../../contexts/SimContext'
import { useDeviceContext } from '../../contexts/DeviceContext'
import { STORAGE_KEYS } from '../../lib/storage-keys'
import { readJSON, writeJSON } from '../../lib/local-storage'
import * as api from '../../services/api'

interface GoldDittoDialogProps {
  open: boolean
  onClose: () => void
}

interface StoredAnchor {
  lat: number
  lng: number
}

/**
 * Read the persisted Gold Ditto anchor from localStorage. Returns
 * ``null`` when the entry is missing, malformed, or unreachable (the
 * Electron sandbox occasionally throws on first launch).
 */
function loadAnchor(): StoredAnchor | null {
  const parsed = readJSON(STORAGE_KEYS.goldDittoAnchor)
  if (
    parsed && typeof parsed === 'object'
    && typeof (parsed as Record<string, unknown>).lat === 'number'
    && typeof (parsed as Record<string, unknown>).lng === 'number'
  ) {
    return { lat: (parsed as StoredAnchor).lat, lng: (parsed as StoredAnchor).lng }
  }
  return null
}

function saveAnchor(anchor: StoredAnchor): void {
  // best-effort; the dialog still works for a single session
  writeJSON(STORAGE_KEYS.goldDittoAnchor, anchor)
}

/**
 * Gold Ditto (拉金盆) configuration + one-shot trigger.
 *
 * Workflow the user follows: manually teleport to a Pikmin Bloom gold-
 * flower spot, open the flower bud in-game, wait for the swipe prompt,
 * then press "拉金盆" here. The dialog reads the user's real-position
 * anchor (``A``) from localStorage, calls the backend, and lets the
 * cycle run. ``A`` only needs to be set once.
 */
export default function GoldDittoDialog({ open, onClose }: GoldDittoDialogProps) {
  const t = useT()
  const { showToast } = useToastContext()
  const { currentPosition } = useSimState()
  const { handleRestore } = useSimActions()
  const { connectedDevices } = useDeviceContext()
  const [tutorialOpen, setTutorialOpen] = useState(false)
  useEffect(() => { if (!open) setTutorialOpen(false) }, [open])

  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Pre-populate from localStorage each time the dialog opens so the
  // user sees the value they last saved (rather than having to re-type
  // their real-world coordinate every session).
  useEffect(() => {
    if (!open) return
    setError(null)
    const existing = loadAnchor()
    if (existing) {
      setLat(String(existing.lat))
      setLng(String(existing.lng))
    } else {
      setLat('')
      setLng('')
    }
  }, [open])

  // Validate + parse the inputs once per render so both buttons share
  // the same gate. Returns null on invalid input.
  const parsed = useMemo<StoredAnchor | null>(() => {
    const a = parseFloat(lat.trim())
    const b = parseFloat(lng.trim())
    if (!isFinite(a) || !isFinite(b)) return null
    if (a < -90 || a > 90 || b < -180 || b > 180) return null
    return { lat: a, lng: b }
  }, [lat, lng])

  const fillFromCurrent = useCallback(() => {
    const pos = currentPosition
    if (!pos) {
      setError(t('settings.gold_ditto_no_position'))
      return
    }
    setLat(pos.lat.toFixed(6))
    setLng(pos.lng.toFixed(6))
    setError(null)
  }, [currentPosition, t])

  const handleSave = useCallback(() => {
    if (!parsed) {
      setError(t('settings.gold_ditto_invalid'))
      return
    }
    saveAnchor(parsed)
    showToast(t('settings.gold_ditto_saved'))
    onClose()
  }, [parsed, showToast, t, onClose])

  const handleSaveAndPull = useCallback(async () => {
    if (!parsed || busy) return
    setError(null)
    saveAnchor(parsed)
    setBusy(true)
    try {
      // Every connected iPhone has to make the jump, not only the primary.
      const udids = connectedDevices.map((d) => d.udid)
      if (udids.length >= 2) {
        const results = await Promise.allSettled(
          udids.map((u) => api.goldDittoCycle(parsed.lat, parsed.lng, u)),
        )
        const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        if (failed.length === results.length) {
          throw failed[0].reason instanceof Error ? failed[0].reason : new Error(String(failed[0].reason))
        }
        if (failed.length > 0) {
          showToast(t('settings.gold_ditto_partial', { ok: results.length - failed.length, total: results.length }))
          onClose()
          return
        }
      } else {
        await api.goldDittoCycle(parsed.lat, parsed.lng)
      }
      showToast(t('settings.gold_ditto_pulled'))
      onClose()
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : ''
      setError(t('settings.gold_ditto_failed', { msg: message }))
    } finally {
      setBusy(false)
    }
  }, [parsed, busy, connectedDevices, showToast, t, onClose])

  return (
    <>
    <Modal open={open && !tutorialOpen} onClose={onClose} title={t('settings.gold_ditto_title')} size="md" dialogStyle={{ width: 420 }} dataFc="modal.gold-ditto">
      <div className="flex flex-col gap-4">
        <p className="text-[12px] leading-relaxed text-[var(--color-text-2)]">
          {t('settings.gold_ditto_help')}
        </p>

        <div className="flex gap-3">
          <CoordField label={t('panel.coord_lat')} value={lat} onChange={setLat} placeholder="35.658034" />
          <CoordField label={t('panel.coord_lng')} value={lng} onChange={setLng} placeholder="139.701636" />
        </div>

        <button
          type="button"
          className="action-btn sm self-start"
          onClick={fillFromCurrent}
          disabled={!currentPosition}
          title={t('settings.gold_ditto_use_current_hint')}
        >
          <Locate width={12} height={12} />
          {t('settings.gold_ditto_use_current')}
        </button>

        {error && (
          <p className="text-[12px] text-[var(--color-danger-text)]">{error}</p>
        )}

        <div className="flex items-center gap-2 justify-end">
          <button type="button" className="action-btn lg" onClick={onClose}>
            {t('generic.cancel')}
          </button>
          <button type="button" className="action-btn lg" onClick={handleSave} disabled={!parsed}>
            {t('generic.save')}
          </button>
          <button
            type="button"
            className="action-btn primary lg"
            onClick={() => void handleSaveAndPull()}
            disabled={!parsed || busy}
            title={t('settings.gold_ditto_pull_hint')}
          >
            {t('settings.gold_ditto_pull')}
          </button>
        </div>

        <button
          type="button"
          className="group flex items-center gap-2.5 pt-3.5 border-t border-[var(--color-border)] text-left cursor-pointer"
          onClick={() => setTutorialOpen(true)}
        >
          <span className="flex-1 flex flex-col gap-0.5">
            <span className="text-[13px] font-medium text-[var(--color-accent-strong)] group-hover:underline">{t('settings.gold_ditto_open_tutorial')}</span>
            <span className="text-[12px] text-[var(--color-text-3)]">{t('settings.gold_ditto_open_tutorial_hint')}</span>
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-[var(--color-text-3)]" aria-hidden="true" />
        </button>
      </div>
    </Modal>

    <GoldDittoTutorial
      open={open && tutorialOpen}
      onClose={() => setTutorialOpen(false)}
      onRestore={() => handleRestore()}
      canRestore={connectedDevices.length > 0}
    />
    </>
  )
}

function CoordField({ label, value, onChange, placeholder }: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder: string
}) {
  return (
    <label className="flex flex-1 min-w-0 flex-col gap-1.5 text-[12px] text-[var(--color-text-2)]">
      {label}
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-10 px-3 rounded-md border border-[var(--color-border)] bg-[var(--color-surface-2)] font-mono text-[13px] text-[var(--color-text-1)] placeholder:text-[var(--color-text-3)] outline-none focus:border-[var(--color-accent)]"
      />
    </label>
  )
}
