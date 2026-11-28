import { createServer } from 'node:net'

const HOST = '127.0.0.1'

declare const portBrand: unique symbol

/** A TCP port, 1 to 65535. */
export type Port = number & { readonly [portBrand]: true }

/** The guard. */
export function isPort(value: number): value is Port {
  return Number.isInteger(value) && value >= 1 && value <= 65535
}

/** The constructor: narrows, or throws. */
export function port(value: number): Port {
  if (!isPort(value)) throw new Error(`Not a port from 1 to 65535: ${value}`)
  return value
}

/** The emulator ports `npm run ux` starts the kit on, and the app is pointed at. */
export type UxPorts = { auth: Port; firestore: Port; hub: Port }

/** The environment variables the local kit reads its ports from; each, when set, names that port. */
export const PORT_VARIABLES = {
  auth: 'DATA_PLATFORM_AUTH_PORT',
  firestore: 'DATA_PLATFORM_FIRESTORE_PORT',
  hub: 'DATA_PLATFORM_HUB_PORT',
} as const satisfies Record<keyof UxPorts, string>

/** The ports the kit uses when nothing else holds them. */
const DEFAULT_PORTS = { auth: port(9099), firestore: port(8090), hub: port(4400) } as const satisfies UxPorts

/** Asks the OS for a port nothing listens on. */
export function freePort(): Promise<Port> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, HOST, () => {
      const { port: assigned } = server.address() as { port: number }
      server.close(() => resolve(port(assigned)))
    })
  })
}

/** Whether `candidate` can be listened on. */
export function isFree(candidate: Port): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.listen(candidate, HOST, () => server.close(() => resolve(true)))
  })
}

/** The port the environment names for `name`, if any; throws on a malformed one. */
export function portFrom(env: Readonly<Record<string, string | undefined>>, name: string): Port | undefined {
  const raw = env[name]
  if (raw === undefined || raw === '') return undefined
  const value = /^\d+$/.test(raw) ? Number(raw) : Number.NaN
  if (!isPort(value)) throw new Error(`${name} must be a port from 1 to 65535, got ${JSON.stringify(raw)}`)
  return value
}

/** The environment variables that hand `ports` to the served app's `connectLocal`. */
export function portEnv(ports: UxPorts): Record<string, string> {
  return Object.fromEntries((Object.keys(PORT_VARIABLES) as (keyof UxPorts)[]).map((key) => [PORT_VARIABLES[key], String(ports[key])]))
}

/**
 * The Auth, Firestore and hub ports for this run: each from its environment variable when set,
 * else the kit's default when free, else a free port the OS picks, so a session beside another
 * app's takes its own. The three are always distinct.
 */
export async function pickUxPorts(
  env: Readonly<Record<string, string | undefined>>,
  { free = freePort, available = isFree }: { free?: () => Promise<Port>; available?: (port: Port) => Promise<boolean> } = {},
): Promise<UxPorts> {
  const taken = new Set<Port>()
  const unused = async (): Promise<Port> => {
    for (;;) {
      const candidate = await free()
      if (!taken.has(candidate)) return candidate
    }
  }
  const pick = async (key: keyof UxPorts): Promise<Port> => {
    const named = portFrom(env, PORT_VARIABLES[key])
    const fallback = DEFAULT_PORTS[key]
    const picked = named ?? (!taken.has(fallback) && (await available(fallback)) ? fallback : await unused())
    taken.add(picked)
    return picked
  }
  const auth = await pick('auth')
  const firestore = await pick('firestore')
  const hub = await pick('hub')
  return { auth, firestore, hub }
}
