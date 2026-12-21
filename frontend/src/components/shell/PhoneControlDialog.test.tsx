// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react'
import PhoneControlDialog from './PhoneControlDialog'

const off = { enabled: false, port: 8778, urls: [], pin: null, last_phone_seconds_ago: null }
const on = { enabled: true, port: 8778, urls: ['http://192.168.1.5:8778/'], pin: '123456', last_phone_seconds_ago: 4 }

const getPhoneControl = vi.fn(async () => off)
const setPhoneControl = vi.fn(async (_enabled: boolean) => on)
vi.mock('../../services/api', () => ({
  getPhoneControl: () => getPhoneControl(),
  setPhoneControl: (v: boolean) => setPhoneControl(v),
  rotatePhonePin: vi.fn(async () => on),
}))
vi.mock('../../contexts/ToastContext', () => ({ useToastContext: () => ({ showToast: vi.fn() }) }))
vi.mock('../../i18n', () => ({
  useT: () => (key: string, vars?: Record<string, unknown>) => (vars ? `${key}:${JSON.stringify(vars)}` : key),
}))

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('PhoneControlDialog', () => {
  it('turns phone control on and shows the address and PIN', async () => {
    render(<PhoneControlDialog open onClose={() => {}} />)
    await waitFor(() => expect(getPhoneControl).toHaveBeenCalled())
    expect(screen.queryByText('123456')).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'phone.enable' }))
    await screen.findByText('123456')
    expect(setPhoneControl).toHaveBeenCalledWith(true)
    expect(screen.getByText('http://192.168.1.5:8778/')).toBeTruthy()
    expect(screen.getByText('phone.seen:{"n":4}')).toBeTruthy()
  })
})
