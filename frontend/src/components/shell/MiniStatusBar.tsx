import { useCallback, useState } from 'react'
import { Copy, Check, Usb, Wifi, MapPin, MapPinOff } from 'lucide-react'
import { useSimActions, useSimState } from '../../contexts/SimContext'
import { useSimDerived } from '../../contexts/SimDerivedContext'
import { useDeviceContext } from '../../contexts/DeviceContext'
import { useConnectionHealth } from '../../contexts/ConnectionHealthContext'
import { useI18n, useT } from '../../i18n'
import { useReverseGeocode } from '../../hooks/useReverseGeocode'
import { useWeather } from '../../hooks/useWeather'
import WeatherChip from './WeatherChip'
import { DEVICE_COLORS, DEVICE_LETTERS } from '../../lib/constants'
import type { DeviceInfo } from '../../hooks/useDevice'
import { copyToClipboard } from '../../lib/clipboard'
import { formatCoord } from '../../lib/format'

export default function MiniStatusBar() {
  const t = useT()
  const { lang } = useI18n()
  const { backendPositionSynced } = useSimState()
  const { handleRestore } = useSimActions()
  const { currentPos, isRunning } = useSimDerived()
  const device = useDeviceContext()
  const health = useConnectionHealth()
  const { countryCode, country } = useReverseGeocode(currentPos, lang, { paused: isRunning })
  const weather = useWeather(currentPos, { paused: isRunning })

  const isSimulating = backendPositionSynced

  const isDual = device.connectedDevices.length >= 2
  const isStale = health.device === 'stale'

  return (
    <div
      data-fc="status.mini-bar"
      className="fixed top-[76px] left-4 z-[var(--z-ui)] flex flex-col items-start gap-2 max-w-[288px] w-[288px]"
      aria-label={t('shell.status_aria')}
    >
      {isDual ? (
        <DualDevicePills devices={device.connectedDevices.slice(0, 2)} stale={isStale} />
      ) : (
        <LivePosCard
          currentPos={currentPos}
          isSimulating={isSimulating}
          stale={isStale}
          countryCode={countryCode}
          country={country}
          weather={weather}
        />
      )}
      {/* Only while a virtual location is actually set on the phone. */}
      {isSimulating && (isDual || currentPos) && (
        <button
          type="button"
          data-fc="status.restore"
          onClick={handleRestore}
          className="glass-pill inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-medium text-[var(--color-text-2)] hover:text-[var(--color-text-1)] hover:bg-[var(--color-surface-hover)] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] outline-none"
        >
          <MapPinOff className="w-3.5 h-3.5" aria-hidden="true" />
          {isDual ? t('status.restore_all') : t('status.restore')}
        </button>
      )}
    </div>
  )
}

// ─── Device pill ──────────────────────────────────────────────

interface DevicePillProps {
  dev: DeviceInfo | undefined
  letter: typeof DEVICE_LETTERS[number]
  color: string
  coord?: { lat: number; lng: number } | null
  stale?: boolean
  /** True while a `tunnel_degraded` is outstanding for this device — the
   *  DVT channel is reconnecting. Orthogonal to `stale` (which is about
   *  the WS transport between renderer and backend, not the renderer-
   *  to-iPhone tunnel). Both can be true simultaneously; the tooltip
   *  prefers `degraded` because that's the user-actionable state. */
  degraded?: boolean
}

function DevicePill({ dev, letter, color, coord, stale, degraded }: DevicePillProps) {
  const t = useT()
  if (!dev) return null
  const isNetwork = dev.connection_type === 'Network'
  const titleText = degraded
    ? `${dev.name} · ${t('device.chip_state_reconnecting')}`
    : stale
      ? `${dev.name} · ${t('conn.stale_tooltip')}`
      : dev.name
  return (
    <div
      className="glass-pill-medium inline-flex items-center gap-2.5 h-11 pl-2 pr-4 text-[12px] font-medium transition-opacity"
      title={titleText}
      data-stale={stale ? 'true' : undefined}
      data-degraded={degraded ? 'true' : undefined}
      style={stale ? { opacity: 0.55 } : undefined}
    >
      <span
        className="w-6 h-6 rounded-full grid place-items-center text-[11px] font-semibold"
        style={{
          background: color,
          color: 'var(--color-surface-0)',
          boxShadow: 'var(--shadow-avatar-ring-dark)',
        }}
        aria-hidden="true"
      >
        {letter}
      </span>
      <div className="flex flex-col leading-tight min-w-0">
        <span className="text-[13px] font-medium text-[var(--color-text-1)] truncate max-w-[150px]">
          {dev.name}
        </span>
        {coord && (
          <span className="font-mono text-[11px] text-[var(--color-text-3)]">
            {formatCoord(coord, 4)}
          </span>
        )}
      </div>
      <span className="w-px h-4 bg-[var(--color-border-strong)] shrink-0" aria-hidden="true" />
      <span
        className="inline-flex items-center gap-1.5 font-mono text-[11px] shrink-0"
        style={{
          color: degraded ? 'var(--color-device-paused)' : 'var(--color-success-text)',
        }}
      >
        <span
          className="w-1.5 h-1.5 rounded-full"
          style={{
            background: degraded ? 'var(--color-device-paused)' : 'var(--color-success-text)',
            animation: degraded ? 'chip-pulse 1.6s ease-in-out infinite' : undefined,
          }}
          aria-hidden="true"
        />
        {degraded
          ? t('device.chip_state_reconnecting')
          : isNetwork
            ? <><Wifi className="w-2.5 h-2.5" />Wi-Fi</>
            : <><Usb className="w-2.5 h-2.5" />USB</>}
      </span>
    </div>
  )
}

function DualDevicePills({ devices, stale }: { devices: DeviceInfo[]; stale?: boolean }) {
  const { runtimes } = useSimState()
  return (
    <>
      {devices.map((dev, i) => (
        <DevicePill
          key={dev.udid}
          dev={dev}
          letter={DEVICE_LETTERS[i]}
          color={DEVICE_COLORS[i]}
          coord={runtimes[dev.udid]?.currentPos ?? null}
          stale={stale}
          degraded={!!runtimes[dev.udid]?.tunnelDegraded}
        />
      ))}
    </>
  )
}

// ─── Virtual position: coordinate + where it is ──────────────

interface LivePosCardProps {
  currentPos: { lat: number; lng: number } | null
  isSimulating: boolean
  stale?: boolean
  countryCode?: string | null
  country?: string | null
  weather?: ReturnType<typeof useWeather>
}

function LivePosCard({
  currentPos, isSimulating, stale,
  countryCode, country, weather,
}: LivePosCardProps) {
  const t = useT()
  const [copied, setCopied] = useState(false)

  const handleCopy = useCallback(() => {
    if (!currentPos) return
    const txt = formatCoord(currentPos)
    void copyToClipboard(txt).then((ok) => {
      if (!ok) return
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }, [currentPos])

  return (
    <section
      data-fc="status.live-pos"
      className="surface-dock w-full flex items-center gap-2.5 min-h-[60px] py-3 pl-4 pr-3 transition-opacity"
      data-stale={stale ? 'true' : undefined}
      style={stale ? { opacity: 0.55 } : undefined}
      title={stale ? t('conn.stale_tooltip') : undefined}
      aria-label={t('status.virtual_position')}
    >
      {currentPos ? (
        <>
          <MapPin className="w-4 h-4 shrink-0 text-[var(--color-accent-strong)]" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <div className="font-mono text-[13px] font-medium tabular-nums whitespace-nowrap">
              {formatCoord(currentPos)}
            </div>
            <div className="flex items-center gap-2 mt-0.5 text-[12px] text-[var(--color-text-3)] empty:hidden">
              {countryCode && (
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <img
                    src={`https://flagcdn.com/w40/${countryCode}.png`}
                    alt=""
                    width={16}
                    height={12}
                    className="rounded-[2px] shrink-0"
                    onError={(e) => { e.currentTarget.style.display = 'none' }}
                  />
                  <span className="truncate">{country || countryCode.toUpperCase()}</span>
                </span>
              )}
              {weather && <WeatherChip snapshot={weather} size={12} />}
              {isSimulating && <span className="text-[11px] text-[var(--color-accent-strong)]">SIM</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="w-8 h-8 shrink-0 rounded-md grid place-items-center text-[var(--color-text-3)] hover:text-[var(--color-text-1)] hover:bg-[var(--color-surface-hover)] transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
            aria-label={t('status.copy_coord')}
            title={t('status.copy_coord')}
          >
            {copied
              ? <Check className="w-3.5 h-3.5 text-[var(--color-success-text)]" />
              : <Copy className="w-3.5 h-3.5" />}
          </button>
        </>
      ) : (
        <>
          <MapPinOff className="w-4 h-4 shrink-0 text-[var(--color-text-3)]" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-medium">{t('status.no_position_title')}</div>
            <div className="mt-0.5 text-[12px] text-[var(--color-text-3)]">{t('status.no_position_hint')}</div>
          </div>
        </>
      )}
    </section>
  )
}
