import { createServer } from 'node:net'

const HOST = '127.0.0.1'

/** The emulator ports `npm run ux` starts the kit on, and the app is pointed at. */
export type UxPorts = { auth: number; firestore: number; hub: number }

/** The environment variables the local kit reads its ports from; each, when set, names that port. */
export const PORT_VARIABLES = {
  auth: 'DATA_PLATFORM_AUTH_PORT',
  firestore: 'DATA_PLATFORM_FIRESTORE_PORT',
  hub: 'DATA_PLATFORM_HUB_PORT',
} as const satisfies Record<keyof UxPorts, string>

/** The ports the kit uses when nothing else holds them; the hub has none, so it always takes a free one. */
const DEFAULT_PORTS = { auth: 9099, firestore: 8090 } as const

/** Asks the OS for a port nothing listens on. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, HOST, () => {
      const { port } = server.address() as { port: number }
      server.close(() => resolve(port))
    })
  })
}

/** Whether `port` can be listened on. */
export function isFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.listen(port, HOST, () => server.close(() => resolve(true)))
  })
}

function portFrom(env: Readonly<Record<string, string | undefined>>, name: string): number | undefined {
  const raw = env[name]
  if (raw === undefined || raw === '') return undefined
  const port = /^\d+$/.test(raw) ? Number(raw) : Number.NaN
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`${name} must be a port from 1 to 65535, got ${JSON.stringify(raw)}`)
  return port
}

/**
 * The Auth, Firestore and hub ports for this run: each from its environment variable when set,
 * else the kit's default when free, else a free port the OS picks, so a session beside another
 * app's takes its own. The three are always distinct.
 */
export async function pickUxPorts(
  env: Readonly<Record<string, string | undefined>>,
  { free = freePort, available = isFree }: { free?: () => Promise<number>; available?: (port: number) => Promise<boolean> } = {},
): Promise<UxPorts> {
  const taken = new Set<number>()
  const unused = async (): Promise<number> => {
    for (;;) {
      const port = await free()
      if (!taken.has(port)) return port
    }
  }
  const pick = async (key: keyof UxPorts): Promise<number> => {
    const named = portFrom(env, PORT_VARIABLES[key])
    const fallback = key === 'hub' ? undefined : DEFAULT_PORTS[key]
    const port = named ?? (fallback !== undefined && !taken.has(fallback) && (await available(fallback)) ? fallback : await unused())
    taken.add(port)
    return port
  }
  const auth = await pick('auth')
  const firestore = await pick('firestore')
  const hub = await pick('hub')
  return { auth, firestore, hub }
}
