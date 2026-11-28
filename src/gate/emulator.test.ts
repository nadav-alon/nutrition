import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FirebaseApp } from 'firebase/app'
import { connectLocal } from 'data-platform/local'
import { emulatorKit } from './emulator.ts'

vi.mock('data-platform/local', async (importOriginal) => ({ ...(await importOriginal<typeof import('data-platform/local')>()), connectLocal: vi.fn() }))

afterEach(() => vi.unstubAllEnvs())

describe('emulatorKit', () => {
  it('is absent outside the emulator mode', () => {
    expect(emulatorKit()).toBeUndefined()
  })

  it('connects to the ports the environment names', () => {
    vi.stubEnv('MODE', 'emulator')
    vi.stubEnv('DATA_PLATFORM_AUTH_PORT', '9199')
    vi.stubEnv('DATA_PLATFORM_FIRESTORE_PORT', '8190')
    const app = {} as FirebaseApp

    emulatorKit()?.connectLocal(app)

    expect(connectLocal).toHaveBeenCalledWith(app, { env: expect.objectContaining({ DATA_PLATFORM_AUTH_PORT: '9199', DATA_PLATFORM_FIRESTORE_PORT: '8190' }) })
  })
})
