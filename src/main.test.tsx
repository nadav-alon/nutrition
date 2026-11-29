import { fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetUpdateWatch } from 'household-ui/ui/updates.ts'

const mocks = vi.hoisted(() => ({
  updateSW: vi.fn(),
  registerSW: vi.fn(),
}))

vi.mock('virtual:pwa-register', () => ({ registerSW: mocks.registerSW }))
vi.mock('./Root.tsx', () => ({ Root: () => <p>the app</p> }))

beforeEach(() => {
  vi.resetModules()
  mocks.updateSW.mockReset()
  mocks.registerSW.mockReset().mockReturnValue(mocks.updateSW)
  document.body.innerHTML = '<div id="app"></div>'
})

afterEach(() => resetUpdateWatch())

describe('app start', () => {
  it('registers the service worker once and shows the app', async () => {
    await import('./main.tsx')
    expect(mocks.registerSW).toHaveBeenCalledOnce()
    expect(screen.getByText('the app')).toBeInTheDocument()
    expect(screen.queryByText('A new version is available.')).toBeNull()
  })

  it('says a new version is available when a newer build is waiting, and Reload loads it', async () => {
    await import('./main.tsx')
    const { onNeedRefresh } = mocks.registerSW.mock.calls[0]![0] as { onNeedRefresh: () => void }
    onNeedRefresh()
    expect(await screen.findByText('A new version is available.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(mocks.updateSW).toHaveBeenCalledWith(true)
  })
})
