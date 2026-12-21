import { useCallback, useEffect, useState } from 'react'
import { Copy, RefreshCw } from 'lucide-react'
import Modal from '../Modal'
import Toggle from '../ui/Toggle'
import { useT } from '../../i18n'
import { useToastContext } from '../../contexts/ToastContext'
import { copyToClipboard } from '../../lib/clipboard'
import * as api from '../../services/api'
import type { PhoneControlInfo } from '../../services/api'

interface PhoneControlDialogProps {
  open: boolean
  onClose: () => void
}

/**
 * Turns the LAN phone-control page on or off and shows how to reach it:
 * the address to open on the phone and the PIN to pair with. The server
 * is off again after every restart of GeoMirage.
 */
export default function PhoneControlDialog({ open, onClose }: PhoneControlDialogProps) {
  const t = useT()
  const { showToast } = useToastContext()
  const [info, setInfo] = useState<PhoneControlInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    api.getPhoneControl().then(setInfo).catch((e: unknown) => {
      setError(e instanceof Error ? e.message : String(e))
    })
  }, [])

  useEffect(() => {
    if (!open) return
    setError(null)
    refresh()
    // Picks up "phone connected N s ago" while the dialog stays open.
    const id = window.setInterval(refresh, 3000)
    return () => window.clearInterval(id)
  }, [open, refresh])

  const run = async (fn: () => Promise<PhoneControlInfo>) => {
    setBusy(true)
    setError(null)
    try {
      setInfo(await fn())
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const copy = async (url: string) => {
    const ok = await copyToClipboard(url)
    showToast(ok ? t('phone.copied') : url)
  }

  const enabled = !!info?.enabled
  const seen = info?.last_phone_seconds_ago

  return (
    <Modal open={open} onClose={onClose} title={t('phone.title')} busy={busy} dataFc="modal.phone-control">
      <div className="flex flex-col gap-3 p-4 min-w-[340px] max-w-[420px]">
        <p className="text-[11px] text-[var(--color-text-3)] leading-relaxed">{t('phone.help')}</p>

        <label className="flex items-center justify-between gap-3 text-[13px]">
          <span>{t('phone.enable')}</span>
          <Toggle
            checked={enabled}
            onChange={(v) => void run(() => api.setPhoneControl(v))}
            ariaLabel={t('phone.enable')}
          />
        </label>

        {enabled && info && (
          <>
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--color-text-3)]">{t('phone.open_on_phone')}</span>
              {info.urls.length === 0 && (
                <span className="text-[11px] text-[var(--color-warning-text)]">{t('phone.no_lan')}</span>
              )}
              {info.urls.map((url) => (
                <div key={url} className="flex items-center gap-2">
                  <span className="font-mono text-[13px] select-all flex-1 truncate">{url}</span>
                  <button type="button" className="action-btn text-[11px]" onClick={() => void copy(url)} aria-label={t('phone.copy')}>
                    <Copy width={12} height={12} />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col">
                <span className="text-[11px] text-[var(--color-text-3)]">PIN</span>
                <span className="font-mono text-[26px] tracking-[0.3em] font-semibold">{info.pin}</span>
              </div>
              <button
                type="button"
                className="action-btn text-[11px]"
                onClick={() => void run(api.rotatePhonePin)}
                title={t('phone.rotate_hint')}
              >
                <RefreshCw width={12} height={12} />
                {t('phone.rotate')}
              </button>
            </div>

            <p className="text-[11px] text-[var(--color-text-3)]">
              {seen == null ? t('phone.not_seen') : t('phone.seen', { n: seen })}
            </p>
            <p className="text-[11px] text-[var(--color-text-3)] leading-relaxed">{t('phone.firewall_note')}</p>
          </>
        )}

        {error && <p className="text-[11px] text-[var(--color-danger-text)] break-words">{t('phone.failed', { msg: error })}</p>}
      </div>
    </Modal>
  )
}
