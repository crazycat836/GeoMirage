import React from 'react'
import { LocateFixed, MapPin, X, Star, Dices, GripVertical } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { haversineM } from '../../../lib/geo'
import { formatCoordCardinal, formatDistanceM } from '../../../lib/format'
import { useDragReorder } from '../../../hooks/useDragReorder'
import { useT } from '../../../i18n'
import ReorderableList from '../../ui/ReorderableList'
import type { ChainPoint } from './dockModel'
import { PointBadge, RowIconButton, SmallButton } from './controls'

interface WaypointListProps {
  points: readonly ChainPoint[]
  /** Shown in the empty state only; with points the dock header has it. */
  onRandom?: () => void
  onRemove?: (id: string) => void
  onBookmark?: (point: { lat: number; lng: number }) => void
  /** Reorder the stops (index >= 1; the start stays fixed). Receives the new
   *  order of stop ids ('wp-<originalIndex>'). When omitted, rows aren't
   *  draggable. */
  onReorder?: (orderedStopIds: string[]) => void
}

export default function WaypointList({
  points, onRandom, onRemove, onBookmark, onReorder,
}: WaypointListProps) {
  const t = useT()
  const start = points[0]
  const stops = points.slice(1)
  const canReorder = !!onReorder && stops.length >= 2

  // Hooks must run unconditionally: pass null when reorder is unavailable.
  const { sensors, handleDragEnd } = useDragReorder(
    canReorder ? stops : null,
    (p) => p.id,
    (ids) => onReorder?.(ids),
  )

  if (!start) {
    return (
      <div className="flex items-center gap-2.5 h-11 pl-3.5 pr-[5px] rounded-md border border-dashed border-[var(--color-border-strong)] text-[13px] text-[var(--color-text-3)]">
        <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="flex-1 min-w-0 truncate">{t('chain.add_hint')}</span>
        {onRandom && <SmallButton Icon={Dices} onClick={onRandom}>{t('chain.random_stop')}</SmallButton>}
      </div>
    )
  }

  const rows = stops.map((pt, j) => {
    const n = j + 1
    const props: StopRowProps = {
      pt, n, label: t('panel.waypoint_num', { n }), legM: legDistance(points[j], pt), onRemove,
    }
    return canReorder ? <SortableStopRow key={pt.id} {...props} /> : <StopRow key={pt.id} {...props} />
  })

  return (
    // Five rows fit; more scroll inside the list so the dock never covers
    // the map on a long route.
    <div className="flex flex-col gap-0.5 max-h-[min(188px,calc(100vh-480px))] min-h-9 overflow-y-auto scrollbar-thin">
      <StopRow pt={start} n={0} label={t('panel.waypoint_start')} onBookmark={onBookmark} />
      {canReorder ? (
        <ReorderableList
          sensors={sensors}
          onDragEnd={handleDragEnd}
          items={stops.map((s) => s.id)}
          getLabel={(id) => t('panel.waypoint_num', { n: stops.findIndex((s) => s.id === id) + 1 })}
        >
          {rows}
        </ReorderableList>
      ) : rows}
    </div>
  )
}

// ── Row primitives ────────────────────────────────────────────────────

interface StopRowProps {
  pt: ChainPoint
  /** 0 = start. */
  n: number
  label: string
  /** Distance from the previous point. */
  legM?: number | null
  onRemove?: (id: string) => void
  onBookmark?: (point: { lat: number; lng: number }) => void
  /** Drag handle node injected by the sortable wrapper (stops only). */
  dragHandle?: React.ReactNode
  setNodeRef?: (el: HTMLElement | null) => void
  style?: React.CSSProperties
}

function StopRow({ pt, n, label, legM, onRemove, onBookmark, dragHandle, setNodeRef, style }: StopRowProps) {
  const t = useT()
  const isStart = n === 0
  const pos = pt.position
  return (
    <div
      ref={setNodeRef}
      className="flex items-center gap-2.5 h-9 shrink-0 pl-1.5 pr-1 rounded-md hover:bg-[var(--color-surface-ghost)]"
      style={style}
    >
      <span className="w-3.5 shrink-0 grid place-items-center">{dragHandle}</span>
      <PointBadge origin={isStart}>
        {isStart ? <LocateFixed className="w-3 h-3" /> : n}
      </PointBadge>
      <span className="min-w-[72px] text-[13px] text-[var(--color-text-1)]">{label}</span>
      <span className="flex-1 font-mono text-[12px] text-[var(--color-text-2)] whitespace-nowrap">
        {pos ? formatCoordCardinal(pos, 4) : '—'}
      </span>
      {legM != null && (
        <span className="font-mono text-[12px] tabular-nums text-[var(--color-text-3)]">
          {formatDistanceM(legM)}
        </span>
      )}
      {isStart
        ? onBookmark && pos && (
          <RowIconButton label={t('chain.bookmark')} onClick={() => onBookmark(pos)}>
            <Star className="w-[13px] h-[13px]" />
          </RowIconButton>
        )
        : onRemove && (
          <RowIconButton label={`${t('chain.remove')} ${label}`} onClick={() => onRemove(pt.id)}>
            <X className="w-[13px] h-[13px]" />
          </RowIconButton>
        )}
    </div>
  )
}

function SortableStopRow(props: StopRowProps) {
  const t = useT()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: props.pt.id })
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
    zIndex: isDragging ? 1 : undefined,
  }
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      aria-label={t('chain.reorder_aria')}
      title={t('chain.reorder_aria')}
      className="w-5 h-7 grid place-items-center text-[var(--color-text-3)] hover:text-[var(--color-text-1)] cursor-grab active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
      {...attributes}
      {...listeners}
    >
      <GripVertical className="w-3.5 h-3.5" />
    </button>
  )
  return <StopRow {...props} dragHandle={handle} setNodeRef={setNodeRef} style={style} />
}

function legDistance(from: ChainPoint, to: ChainPoint): number | null {
  return from.position && to.position ? haversineM(from.position, to.position) : null
}
