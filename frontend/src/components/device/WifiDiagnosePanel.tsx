import { useCallback, useState } from 'react'
import { CheckCircle2, CircleAlert, CircleMinus, Copy, Loader2, Stethoscope, XCircle } from 'lucide-react'
import { useT } from '../../i18n'
import type { StringKey } from '../../i18n'
import { wifiDiagnose, type WifiCheck } from '../../services/api'
import { copyToClipboard } from '../../lib/clipboard'
import { useToastContext } from '../../contexts/ToastContext'

const LABEL: Record<WifiCheck['id'], StringKey> = {
  local_network: 'wifi.diag_local_network',
  admin: 'wifi.diag_admin',
  pair_record: 'wifi.diag_pair_record',
  mdns: 'wifi.diag_mdns',
  target_ip: 'wifi.diag_target_ip',
  same_subnet: 'wifi.diag_same_subnet',
  reachable: 'wifi.diag_reachable',
}
const FIX: Record<WifiCheck['id'], StringKey> = {
  local_network: 'wifi.diag_local_network_fix',
  admin: 'wifi.diag_admin_fix',
  pair_record: 'wifi.diag_pair_record_fix',
  mdns: 'wifi.diag_mdns_fix',
  target_ip: 'wifi.diag_target_ip_fix',
  same_subnet: 'wifi.diag_same_subnet_fix',
  reachable: 'wifi.diag_reachable_fix',
}

function StatusIcon({ status }: { status: WifiCheck['status'] }) {
  if (status === 'ok') return <CheckCircle2 width={13} height={13} className="text-[var(--color-success-text)] shrink-0" />
  if (status === 'warn') return <CircleAlert width={13} height={13} className="text-[var(--color-warning-text)] shrink-0" />
  if (status === 'fail') return <XCircle width={13} height={13} className="text-[var(--color-error-text)] shrink-0" />
  return <CircleMinus width={13} height={13} className="text-[var(--color-text-3)] shrink-0" />
}

interface WifiDiagnosePanelProps {
  ip: string
  port: number
}

/** "Can't connect? Run diagnosis": each check with what to do about it. */
export default function WifiDiagnosePanel({ ip, port }: WifiDiagnosePanelProps) {
  const t = useT()
  const { showToast } = useToastContext()
  const [running, setRunning] = useState(false)
  const [checks, setChecks] = useState<WifiCheck[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async () => {
    setRunning(true)
    setError(null)
    try {
      const res = await wifiDiagnose(ip.trim() || undefined, port || undefined)
      setChecks(res.checks)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setRunning(false)
    }
  }, [ip, port])

  const copy = useCallback(() => {
    if (!checks) return
    const text = checks
      .map((c) => `[${c.status}] ${t(LABEL[c.id])}${c.detail ? ` (${c.detail})` : ''}`)
      .join('\n')
    void copyToClipboard(text).then((ok) => { if (ok) showToast(t('wifi.diag_copied')) })
  }, [checks, showToast, t])

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => void run()}
        disabled={running}
        className="action-btn w-full justify-center text-[11px]"
      >
        {running
          ? <Loader2 width={11} height={11} className="animate-spin" />
          : <Stethoscope width={11} height={11} />}
        {running ? t('wifi.diag_running') : t('wifi.diag_button')}
      </button>
      {error && <p className="text-[11px] text-[var(--color-error-text)]">{error}</p>}
      {checks && (
        <div className="flex flex-col gap-1 p-2 rounded-lg border border-[var(--color-border-subtle)] bg-white/[0.02]">
          {checks.map((c) => (
            <div key={c.id} className="flex items-start gap-1.5 text-[11px]">
              <StatusIcon status={c.status} />
              <div className="flex flex-col min-w-0">
                <span className="text-[var(--color-text-1)]">
                  {t(LABEL[c.id])}
                  {c.detail && <span className="ml-1 font-mono text-[10px] text-[var(--color-text-3)]">{c.detail}</span>}
                </span>
                {(c.status === 'fail' || c.status === 'warn') && (
                  <span className="text-[10.5px] text-[var(--color-text-3)] leading-[1.5]">{t(FIX[c.id])}</span>
                )}
              </div>
            </div>
          ))}
          <button type="button" onClick={copy} className="action-btn text-[10.5px] self-end mt-1">
            <Copy width={11} height={11} />
            {t('wifi.diag_copy')}
          </button>
        </div>
      )}
    </div>
  )
}
