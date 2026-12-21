import { useCallback, useEffect, useMemo, useState } from 'react'
import { Locate, RotateCcw, Wand2 } from 'lucide-react'
import Modal from '../Modal'
import PanelTabs, { panelPropsForTab } from '../ui/PanelTabs'
import { useT } from '../../i18n'
import type { StringKey } from '../../i18n'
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

type GoldDittoTab = 'quick' | 'guided'

// Community workflow (Threads posts by Pikmin Bloom players): the gold
// flower is pulled on real GPS while the game still shows the map it
// loaded at the spoofed spot. Only step 3 is something GeoMirage can do;
// the rest happens on the iPhone.
const GUIDED_STEPS: readonly StringKey[] = [
  'settings.gold_ditto_step1',
  'settings.gold_ditto_step2',
  'settings.gold_ditto_step3',
  'settings.gold_ditto_step4',
  'settings.gold_ditto_step5',
  'settings.gold_ditto_step6',
  'settings.gold_ditto_step7',
]
const RESTORE_STEP_INDEX = 2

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
  const [tab, setTab] = useState<GoldDittoTab>('quick')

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
    <Modal open={open} onClose={onClose} title={t('settings.gold_ditto_title')} dataFc="modal.gold-ditto">
      <div className="flex flex-col gap-3 p-4 min-w-[320px] max-w-[420px]">
        <PanelTabs<GoldDittoTab>
          tabs={[
            { id: 'quick', label: t('settings.gold_ditto_tab_quick') },
            { id: 'guided', label: t('settings.gold_ditto_tab_guided') },
          ]}
          activeId={tab}
          onChange={setTab}
          ariaLabel={t('settings.gold_ditto_title')}
        />

        {tab === 'guided' ? (
          <div {...panelPropsForTab('guided')} className="flex flex-col gap-2">
            <p className="text-[11px] text-[var(--color-text-3)]">
              {t('settings.gold_ditto_guided_help')}
            </p>
            <ol className="flex flex-col gap-1.5 list-decimal pl-5 text-[12px] text-[var(--color-text-2)]">
              {GUIDED_STEPS.map((key, i) => (
                <li key={key}>
                  <span>{t(key)}</span>
                  {i === RESTORE_STEP_INDEX && (
                    <button
                      type="button"
                      className="action-btn primary text-[11px] mt-1 flex"
                      onClick={() => handleRestore()}
                      disabled={connectedDevices.length === 0}
                    >
                      <RotateCcw width={12} height={12} />
                      {t('settings.gold_ditto_restore_now')}
                    </button>
                  )}
                </li>
              ))}
            </ol>
            <p className="text-[11px] text-[var(--color-text-3)]">
              {t('settings.gold_ditto_cooldown_note')}
            </p>
            <div className="flex items-center justify-end">
              <button type="button" className="action-btn text-[11px]" onClick={onClose}>
                {t('panel.close')}
              </button>
            </div>
          </div>
        ) : (
        <div {...panelPropsForTab('quick')} className="flex flex-col gap-3">
        <p className="text-[11px] text-[var(--color-text-3)]">
          {t('settings.gold_ditto_help')}
        </p>

        <div className="seg">
          <div className="seg-row">
            <span className="seg-label">{t('panel.coord_lat')}</span>
            <input
              type="text"
              inputMode="decimal"
              className="seg-input flex-1 text-xs"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              placeholder="35.658034"
            />
          </div>
          <div className="seg-row">
            <span className="seg-label">{t('panel.coord_lng')}</span>
            <input
              type="text"
              inputMode="decimal"
              className="seg-input flex-1 text-xs"
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              placeholder="139.701636"
            />
          </div>
        </div>

        <button
          type="button"
          className="action-btn text-[11px] self-start"
          onClick={fillFromCurrent}
          disabled={!currentPosition}
          title={t('settings.gold_ditto_use_current_hint')}
        >
          <Locate width={12} height={12} />
          {t('settings.gold_ditto_use_current')}
        </button>

        {error && (
          <p className="text-[11px] text-[var(--color-danger-text)]">{error}</p>
        )}

        <div className="flex items-center gap-2 justify-end">
          <button
            type="button"
            className="action-btn text-[11px]"
            onClick={onClose}
          >
            {t('generic.cancel')}
          </button>
          <button
            type="button"
            className="action-btn text-[11px]"
            onClick={handleSave}
            disabled={!parsed}
          >
            {t('generic.save')}
          </button>
          <button
            type="button"
            className="action-btn primary text-[11px]"
            onClick={() => void handleSaveAndPull()}
            disabled={!parsed || busy}
            title={t('settings.gold_ditto_pull_hint')}
          >
            <Wand2 width={12} height={12} />
            {t('settings.gold_ditto_pull')}
          </button>
        </div>
        </div>
        )}
      </div>
    </Modal>
  )
}
