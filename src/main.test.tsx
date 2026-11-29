import { fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  updateSW: vi.fn(),
  registerSW: vi.fn(),
}))

vi.mock('virtual:pwa-register', () => ({ registerSW: mocks.registerSW }))
vi.mock('./Root.tsx', () => ({ Root: () => <p>the app</p> }))

let serviceWorker: EventTarget & { controller: object | null }
const reload = vi.fn()

beforeEach(() => {
  vi.resetModules()
  mocks.updateSW.mockReset()
  mocks.registerSW.mockReset().mockReturnValue(mocks.updateSW)
  reload.mockReset()
  document.body.innerHTML = '<div id="app"></div>'
  serviceWorker = Object.assign(new EventTarget(), { controller: {} })
  vi.stubGlobal('navigator', { ...navigator, serviceWorker })
  vi.stubGlobal('location', { ...window.location, reload })
})

afterEach(async () => {
  // `resetModules` gives each import its own copy of the kit's update watch; reset the one this test loaded.
  ;(await import('household-ui/ui/updates.ts')).resetUpdateWatch()
  vi.unstubAllGlobals()
})

describe('app start', () => {
  it('registers the service worker once, at startup, and shows the app', async () => {
    await import('./main.tsx')
    expect(mocks.registerSW).toHaveBeenCalledOnce()
    expect(mocks.registerSW).toHaveBeenCalledWith(expect.objectContaining({ immediate: true }))
    expect(screen.getByText('the app')).toBeInTheDocument()
    expect(screen.queryByText('A new version is available.')).toBeNull()
  })

  it('stops the plugin reloading the page itself when a newer build activates', async () => {
    await import('./main.tsx')
    const { onNeedReload } = mocks.registerSW.mock.calls[0]![0] as { onNeedReload?: () => void }
    expect(onNeedReload).toBeTypeOf('function')
    onNeedReload!()
    expect(reload).not.toHaveBeenCalled()
  })

  it('says a new version is available when a newer build takes over, and Reload loads it', async () => {
    await import('./main.tsx')
    serviceWorker.dispatchEvent(new Event('controllerchange'))
    expect(await screen.findByText('A new version is available.')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(reload).toHaveBeenCalledOnce()
  })
})
