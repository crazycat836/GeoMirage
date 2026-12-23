import { MapPin } from 'lucide-react'

// Glass-pill brand chip shown in the top-left. Logo badge + product name.
// Mirrors the redesign/Home aesthetic — translucent surface that reads
// against any map tile beneath it.
export default function Brand() {
  return (
    <div data-fc="topbar.brand" className="glass-pill inline-flex items-center gap-2.5 h-11 pl-2 pr-4">
      <div
        className="w-7 h-7 rounded-full grid place-items-center bg-[var(--color-accent-dim)] text-[var(--color-accent-strong)]"
        aria-hidden="true"
      >
        <MapPin className="w-3.5 h-3.5" />
      </div>
      <span className="text-[13px] font-semibold tracking-[-0.01em]">
        GeoMirage
      </span>
    </div>
  )
}
