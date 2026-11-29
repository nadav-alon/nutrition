// @vitest-environment node
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { disableNetwork, enableNetwork, waitForPendingWrites, type Firestore } from 'firebase/firestore'
import { core } from 'data-platform'
import { startEmulator, type Emulator } from '../test/emulator.ts'
import { firestoreLogStore } from './firestore-log-store.ts'
import { DAY_END, DAY_START, entryOf, logStoreContract, quickToast, schnitzel, watchDay } from './log-store.contract.ts'
import { fakeGoogleHealth } from '../google-health/fake-google-health.ts'
import { syncToGoogleHealth } from '../google-health/sync-to-google-health.ts'
import { servings } from './servings.ts'

let emulator: Emulator
const clients: Firestore[] = []

/** A clean emulator and a new client for the Member; writes a test left in flight land before the wipe, not after it. */
async function freshClient(): Promise<Firestore> {
  emulator ??= await startEmulator()
  await Promise.all(clients.map((client) => waitForPendingWrites(client)))
  await emulator.reset(['member'])
  const db = emulator.client('member')
  clients.push(db)
  return db
}

afterAll(async () => {
  await emulator?.close()
})

logStoreContract('firestoreLogStore', async () => {
  return firestoreLogStore(await freshClient(), core.uid('member'))
})

describe('firestoreLogStore with the network off', () => {
  const member = core.uid('member')

  /** A store whose client cannot reach the server, and a second client reading what the server holds. */
  async function offline() {
    const db = await freshClient()
    const store = firestoreLogStore(db, member)
    const server = firestoreLogStore(emulator.client('member'), member)
    return {
      store,
      server,
      goOffline: () => disableNetwork(db),
      async comeOnline() {
        await enableNetwork(db)
        await waitForPendingWrites(db)
      },
    }
  }

  it('resolves create and shows the entry on the Day, and the server holds it once back online', async () => {
    const { store, server, goOffline, comeOnline } = await offline()
    await goOffline()
    const id = await store.create(schnitzel)
    expect(await entryOf(store, id)).toEqual({ ...schnitzel, id })
    await comeOnline()
    expect(await entryOf(server, id)).toEqual({ ...schnitzel, id })
  })

  it('resolves update and shows the edit on the Day, and the server holds it once back online', async () => {
    const { store, server, goOffline, comeOnline } = await offline()
    const id = await store.create(schnitzel)
    const created = await entryOf(store, id)
    await goOffline()
    await store.update(created, { servings: servings(3), mealType: 'dinner' })
    const local = await entryOf(store, id)
    expect(local).toMatchObject({ servings: 3, mealType: 'dinner' })
    await comeOnline()
    expect(await entryOf(server, id)).toEqual(local)
  })

  it('resolves softDelete and drops the entry from the Day, and the server drops it once back online', async () => {
    const { store, server, goOffline, comeOnline } = await offline()
    const id = await store.create(schnitzel)
    await store.create(quickToast)
    await goOffline()
    await store.softDelete(id)
    await watchDay(store).names(['Toast'])
    await comeOnline()
    await watchDay(server).names(['Toast'])
  })
})

describe('firestoreLogStore with a malformed Log Entry document', () => {
  const member = core.uid('member')
  const BAD_PATH = `nutritionLogs/${member}/entries/bad`

  /** A store holding one good entry and one document the schema rejects, the way the MCP server could leave it. */
  async function withMalformed() {
    const store = firestoreLogStore(await freshClient(), member)
    await store.create(schnitzel)
    await emulator.seed(BAD_PATH, { name: 'Broken', eatenAt: schnitzel.eatenAt, servings: 'lots' })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    return { store, warn }
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('leaves the rest of the Day visible and warns naming the skipped document', async () => {
    const { store, warn } = await withMalformed()
    const failures: Error[] = []
    const entries = vi.fn()
    const stopWatching = store.watchDay(DAY_START, DAY_END, entries, (error) => failures.push(error))
    await vi.waitFor(() => expect(entries).toHaveBeenCalled())
    stopWatching()
    expect(entries.mock.calls.at(-1)?.[0].map((entry: { name: string }) => entry.name)).toEqual(['Schnitzel plate'])
    expect(failures).toEqual([])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(BAD_PATH), expect.anything())
  })

  it('still returns the good entries from recent, warning naming the skipped document', async () => {
    const { store, warn } = await withMalformed()
    expect((await store.recent(5)).map((entry) => entry.name)).toEqual(['Schnitzel plate'])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(BAD_PATH), expect.anything())
  })

  it('still returns the good entries from unsynced, warning naming the skipped document', async () => {
    const { store, warn } = await withMalformed()
    expect((await store.unsynced()).map(({ entry }) => entry.name)).toEqual(['Schnitzel plate'])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(BAD_PATH), expect.anything())
  })

  it('syncs the good entries to Google Health through a log holding one', async () => {
    const { store } = await withMalformed()
    const health = fakeGoogleHealth({ connected: true })
    expect(await syncToGoogleHealth(store, health)).toEqual({ status: 'synced', pushed: 1, queued: 0 })
    expect(health.created.map((point) => point.entry.name)).toEqual(['Schnitzel plate'])
  })
})
