import { useCallback, useEffect, useState } from 'react'
import { Loader2, PlugZap, Power, RotateCcw, Shield, Trash2, Usb, Wifi, X } from 'lucide-react'
import { useDeviceContext } from '../../contexts/DeviceContext'
import { useToastContext } from '../../contexts/ToastContext'
import { useT } from '../../i18n'
import { listPairedDevices, revealDeveloperMode, wifiRepair, type PairedDevice } from '../../services/api'
import { forgetWifiByName } from '../../lib/recentWifi'
import { ICON_SIZE } from '../../lib/icons'
import ConfirmDialog from '../ui/ConfirmDialog'
import { DeviceAvatar, DeviceInfoColumn, getDeviceMeta } from './deviceRowParts'

type RowAction = 'reveal' | 'connect' | 'disconnect'
type RepairState = 'idle' | 'running' | 'success' | 'failed'

export interface DeviceManageViewProps {
  // Notify the orchestrator when a modal child dialog (forget / repair) is
  // open, so it can suppress its outside-click-to-close handler. Without
  // this, clicking "Cancel" on the dialog would propagate and close the
  // popover too.
  onModalOpenChange: (open: boolean) => void
}

export default function DeviceManageView({ onModalOpenChange }: DeviceManageViewProps) {
  const t = useT()
  const device = useDeviceContext()
  const { showToast } = useToastContext()

  // Per-row actions (Reveal Dev Mode / Disconnect) are exclusive in
  // practice — only one row's button is clickable at a time — so a
  // single { udid, action } slot replaces two parallel maps.
  const [inFlight, setInFlight] = useState<{ udid: string; action: RowAction } | null>(null)

  const [forgetUdid, setForgetUdid] = useState<string | null>(null)
  const [forgetting, setForgetting] = useState(false)

  // Every iPhone this computer is paired with, connected or not.
  const [paired, setPaired] = useState<PairedDevice[]>([])
  const refreshPaired = useCallback(() => {
    listPairedDevices()
      .then((r) => setPaired(r.devices))
      .catch(() => setPaired([]))
  }, [])
  useEffect(() => { refreshPaired() }, [refreshPaired, device.devices])

  const [showRepairConfirm, setShowRepairConfirm] = useState(false)
  const [repairState, setRepairState] = useState<RepairState>('idle')
  const [repairMessage, setRepairMessage] = useState('')

  // Keep the orchestrator informed about whether either confirm dialog is
  // visible so it can pause its outside-click and ESC handlers.
  useEffect(() => {
    onModalOpenChange(!!forgetUdid || showRepairConfirm)
  }, [forgetUdid, showRepairConfirm, onModalOpenChange])

  const handleRevealDevMode = useCallback(async (udid: string) => {
    setInFlight({ udid, action: 'reveal' })
    try {
      await revealDeveloperMode(udid)
      showToast(t('dev_mode.reveal_success'))
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      showToast(`${t('dev_mode.reveal_failed')}: ${msg}`)
    } finally {
      setInFlight(null)
    }
  }, [showToast, t])

  const handleConnect = useCallback(async (udid: string) => {
    // Explicit, user-initiated connect. This is the ONLY place a USB
    // device gets paired/connected — plugging in no longer does it
    // automatically. The backend connect route pairs (autopair=True, so
    // the Trust prompt appears on the device) and builds the engine.
    setInFlight({ udid, action: 'connect' })
    try {
      await device.connect(udid)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      showToast(msg)
    } finally {
      setInFlight(null)
    }
  }, [device, showToast])

  const handleDisconnect = useCallback(async (udid: string) => {
    setInFlight({ udid, action: 'disconnect' })
    try {
      await device.disconnect(udid)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      showToast(msg)
    } finally {
      setInFlight(null)
    }
  }, [device, showToast])

  const handleForget = useCallback(async () => {
    if (!forgetUdid) return
    setForgetting(true)
    try {
      await device.forget(forgetUdid)
      // Its remembered WiFi addresses go too, so it isn't offered again.
      const name = paired.find((p) => p.udid === forgetUdid)?.name
        ?? device.devices.find((d) => d.udid === forgetUdid)?.name
      if (name) forgetWifiByName(name)
      showToast(t('device.forget_confirm_action'))
      setForgetUdid(null)
      refreshPaired()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      showToast(msg)
    } finally {
      setForgetting(false)
    }
  }, [forgetUdid, device, paired, refreshPaired, showToast, t])

  const handleRepair = useCallback(async () => {
    setRepairState('running')
    setRepairMessage('')
    try {
      const res = await wifiRepair()
      setRepairState('success')
      setRepairMessage(`${res.name || 'iPhone'} (iOS ${res.ios_version})`)
    } catch (err: unknown) {
      setRepairState('failed')
      setRepairMessage(err instanceof Error ? err.message : t('device.unknown_error'))
    }
  }, [t])

  const closeRepairDialog = useCallback(() => {
    if (repairState === 'running') return
    setShowRepairConfirm(false)
    setRepairState('idle')
    setRepairMessage('')
  }, [repairState])

  const repairCopy = (() => {
    switch (repairState) {
      case 'running':
        return { description: t('wifi.repair_running'), confirmLabel: t('wifi.repair_running') }
      case 'success':
        return {
          description: `${t('wifi.repair_success')}${repairMessage ? ` — ${repairMessage}` : ''}`,
          confirmLabel: t('generic.confirm'),
        }
      case 'failed':
        return {
          description: `${t('wifi.repair_failed')}${repairMessage ? `: ${repairMessage}` : ''}`,
          confirmLabel: t('generic.confirm'),
        }
      default:
        return { description: t('wifi.repair_confirm_body'), confirmLabel: t('wifi.repair_button') }
    }
  })()

  const selectedUdid = device.connectedDevice?.udid

  return (
    <>
      <div className="p-1.5 max-h-[300px] overflow-y-auto scrollbar-thin">
        {device.devices.length === 0 ? (
          <div className="py-10 px-4 text-center text-[12px] text-[var(--color-text-3)]">
            {t('device.no_device')}
          </div>
        ) : (
          device.devices.map((d, idx) => {
            const meta = getDeviceMeta(d, idx, selectedUdid)
            const { unsupported } = meta
            const canRevealDevMode = !!d.can_reveal_developer_mode
            const revealing = inFlight?.udid === d.udid && inFlight.action === 'reveal'
            const disconnecting = inFlight?.udid === d.udid && inFlight.action === 'disconnect'
            const connecting = inFlight?.udid === d.udid && inFlight.action === 'connect'
            const isOnline = d.is_connected
            return (
              <div
                key={d.udid}
                className="grid items-center gap-2 w-full px-2 py-2 rounded-[10px]"
                style={{ gridTemplateColumns: '36px 1fr auto' }}
              >
                <DeviceAvatar meta={meta} />
                <DeviceInfoColumn device={d} meta={meta} />
                <div className="flex items-center gap-1 shrink-0">
                  {/* AMFI Reveal Dev Mode — only when applicable */}
                  {canRevealDevMode && (
                    <button
                      type="button"
                      onClick={() => handleRevealDevMode(d.udid)}
                      disabled={revealing}
                      title={t('dev_mode.reveal_button')}
                      aria-label={t('dev_mode.reveal_button')}
                      className="w-7 h-7 grid place-items-center rounded-md text-[var(--color-text-2)] hover:text-[var(--color-text-1)] hover:bg-white/[0.06] disabled:opacity-50 disabled:cursor-wait transition-colors"
                    >
                      {revealing
                        ? <Loader2 width={13} height={13} className="animate-spin" />
                        : <Shield width={13} height={13} />}
                    </button>
                  )}
                  {/* Connect — manual, only when offline + not unsupported.
                      This is the explicit pairing/connection action; nothing
                      connects automatically on USB plug-in anymore. */}
                  {!isOnline && !unsupported && (
                    <button
                      type="button"
                      onClick={() => void handleConnect(d.udid)}
                      disabled={connecting}
                      title={t('device.connect_tooltip')}
                      aria-label={t('device.connect_tooltip')}
                      className="w-7 h-7 grid place-items-center rounded-md text-[var(--color-accent-strong)] hover:text-[var(--color-text-1)] hover:bg-white/[0.06] disabled:opacity-50 disabled:cursor-wait transition-colors"
                    >
                      {connecting
                        ? <Loader2 width={13} height={13} className="animate-spin" />
                        : <PlugZap width={13} height={13} />}
                    </button>
                  )}
                  {/* Disconnect — only when online + not unsupported */}
                  {isOnline && !unsupported && (
                    <button
                      type="button"
                      onClick={() => void handleDisconnect(d.udid)}
                      disabled={disconnecting}
                      title={t('device.disconnect_tooltip')}
                      aria-label={t('device.disconnect_tooltip')}
                      className="w-7 h-7 grid place-items-center rounded-md text-[var(--color-text-2)] hover:text-[var(--color-text-1)] hover:bg-white/[0.06] disabled:opacity-50 disabled:cursor-wait transition-colors"
                    >
                      {disconnecting
                        ? <Loader2 width={13} height={13} className="animate-spin" />
                        : <Power width={13} height={13} />}
                    </button>
                  )}
                  {/* Forget — always */}
                  <button
                    type="button"
                    onClick={() => setForgetUdid(d.udid)}
                    title={t('device.forget_tooltip')}
                    aria-label={t('device.forget_tooltip')}
                    className="w-7 h-7 grid place-items-center rounded-md text-[var(--color-error-text)]/80 hover:text-[var(--color-error-text)] hover:bg-[var(--color-danger-dim)] transition-colors"
                  >
                    <Trash2 width={13} height={13} />
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>

      {paired.length > 0 && (
        <div className="border-t border-[var(--color-border-subtle)] px-3 py-2.5 flex flex-col gap-1">
          <span className="text-[10.5px] font-semibold text-[var(--color-text-2)]">{t('device.paired_title')}</span>
          {paired.map((p) => (
            <div key={p.udid} className="flex items-center gap-2 py-0.5">
              <div className="flex-1 min-w-0 flex flex-col">
                <span className="truncate text-[11px] text-[var(--color-text-1)]">
                  {p.name || `${p.udid.slice(0, 8)}…`}
                  {p.connected && (
                    <span className="ml-1.5 text-[9.5px] text-[var(--color-accent-strong)]">{t('device.paired_connected')}</span>
                  )}
                </span>
                <span className="flex items-center gap-1.5 text-[10px] text-[var(--color-text-3)]">
                  {(p.has_usb_record || p.connection_types.includes('USB')) && (
                    <span className="inline-flex items-center gap-0.5"><Usb width={10} height={10} />USB</span>
                  )}
                  {(p.has_wifi_record || p.connection_types.includes('WIFI')) && (
                    <span className="inline-flex items-center gap-0.5"><Wifi width={10} height={10} />WiFi</span>
                  )}
                  {p.last_used && (
                    <span>{t('device.paired_last_used', { date: new Date(p.last_used).toLocaleDateString() })}</span>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setForgetUdid(p.udid)}
                title={t('device.paired_unpair')}
                aria-label={t('device.paired_unpair')}
                className="w-6 h-6 grid place-items-center rounded-md text-[var(--color-text-3)] hover:text-[var(--color-error-text)] hover:bg-[var(--color-danger-dim)]"
              >
                <X width={12} height={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="border-t border-[var(--color-border-subtle)] px-3 py-3 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => { setRepairState('idle'); setRepairMessage(''); setShowRepairConfirm(true) }}
          className="action-btn warning w-full justify-center text-[11px]"
          title={t('wifi.repair_tooltip')}
        >
          <RotateCcw width={ICON_SIZE.xs} height={ICON_SIZE.xs} />
          {t('wifi.repair_button')}
        </button>
        <p className="text-[10.5px] text-[var(--color-text-3)] leading-[1.5]">
          {t('device.popover_manage_note')}
        </p>
      </div>

      {/* Forget device confirmation */}
      <ConfirmDialog
        open={!!forgetUdid}
        title={t('device.forget_confirm_title')}
        description={t('device.forget_confirm_body')}
        confirmLabel={t('device.forget_confirm_action')}
        cancelLabel={t('generic.cancel')}
        tone="danger"
        busy={forgetting}
        onConfirm={() => void handleForget()}
        onCancel={() => { if (!forgetting) setForgetUdid(null) }}
      />

      {/* Repair pairing dialog (with running/success/failed states) */}
      <ConfirmDialog
        open={showRepairConfirm}
        title={t('wifi.repair_confirm_title')}
        description={repairCopy.description}
        confirmLabel={repairCopy.confirmLabel}
        cancelLabel={t('generic.cancel')}
        tone="default"
        busy={repairState === 'running'}
        onConfirm={() => {
          if (repairState === 'idle') void handleRepair()
          else closeRepairDialog()
        }}
        onCancel={closeRepairDialog}
      />
    </>
  )
}
