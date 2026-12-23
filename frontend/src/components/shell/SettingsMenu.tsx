import React, { useState, useRef, useEffect } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { setCoordFormat, useCoordFormat, type CoordSystem, type CoordOrder } from '../../lib/coordFormat'
import { STORAGE_KEYS } from '../../lib/storage-keys'
import { readLS, writeLS } from '../../lib/local-storage'
import { getWifiKeepalive, setWifiKeepalive } from '../../services/api'
import { devWarn } from '../../lib/dev-log'
import { formatCountdown } from '../../lib/format'
import { useSimActions } from '../../contexts/SimContext'
import { useSimOverview } from '../../contexts/SimDerivedContext'
import { useSimSettings } from '../../contexts/SimSettingsContext'
import { useDeviceContext } from '../../contexts/DeviceContext'
import { useAvatarContext } from '../../contexts/AvatarContext'
import { useToastContext } from '../../contexts/ToastContext'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useEscLayer } from '../../hooks/useModalDismiss'
import { useI18n, useT, type Lang } from '../../i18n'
import AvatarPicker from './AvatarPicker'
import SetInitialPositionDialog from './SetInitialPositionDialog'
import GoldDittoDialog from './GoldDittoDialog'
import PhoneControlDialog from './PhoneControlDialog'
import GooglePlacesKeyRow from './GooglePlacesKeyRow'
import Toggle from '../ui/Toggle'
import KebabMenu, { type KebabMenuItem } from '../ui/KebabMenu'
import { AVATAR_PRESETS } from '../../lib/avatars'
import pkg from '../../../package.json'
import { DEFAULT_SEARCH_PROVIDER } from '../../services/geocodeApi'
import { FOCUSABLE_SELECTOR } from '../../hooks/useFocusTrap'
import { desktopBridge, type RenderModeInfo } from '../../lib/desktopBridge'

const APP_VERSION = pkg.version

const LAYER_OPTIONS = [
  { key: 'osm', label: 'OSM' },
  { key: 'esri_street', label: 'ESRI Street' },
  { key: 'esri_topo', label: 'ESRI Topo' },
  { key: 'opentopo', label: 'OpenTopoMap' },
  { key: 'esri', label: 'ESRI Imagery' },
] as const

// Address-search providers. Brand names render verbatim (no translation).
// 'arcgis' is the default keyless backend (Chinese POIs); 'google' additionally needs the
// API key from GooglePlacesKeyRow.
const SEARCH_PROVIDERS = [
  { key: 'arcgis', label: 'ArcGIS' },
  { key: 'nominatim', label: 'Nominatim' },
  { key: 'photon', label: 'Photon' },
  { key: 'google', label: 'Google' },
] as const

function readSearchProvider(): string {
  const v = readLS(STORAGE_KEYS.searchProvider)
  if (v === 'arcgis' || v === 'nominatim' || v === 'photon' || v === 'google') return v
  return DEFAULT_SEARCH_PROVIDER
}

interface SettingsMenuProps {
  open: boolean
  onClose: () => void
  layerKey: string
  onLayerChange: (key: string) => void
}

// Settings popover: the everyday rows first, the rest folded under
// "Advanced". Rows carry no icons; the label says what they are.
export default function SettingsMenu({ open, onClose, layerKey, onLayerChange }: SettingsMenuProps) {
  const t = useT()
  const { showToast } = useToastContext()
  const { lang, setLang } = useI18n()
  const { handleOpenLog } = useSimActions()
  // Overview, not useSimState: the degraded set is all this menu needs, and
  // it must not re-render on every position tick.
  const { tunnelDegradedUdids } = useSimOverview()
  const { cooldown, cooldownEnabled, handleToggleCooldown } = useSimSettings()
  const device = useDeviceContext()

  const coordFmt = useCoordFormat()
  const COORD_SYSTEMS: ReadonlyArray<{ key: CoordSystem; label: string }> = [
    { key: 'wgs84', label: 'WGS84' },
    { key: 'gcj02', label: t('settings.coord_gcj02') },
    { key: 'bd09', label: t('settings.coord_bd09') },
  ]
  const COORD_ORDERS: ReadonlyArray<{ key: CoordOrder; label: string }> = [
    { key: 'latlng', label: t('settings.coord_order_latlng') },
    { key: 'lnglat', label: t('settings.coord_order_lnglat') },
  ]

  const [initialOpen, setInitialOpen] = useState(false)
  const [goldDittoOpen, setGoldDittoOpen] = useState(false)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)

  // Address-search provider selection, persisted to localStorage and read
  // by `services/api.ts::searchAddress`. The Google API-key row is only
  // shown when Google is the active provider.
  const [searchProvider, setSearchProvider] = useState<string>(readSearchProvider)
  const persistSearchProvider = (p: string) => {
    setSearchProvider(p)
    writeLS(STORAGE_KEYS.searchProvider, p)
  }

  // WiFi keep-alive lives server-side (the background loop reads it), so the
  // toggle reflects backend state. Load it when the popover opens; write
  // through optimistically and roll back if the PUT fails.
  const [wifiKeepalive, setWifiKeepaliveState] = useState(false)
  useEffect(() => {
    if (!open) return
    let aborted = false
    getWifiKeepalive()
      .then((r) => { if (!aborted) setWifiKeepaliveState(!!r.enabled) })
      .catch((e) => devWarn('[settings] getWifiKeepalive failed', e))
    return () => { aborted = true }
  }, [open])
  const handleToggleWifiKeepalive = (next: boolean) => {
    setWifiKeepaliveState(next)
    setWifiKeepalive(next).catch((e) => {
      devWarn('[settings] setWifiKeepalive failed', e)
      setWifiKeepaliveState(!next) // roll back on failure
      // Surface the rollback so the toggle doesn't just silently snap back.
      showToast(t('settings.wifi_keepalive_failed'))
    })
  }

  // Hardware acceleration (desktop app only). Saved by the main process and
  // applied on the next launch, so the row offers a restart once the saved
  // mode differs from the running one.
  const [renderMode, setRenderModeState] = useState<RenderModeInfo | null>(null)
  useEffect(() => {
    if (!open) return
    const bridge = desktopBridge()
    if (!bridge?.getRenderMode || !bridge.setRenderMode) return
    let aborted = false
    bridge.getRenderMode()
      .then((r) => { if (!aborted) setRenderModeState(r) })
      .catch((e) => devWarn('[settings] getRenderMode failed', e))
    return () => { aborted = true }
  }, [open])
  const handleToggleHardware = (on: boolean) => {
    const bridge = desktopBridge()
    if (!renderMode || !bridge?.setRenderMode) return
    const mode = on ? 'hardware' : 'software'
    const prev = renderMode
    setRenderModeState({ ...renderMode, saved: mode, auto: false })
    bridge.setRenderMode(mode)
      .then((r) => { if (!r.ok) throw new Error('save failed') })
      .catch((e) => {
        devWarn('[settings] setRenderMode failed', e)
        setRenderModeState(prev)
        showToast(t('settings.hw_accel_failed'))
      })
  }

  const popoverRef = useRef<HTMLDivElement>(null)
  const avatarRowRef = useRef<HTMLDivElement>(null)
  const [avatarPickerAnchor, setAvatarPickerAnchor] = useState<DOMRect | null>(null)

  const avatarCtx = useAvatarContext()
  const avatarPresetKey = avatarCtx.current.kind === 'preset' ? avatarCtx.current.key : null
  const avatarPreset = avatarPresetKey
    ? AVATAR_PRESETS.find((p) => p.key === avatarPresetKey) ?? AVATAR_PRESETS[0]
    : null
  const AvatarIcon = avatarPreset?.Icon

  // "Dual" means "two devices we can act on right now." Exclude any
  // peer mid-tunnel-reconnect from the count — the user shouldn't see
  // the cooldown toggle grayed out just because the second phone is
  // re-handshaking its DVT channel. A truly disconnected device is
  // already excluded by the upstream `is_connected` filter on
  // `connectedDevices`.
  const dualDevice =
    device.connectedDevices.filter((d) => !tunnelDegradedUdids.includes(d.udid)).length >= 2

  // Outside-click dismissal — kept inline (rather than `useOutsideClick`)
  // because the predicate has trigger and avatar-picker exemptions that
  // need access to the actual event target. Standardised on `pointerdown`
  // so the dismissal also fires for touch and pen input — Electron windows
  // running on a touchscreen wouldn't close otherwise.
  useEffect(() => {
    if (!open) return
    const handler = (e: PointerEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('[data-settings-trigger]')) return
      // Keep the popover open while the avatar picker is driving its own
      // outside-click dismissal. Otherwise clicks inside the picker would
      // bubble up and collapse the settings menu behind it.
      if (target.closest('[data-avatar-picker]')) return
      // Same problem for any KebabMenu dropdown (language / map-layer rows):
      // it portals to document.body, so its items sit *outside* popoverRef.
      // Without this exemption, the pointerdown that selects an option first
      // closes (and unmounts) the settings popover, so the option's later
      // `click` → onSelect never fires — the row looks unresponsive.
      if (target.closest('[role="menu"]')) return
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        onClose()
      }
    }
    document.addEventListener('pointerdown', handler)
    return () => document.removeEventListener('pointerdown', handler)
  }, [open, onClose])

  // Esc through the shared layer stack: an open language / map-layer /
  // search-provider menu or the avatar picker sits above this popover and
  // takes the first Esc.
  useEscLayer(open, onClose)

  // Keyboard accessibility: trap Tab focus inside the popover, move focus in
  // on open, and restore it to the trigger on close. The trap releases while
  // the avatar picker (a separate anchored portal) is open so the picker can
  // own focus.
  useFocusTrap(popoverRef, open && !avatarPickerAnchor)
  const restoreFocusRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!open) return
    restoreFocusRef.current = document.activeElement as HTMLElement | null
    const tid = setTimeout(() => {
      popoverRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus()
    }, 0)
    return () => {
      clearTimeout(tid)
      restoreFocusRef.current?.focus?.()
    }
  }, [open])

  if (!open && !initialOpen && !goldDittoOpen && !phoneOpen) return null

  return (
    <>
      {/* Popover */}
      {open && (
        <div
          data-fc="popover.settings"
          ref={popoverRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('settings.title')}
          className={[
            'surface-popup',
            'fixed top-[68px] right-4 w-80 z-[var(--z-drawer)]',
            'max-h-[calc(100vh-84px)] overflow-y-auto scrollbar-thin rounded-lg px-2 pt-4 pb-3',
            'flex flex-col gap-3 text-[13px] text-[var(--color-text-1)]',
            'anim-scale-in-tl',
          ].join(' ')}
          style={{ transformOrigin: 'top right' }}
        >
          <h2 className="px-3 text-[16px] font-semibold">{t('settings.title')}</h2>

          {/* Everyday rows. Everything set once and left alone sits under
              "Advanced", folded until asked for. */}
          <section>
            <SettingsRow
              label={t('settings.gold_ditto')}
              onClick={() => { setGoldDittoOpen(true); onClose() }}
              chevron
            />
            <SettingsRow
              label={t('phone.title')}
              onClick={() => { setPhoneOpen(true); onClose() }}
              chevron
            />
            <ChoiceRow
              label={t('settings.map_layer')}
              value={LAYER_OPTIONS.find((o) => o.key === layerKey)?.label ?? layerKey}
              ariaLabel={t('settings.map_layer')}
              items={LAYER_OPTIONS.map(({ key, label }) => ({
                id: key,
                label,
                onSelect: () => onLayerChange(key),
              }))}
            />
            <ChoiceRow
              label={t('settings.language')}
              value={lang === 'zh' ? t('lang.zh_native') : t('lang.en_native')}
              ariaLabel={t('settings.language_aria')}
              items={[
                { id: 'zh', label: t('lang.zh_native'), onSelect: () => setLang('zh' as Lang) },
                { id: 'en', label: t('lang.en_native'), onSelect: () => setLang('en' as Lang) },
              ]}
            />
            <SettingsRow
              label={
                <span className="flex flex-col py-1.5">
                  <span>{t('settings.cooldown_label')}</span>
                  <span className="text-[11px] text-[var(--color-text-3)] whitespace-normal">
                    {t('settings.cooldown_desc')}
                  </span>
                </span>
              }
              disabled={dualDevice}
              title={dualDevice ? t('status.cooldown_dual_disabled') : t('status.cooldown_tooltip')}
              trailing={
                <div className="flex items-center gap-2">
                  {cooldown > 0 && (
                    <span className="text-[11px] text-[var(--color-amber-text)] bg-[var(--color-amber-dim)] px-1.5 py-0.5 rounded-full font-mono">
                      {formatCountdown(cooldown)}
                    </span>
                  )}
                  <Toggle
                    checked={cooldownEnabled && !dualDevice}
                    onChange={(v) => { if (!dualDevice) handleToggleCooldown(v) }}
                    ariaLabel={t('settings.toggle_cooldown_aria')}
                  />
                </div>
              }
            />
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              aria-expanded={advancedOpen}
              className={`${ROW_CLASS} ${ROW_HOVER}`}
            >
              <span className="flex-1 min-w-0 truncate">{t('settings.advanced')}</span>
              <ChevronDown
                className={[
                  'w-3 h-3 shrink-0 text-[var(--color-text-3)] transition-transform duration-200',
                  advancedOpen ? 'rotate-180' : '',
                ].join(' ')}
                aria-hidden="true"
              />
            </button>
          </section>

          {advancedOpen && (
            <section className="border-t border-[var(--color-border)] pt-3">
            <ChoiceRow
              label={t('settings.search_provider')}
              value={SEARCH_PROVIDERS.find((o) => o.key === searchProvider)?.label ?? searchProvider}
              ariaLabel={t('settings.search_provider_aria')}
              items={SEARCH_PROVIDERS.map(({ key, label }) => ({
                id: key,
                label,
                onSelect: () => persistSearchProvider(key),
              }))}
            />
            {/* Google key field only matters when Google is selected. */}
            {searchProvider === 'google' && <GooglePlacesKeyRow />}
            <ChoiceRow
              label={t('settings.coord_system')}
              value={COORD_SYSTEMS.find((o) => o.key === coordFmt.system)?.label ?? coordFmt.system}
              ariaLabel={t('settings.coord_system')}
              items={COORD_SYSTEMS.map(({ key, label }) => ({
                id: key,
                label,
                onSelect: () => setCoordFormat({ ...coordFmt, system: key }),
              }))}
            />
            <ChoiceRow
              label={t('settings.coord_order')}
              value={COORD_ORDERS.find((o) => o.key === coordFmt.order)?.label ?? coordFmt.order}
              ariaLabel={t('settings.coord_order')}
              items={COORD_ORDERS.map(({ key, label }) => ({
                id: key,
                label,
                onSelect: () => setCoordFormat({ ...coordFmt, order: key }),
              }))}
            />
            <div ref={avatarRowRef}>
              <SettingsRow
                label={t('avatar.picker_title')}
                onClick={() => {
                  const r = avatarRowRef.current?.getBoundingClientRect()
                  if (r) setAvatarPickerAnchor(r)
                }}
                trailing={
                  <span className="flex items-center gap-1.5">
                    <span className="w-6 h-6 rounded-full grid place-items-center bg-white/[0.04] border border-[var(--color-border)] overflow-hidden">
                      {avatarCtx.current.kind === 'custom' && avatarCtx.customDataUrl ? (
                        <img
                          src={avatarCtx.customDataUrl}
                          alt=""
                          width={22}
                          height={22}
                          style={{ borderRadius: '50%', objectFit: 'cover' }}
                        />
                      ) : AvatarIcon ? (
                        <AvatarIcon className="w-[14px] h-[14px] text-[var(--color-accent-strong)]" strokeWidth={2} />
                      ) : null}
                    </span>
                    <ChevronRight className="w-3 h-3 text-[var(--color-text-3)] opacity-60" />
                  </span>
                }
              />
            </div>
            <SettingsRow
              label={t('status.set_initial')}
              onClick={() => { setInitialOpen(true); onClose() }}
              chevron
            />
            <SettingsRow
              label={t('settings.wifi_keepalive')}
              title={t('settings.wifi_keepalive_hint')}
              trailing={
                <Toggle
                  checked={wifiKeepalive}
                  onChange={handleToggleWifiKeepalive}
                  ariaLabel={t('settings.wifi_keepalive_aria')}
                />
              }
            />
            {renderMode && (
              <SettingsRow
                label={
                  <span className="flex flex-col">
                    <span>{t('settings.hw_accel')}</span>
                    {renderMode.auto && (
                      <span className="text-[11px] text-[var(--color-amber-text)] whitespace-normal">
                        {t('settings.hw_accel_auto_off')}
                      </span>
                    )}
                  </span>
                }
                title={t('settings.hw_accel_hint')}
                trailing={
                  <div className="flex items-center gap-2">
                    {renderMode.saved !== renderMode.current && (
                      <button
                        type="button"
                        className="text-[11px] font-semibold text-[var(--color-accent-strong)] hover:underline cursor-pointer"
                        onClick={() => { desktopBridge()?.relaunch?.().catch(() => { /* quitting */ }) }}
                      >
                        {t('settings.restart_now')}
                      </button>
                    )}
                    <Toggle
                      checked={renderMode.saved === 'hardware'}
                      onChange={handleToggleHardware}
                      ariaLabel={t('settings.hw_accel')}
                    />
                  </div>
                }
              />
            )}
            <SettingsRow
              label={t('status.open_log')}
              onClick={() => { handleOpenLog(); onClose() }}
              chevron
            />
            </section>
          )}

          <p className="px-3 font-mono text-[11px] text-[var(--color-text-3)]">
            {t('settings.version')} {APP_VERSION}
          </p>
        </div>
      )}

      {/* Avatar picker portal — opens anchored to the Settings row,
          dismisses on its own outside-click handling. */}
      {avatarPickerAnchor && (
        <AvatarPicker
          anchor={avatarPickerAnchor}
          onClose={() => setAvatarPickerAnchor(null)}
        />
      )}

      {/* Set Initial Position modal — extracted into its own component so
          the popover doesn't carry the dialog's state machinery on every
          render. The dialog self-loads the current value when opened. */}
      <SetInitialPositionDialog
        open={initialOpen}
        onClose={() => setInitialOpen(false)}
      />

      <GoldDittoDialog
        open={goldDittoOpen}
        onClose={() => setGoldDittoOpen(false)}
      />

      <PhoneControlDialog
        open={phoneOpen}
        onClose={() => setPhoneOpen(false)}
      />
    </>
  )
}

// ─── Subcomponents ──────────────────────────────────────────────────

const ROW_CLASS = 'flex items-center gap-2 w-full min-h-9 px-3 rounded-md text-left transition-colors'
const ROW_HOVER = 'hover:bg-[var(--color-surface-hover)] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-accent)]'

function RowChevron() {
  return <ChevronRight className="w-3 h-3 shrink-0 text-[var(--color-text-3)]" aria-hidden="true" />
}

interface SettingsRowProps {
  label: React.ReactNode
  trailing?: React.ReactNode
  /** Opens something: show the arrow at the end. */
  chevron?: boolean
  /** Without it the row is presentational (its trailing control acts). */
  onClick?: () => void
  disabled?: boolean
  title?: string
}

function SettingsRow({ label, trailing, chevron, onClick, disabled, title }: SettingsRowProps) {
  const body = (
    <>
      <span className={['flex-1 min-w-0 truncate', disabled ? 'text-[var(--color-text-3)]' : ''].join(' ')}>
        {label}
      </span>
      {trailing != null && <span className="shrink-0">{trailing}</span>}
      {chevron && <RowChevron />}
    </>
  )
  return onClick
    ? <button type="button" onClick={onClick} disabled={disabled} title={title} className={`${ROW_CLASS} ${ROW_HOVER}`}>{body}</button>
    : <div title={title} className={ROW_CLASS}>{body}</div>
}

// Row that picks one of N options: shows the current value, opens a menu.
interface ChoiceRowProps {
  label: React.ReactNode
  value: React.ReactNode
  items: KebabMenuItem[]
  ariaLabel: string
}

function ChoiceRow({ label, value, items, ariaLabel }: ChoiceRowProps) {
  return (
    <KebabMenu
      items={items}
      ariaLabel={ariaLabel}
      align="end"
      trigger={
        <button type="button" className={`${ROW_CLASS} ${ROW_HOVER}`}>
          <span className="flex-1 min-w-0 truncate">{label}</span>
          <span className="text-[12px] text-[var(--color-text-3)]">{value}</span>
          <RowChevron />
        </button>
      }
    />
  )
}
