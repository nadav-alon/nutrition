import { describe, expect, it } from 'vitest'
import { pickUxPorts, port } from './ux-ports.ts'

const sequence = (...ports: number[]) => {
  const queue = ports.map(port)
  return async () => queue.shift()!
}

describe('pickUxPorts', () => {
  it('takes the kit defaults, the hub included, when nothing holds them', async () => {
    const ports = await pickUxPorts({}, { free: sequence(), available: async () => true })
    expect(ports).toEqual({ auth: 9099, firestore: 8090, hub: 4400 })
  })

  it('takes free ports when another session holds the defaults', async () => {
    const held = new Set([9099, 8090, 4400])
    const ports = await pickUxPorts({}, { free: sequence(50001, 50002, 50003), available: async (candidate) => !held.has(candidate) })
    expect(ports).toEqual({ auth: 50001, firestore: 50002, hub: 50003 })
  })

  it('never hands two services the same port', async () => {
    const ports = await pickUxPorts({}, { free: sequence(8090, 50001, 50002), available: async (candidate) => candidate !== 9099 && candidate !== 8090 })
    expect(new Set(Object.values(ports)).size).toBe(3)
  })

  it('takes the ports the environment names', async () => {
    const env = { DATA_PLATFORM_AUTH_PORT: '9199', DATA_PLATFORM_FIRESTORE_PORT: '8190', DATA_PLATFORM_HUB_PORT: '4500' }
    expect(await pickUxPorts(env, { free: sequence(), available: async () => false })).toEqual({ auth: 9199, firestore: 8190, hub: 4500 })
  })

  it('rejects a malformed port, naming its variable', async () => {
    await expect(pickUxPorts({ DATA_PLATFORM_AUTH_PORT: 'abc' })).rejects.toThrow('DATA_PLATFORM_AUTH_PORT')
  })
})
