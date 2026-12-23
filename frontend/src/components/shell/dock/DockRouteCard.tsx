import { Star, MapPin, LocateFixed } from 'lucide-react'
import { useSimDerived } from '../../../contexts/SimDerivedContext'
import { useBookmarkContext } from '../../../contexts/BookmarkContext'
import { SimMode } from '../../../hooks/useSimulation'
import { useT } from '../../../i18n'
import { formatCoordCardinal } from '../../../lib/format'
import { PointBadge, RowIconButton } from './controls'

type LatLng = { lat: number; lng: number }

interface DockRouteCardProps {
  mode: SimMode
}

// Origin / destination rows. Teleport shows the destination only; Navigate
// adds the live `currentPos` above it. The star saves a point as a bookmark.
export default function DockRouteCard({ mode }: DockRouteCardProps) {
  const t = useT()
  const { currentPos, destPos } = useSimDerived()
  const { handleAddBookmark } = useBookmarkContext()
  return (
    <div className="flex flex-col gap-0.5">
      {mode === SimMode.Navigate && (
        <PointRow
          origin
          label={t('teleport.my_location')}
          coord={currentPos}
          placeholder={t('teleport.no_position')}
          onBookmark={handleAddBookmark}
        />
      )}
      <PointRow
        label={t('teleport.destination')}
        coord={destPos}
        placeholder={t('teleport.add_destination')}
        onBookmark={handleAddBookmark}
      />
    </div>
  )
}

interface PointRowProps {
  origin?: boolean
  label: string
  coord: LatLng | null
  placeholder: string
  onBookmark: (lat: number, lng: number) => void
}

function PointRow({ origin, label, coord, placeholder, onBookmark }: PointRowProps) {
  const t = useT()
  return (
    <div className="flex items-center gap-2.5 h-9 pl-1.5 pr-1">
      <PointBadge origin={origin}>
        {origin ? <LocateFixed className="w-3 h-3" /> : <MapPin className="w-3 h-3" />}
      </PointBadge>
      <span className="min-w-[72px] text-[13px] text-[var(--color-text-1)]">{label}</span>
      {coord ? (
        <>
          <span className="flex-1 font-mono text-[12px] text-[var(--color-text-2)]">
            {formatCoordCardinal(coord)}
          </span>
          <RowIconButton label={t('shell.bookmark_save')} onClick={() => onBookmark(coord.lat, coord.lng)}>
            <Star className="w-[13px] h-[13px]" />
          </RowIconButton>
        </>
      ) : (
        <span className="flex-1 text-[12px] text-[var(--color-text-3)]">{placeholder}</span>
      )}
    </div>
  )
}
