import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import firebase from 'firebase/compat/app'
import 'firebase/compat/firestore'
import { createServer } from 'vite'
import { core } from 'data-platform'
import { LOCAL_PROJECT_ID, type Fixture } from 'data-platform/local'
import { parseUxArgs } from './ux-args.ts'
import { PORT_VARIABLES, pickUxPorts, portEnv, portFrom, type Port } from './ux-ports.ts'
import { uxScenario, validateFixtures, type UxUser } from './ux-scenarios.ts'

/**
 * `npm run ux -- --scenario <name>`: the app on the local Firebase emulators, seeded for one
 * scenario. Only the `demo-` local project is ever used, so no production data is reachable.
 *
 * The emulator ports are this run's own (see `pickUxPorts`), handed to the served app through the environment so its `connectLocal` reads them.
 */
const HOST = '127.0.0.1'

const FIREBASE_CLI = createRequire(import.meta.url).resolve('firebase-tools/lib/bin/firebase.js')
const RULES_PATH = 'node_modules/data-platform/firestore.rules'

declare const millisecondsBrand: unique symbol

/** A duration in milliseconds. */
type Milliseconds = number & { readonly [millisecondsBrand]: true }

/** The guard. */
function isMilliseconds(value: number): value is Milliseconds {
  return Number.isFinite(value) && value >= 0
}

/** The constructor: narrows, or throws. */
function milliseconds(value: number): Milliseconds {
  if (!isMilliseconds(value)) throw new Error(`Not a duration in milliseconds: ${value}`)
  return value
}

const PORT_TIMEOUT = milliseconds(60_000)
const PORT_RETRY = milliseconds(250)

/** Whether something listens on `port`. */
function probe(port: Port): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(port, HOST)
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => {
      socket.destroy()
      resolve(false)
    })
  })
}

async function waitForPort(port: Port, timeout: Milliseconds = PORT_TIMEOUT): Promise<void> {
  const deadline = Date.now() + timeout
  while (!(await probe(port))) {
    if (Date.now() > deadline) throw new Error(`Emulator on port ${port} never came up`)
    await new Promise((resolve) => setTimeout(resolve, PORT_RETRY))
  }
}

/** Fixtures hold timestamps in the shape reads return; Firestore must store them as Timestamps, as the platform's own writer does. */
function toStoredData(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => {
      const timestamp = core.firestoreTimestampSchema.safeParse(value)
      return [key, timestamp.success ? new firebase.firestore.Timestamp(timestamp.data.seconds, timestamp.data.nanoseconds) : value]
    }),
  )
}

/** Writes the scenario's documents past the rules, so the Household starts claimed. */
async function seedFirestore(fixtures: readonly Fixture[], firestorePort: Port): Promise<void> {
  await validateFixtures(fixtures)
  const env = await initializeTestEnvironment({
    projectId: LOCAL_PROJECT_ID,
    firestore: { rules: readFileSync(RULES_PATH, 'utf8'), host: HOST, port: firestorePort },
  })
  try {
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore()
      for (const { collection, id, data } of fixtures) await db.doc(`${collection}/${id}`).set(toStoredData(data))
    })
  } finally {
    await env.cleanup()
  }
}

/** Creates each user in the Auth emulator under the uid the scenario's `members/{uid}` names, linked to Google so the fake Google sign-in lands on it. */
async function seedAuthUsers(users: readonly UxUser[], authPort: Port): Promise<void> {
  const response = await fetch(`http://${HOST}:${authPort}/identitytoolkit.googleapis.com/v1/projects/${LOCAL_PROJECT_ID}/accounts:batchCreate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({
      users: users.map(({ uid, email }) => ({
        localId: uid,
        email,
        emailVerified: true,
        providerUserInfo: [{ providerId: 'google.com', rawId: uid, federatedId: uid, email }],
      })),
    }),
  })
  if (!response.ok) throw new Error(`Seeding Auth emulator users failed: ${response.status} ${await response.text()}`)
  // `batchCreate` answers 200 even when it rejects an individual user, listing them in `error`.
  const { error } = (await response.json()) as { error?: unknown[] }
  if (error?.length) throw new Error(`Seeding Auth emulator users failed: ${JSON.stringify(error)}`)
}

async function main(): Promise<void> {
  const name = parseUxArgs(process.argv.slice(2))
  const { users, fixtures } = uxScenario(name, new Date())

  const ports = await pickUxPorts(process.env)
  // Only ports the environment names can be held by another run: the picked ones were just found free.
  // Two sessions starting at once can still pick the same port; that race is accepted.
  for (const variable of Object.values(PORT_VARIABLES)) {
    const named = portFrom(process.env, variable)
    if (named !== undefined && (await probe(named))) throw new Error(`Port ${named} is already in use (an emulator of another run would be seeded as though it were ours); free it, or unset ${variable} to take a free port.`)
  }
  Object.assign(process.env, portEnv(ports))

  const configDir = mkdtempSync(join(tmpdir(), 'nutrition-ux-'))
  const configPath = join(configDir, 'firebase.json')
  writeFileSync(
    configPath,
    JSON.stringify({
      firestore: { rules: join(process.cwd(), RULES_PATH) },
      emulators: {
        auth: { host: HOST, port: ports.auth },
        firestore: { host: HOST, port: ports.firestore },
        hub: { host: HOST, port: ports.hub },
        ui: { enabled: false },
      },
    }),
  )
  const emulators = spawn(
    process.execPath,
    [FIREBASE_CLI, 'emulators:start', '--only', 'auth,firestore', '--project', LOCAL_PROJECT_ID, '--config', configPath],
    { stdio: 'inherit' },
  )
  const exited = new Promise<number>((resolve) => {
    emulators.once('error', (error) => {
      console.error(error.message)
      resolve(1)
    })
    emulators.once('exit', (code) => resolve(code ?? 1))
  })
  let server: Awaited<ReturnType<typeof createServer>> | undefined
  const stop = async () => {
    await server?.close()
    emulators.kill('SIGTERM')
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void stop())

  try {
    await Promise.race([
      Promise.all([waitForPort(ports.firestore), waitForPort(ports.auth)]),
      exited.then((code) => {
        throw new Error(`firebase emulators exited with code ${code} before they were ready`)
      }),
    ])
    await seedFirestore(fixtures, ports.firestore)
    await seedAuthUsers(users, ports.auth)

    server = await createServer({ mode: 'emulator' })
    await server.listen()
    const [url = ''] = server.resolvedUrls?.local ?? []
    console.log(`\nSeeded scenario "${name}" into ${LOCAL_PROJECT_ID}.`)
    console.log(`App: ${url}`)
    for (const { email } of users) console.log(`Sign in with Google as ${email} (pick this account in the Auth emulator popup).`)
    process.exitCode = await exited
  } catch (error) {
    await stop()
    await exited
    throw error
  } finally {
    rmSync(configDir, { recursive: true, force: true })
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
