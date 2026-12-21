import { useState } from 'react'
import { ChevronDown, ChevronRight, X } from 'lucide-react'
import { useT } from '../../i18n'
import { groupRecentWifi, type RecentWifiEntry } from '../../lib/recentWifi'

interface RecentWifiListProps {
  entries: RecentWifiEntry[]
  currentNetwork: string | null
  onPick: (e: RecentWifiEntry) => void
  onRemove: (e: RecentWifiEntry) => void
}

/** Remembered WiFi addresses: this network's first, the rest folded. */
export default function RecentWifiList({ entries, currentNetwork, onPick, onRemove }: RecentWifiListProps) {
  const t = useT()
  const [othersOpen, setOthersOpen] = useState(false)
  if (entries.length === 0) return null
  const { current, others } = groupRecentWifi(entries, currentNetwork)

  const row = (e: RecentWifiEntry) => (
    <div key={`${e.network}|${e.ip}`} className="flex items-center gap-1.5 py-0.5">
      <button
        type="button"
        onClick={() => onPick(e)}
        className="flex-1 min-w-0 flex items-center gap-2 text-left px-1.5 py-1 rounded-md hover:bg-white/[0.06]"
      >
        <span className="truncate text-[11px] text-[var(--color-text-1)]">{e.name || e.ip}</span>
        <span className="font-mono text-[10px] text-[var(--color-text-3)] shrink-0">{e.ip}:{e.port}</span>
      </button>
      <button
        type="button"
        onClick={() => onRemove(e)}
        title={t('wifi.recent_remove')}
        aria-label={t('wifi.recent_remove')}
        className="w-6 h-6 grid place-items-center rounded-md text-[var(--color-text-3)] hover:text-[var(--color-error-text)] hover:bg-[var(--color-danger-dim)]"
      >
        <X width={11} height={11} />
      </button>
    </div>
  )

  return (
    <div className="flex flex-col gap-1 p-2 rounded-lg border border-[var(--color-border-subtle)] bg-white/[0.02]">
      <span className="text-[10.5px] font-semibold text-[var(--color-text-2)]">
        {t('wifi.recent_title')}
        {currentNetwork && (
          <span className="ml-1 font-mono font-normal text-[var(--color-text-3)]">{currentNetwork}</span>
        )}
      </span>
      {current.length > 0
        ? current.map(row)
        : <span className="text-[10.5px] text-[var(--color-text-3)]">{t('wifi.recent_none_here')}</span>}
      {others.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setOthersOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-[10.5px] text-[var(--color-text-3)] hover:text-[var(--color-text-2)] self-start"
            aria-expanded={othersOpen}
          >
            {othersOpen ? <ChevronDown width={11} height={11} /> : <ChevronRight width={11} height={11} />}
            {t('wifi.recent_other_networks', { n: others.length })}
          </button>
          {othersOpen && others.map(row)}
        </>
      )}
    </div>
  )
}
