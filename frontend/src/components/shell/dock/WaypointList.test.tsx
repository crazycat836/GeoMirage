// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, fireEvent, screen } from '@testing-library/react'

vi.mock('../../../i18n', async () => {
  const { translate } = await vi.importActual<typeof import('../../../i18n')>('../../../i18n')
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate('zh', key, vars)
  return { useT: () => t }
})

import WaypointList from './WaypointList'

afterEach(cleanup)

const points = [
  { id: 'wp-0', position: { lat: 25, lng: 121 } },
  { id: 'wp-1', position: { lat: 25.01, lng: 121 } },
  { id: 'wp-2', position: { lat: 25.02, lng: 121 } },
]

describe('WaypointList', () => {
  it('labels the start and the numbered waypoints in the UI language', () => {
    render(<WaypointList points={points} />)
    expect(screen.getByText('起點')).toBeTruthy()
    expect(screen.getByText('路徑點 1')).toBeTruthy()
    expect(screen.getByText('路徑點 2')).toBeTruthy()
    expect(screen.queryByText(/^Start$|Waypoint \d/)).toBeNull()
  })

  it('shows the distance from the previous point on every row but the start', () => {
    render(<WaypointList points={points} />)
    expect(screen.getAllByText('1.11 km')).toHaveLength(2)
  })

  it('names each remove button after its waypoint and reports the id', () => {
    const onRemove = vi.fn()
    render(<WaypointList points={points} onRemove={onRemove} />)
    fireEvent.click(screen.getByRole('button', { name: '移除 路徑點 2' }))
    expect(onRemove).toHaveBeenCalledWith('wp-2')
  })

  it('saves the start as a bookmark', () => {
    const onBookmark = vi.fn()
    render(<WaypointList points={points} onBookmark={onBookmark} />)
    fireEvent.click(screen.getByRole('button', { name: '加入書籤' }))
    expect(onBookmark).toHaveBeenCalledWith({ lat: 25, lng: 121 })
  })

  it('says how to add a point when the list is empty, with Random next to it', () => {
    const onRandom = vi.fn()
    render(<WaypointList points={[]} onRandom={onRandom} />)
    expect(screen.getByText('點地圖或按右鍵新增路徑點')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '隨機產生' }))
    expect(onRandom).toHaveBeenCalled()
  })
})
