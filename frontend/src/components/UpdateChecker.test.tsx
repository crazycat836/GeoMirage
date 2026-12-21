// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup, screen, fireEvent, act, waitFor } from '@testing-library/react'
import UpdateChecker from './UpdateChecker'
import { I18nProvider } from '../i18n'

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({ tag_name: 'v999.0.0' }),
  })))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function renderOpen() {
  render(<><button type="button">behind</button><I18nProvider><UpdateChecker /></I18nProvider></>)
  return await screen.findByRole('dialog')
}

describe('UpdateChecker dialog keyboard', () => {
  it('closes on Escape', async () => {
    await renderOpen()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('moves focus inside the dialog on open', async () => {
    const dialog = await renderOpen()
    await act(async () => { await new Promise((r) => setTimeout(r, 80)) })
    expect(dialog.contains(document.activeElement)).toBe(true)
  })
})

describe('UpdateChecker in-app update', () => {
  it('downloads, shows progress and installs through the desktop bridge', async () => {
    let push: (s: unknown) => void = () => {}
    const bridge = {
      updateSupported: vi.fn(async () => ({ supported: true, reason: null })),
      updateDownload: vi.fn(async () => ({ ok: true, version: '999.0.0' })),
      updateInstall: vi.fn(async () => ({ ok: true })),
      onUpdateStatus: vi.fn((cb: (s: unknown) => void) => { push = cb; return () => {} }),
    }
    vi.stubGlobal('geoMirage', bridge)
    await renderOpen()
    fireEvent.click(await screen.findByText('Update now'))
    await waitFor(() => expect(bridge.updateDownload).toHaveBeenCalled())
    act(() => push({ phase: 'downloading', percent: 40 }))
    expect((screen.getByText('Downloading 40%') as HTMLButtonElement).disabled).toBe(true)
    act(() => push({ phase: 'ready', version: '999.0.0' }))
    fireEvent.click(screen.getByText('Restart and update'))
    expect(bridge.updateInstall).toHaveBeenCalled()
  })

  it('falls back to the release page when the download fails', async () => {
    let push: (s: unknown) => void = () => {}
    vi.stubGlobal('geoMirage', {
      updateSupported: async () => ({ supported: true, reason: null }),
      updateDownload: async () => ({ ok: true }),
      updateInstall: async () => ({ ok: true }),
      onUpdateStatus: (cb: (s: unknown) => void) => { push = cb; return () => {} },
    })
    await renderOpen()
    fireEvent.click(await screen.findByText('Update now'))
    act(() => push({ phase: 'error', message: 'checksum mismatch' }))
    expect(screen.getByRole('alert').textContent).toContain('checksum mismatch')
    expect(screen.getByText('Download')).toBeTruthy()
  })
})
