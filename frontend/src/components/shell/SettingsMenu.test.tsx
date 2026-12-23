// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { useState } from 'react'
import { render, cleanup, screen, fireEvent } from '@testing-library/react'
import SettingsMenu from './SettingsMenu'

vi.mock('../../i18n', () => ({
  useT: () => (key: string) => key,
  useI18n: () => ({ lang: 'zh', setLang: vi.fn() }),
}))
vi.mock('../../services/api', () => ({
  getWifiKeepalive: async () => ({ enabled: false }),
  setWifiKeepalive: vi.fn(),
}))
vi.mock('../../contexts/ToastContext', () => ({ useToastContext: () => ({ showToast: vi.fn() }) }))
vi.mock('../../contexts/SimContext', () => ({
  useSimActions: () => ({ handleRestore: vi.fn(), handleOpenLog: vi.fn() }),
}))
vi.mock('../../contexts/SimDerivedContext', () => ({
  useSimOverview: () => ({ tunnelDegradedUdids: new Set() }),
}))
vi.mock('../../contexts/SimSettingsContext', () => ({
  useSimSettings: () => ({ cooldown: 0, cooldownEnabled: false, handleToggleCooldown: vi.fn() }),
}))
vi.mock('../../contexts/DeviceContext', () => ({ useDeviceContext: () => ({ connectedDevices: [] }) }))
vi.mock('../../contexts/AvatarContext', () => ({
  useAvatarContext: () => ({
    current: { kind: 'preset', key: 'dot' }, customDataUrl: null, save: vi.fn(),
  }),
}))
const dialog = vi.hoisted(() => (name: string) => ({ default: ({ open }: { open: boolean }) => (open ? <div>{name}</div> : null) }))
vi.mock('./PhoneControlDialog', () => dialog('phone dialog'))
vi.mock('./GoldDittoDialog', () => dialog('gold ditto dialog'))
vi.mock('./SetInitialPositionDialog', () => dialog('initial position dialog'))
vi.mock('./AvatarPicker', () => ({ default: () => null }))

afterEach(cleanup)

function Host() {
  const [open, setOpen] = useState(true)
  return <SettingsMenu open={open} onClose={() => setOpen(false)} layerKey="osm" onLayerChange={() => {}} />
}

describe('SettingsMenu dialogs', () => {
  // Each row closes the menu as it opens its dialog, so the dialog has to
  // stay mounted after the menu itself is gone.
  it.each([
    ['phone.title', 'phone dialog'],
    ['settings.gold_ditto', 'gold ditto dialog'],
  ])('%s opens its dialog and closes the menu', (row, name) => {
    render(<Host />)
    fireEvent.click(screen.getByText(row))
    expect(screen.getByText(name)).toBeTruthy()
    expect(screen.queryByText(row)).toBeNull()
  })
})

describe('SettingsMenu advanced rows', () => {
  it('keeps the rarely used rows folded until Advanced is opened', () => {
    render(<Host />)
    expect(screen.getByText('settings.map_layer')).toBeTruthy()
    expect(screen.queryByText('settings.coord_system')).toBeNull()
    const advanced = screen.getByRole('button', { name: 'settings.advanced' })
    expect(advanced.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(advanced)
    expect(advanced.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('settings.coord_system')).toBeTruthy()
    expect(screen.getByText('status.open_log')).toBeTruthy()
  })
})
