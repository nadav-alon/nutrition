// @vitest-environment node
import { fakeWaterLog } from '../water/fake-water-log.ts'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { core, nutrition } from 'data-platform'
import { memberEmulator } from '../test/emulator.ts'
import { firestoreLogStore } from './firestore-log-store.ts'
import { DAY_END, DAY_START, entryOf, logStoreContract, quickToast, schnitzel, watchDay } from './log-store.contract.ts'
import { fakeGoogleHealth } from '../google-health/fake-google-health.ts'
import { syncToGoogleHealth } from '../google-health/sync-to-google-health.ts'
import { servings } from './servings.ts'

const emulator = memberEmulator()

afterAll(() => emulator.close())

logStoreContract('firestoreLogStore', async () => {
  return firestoreLogStore(await emulator.freshClient(), core.uid('member'))
})

describe('firestoreLogStore with the network off', () => {
  const member = core.uid('member')

  /** A store whose client cannot reach the server, and a second client reading what the server holds. */
  async function offline() {
    const { db, goOffline, comeOnline } = await emulator.offline()
    return { store: firestoreLogStore(db, member), server: firestoreLogStore(emulator.serverClient(), member), goOffline, comeOnline }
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
    const store = firestoreLogStore(await emulator.freshClient(), member)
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
    expect(await syncToGoogleHealth({ log: store, water: fakeWaterLog() }, health)).toEqual({ status: 'synced', pushed: 1, queued: 0 })
    expect(health.created.map((point) => point.entry.name)).toEqual(['Schnitzel plate'])
  })
})

describe('firestoreLogStore when the server refuses a write', () => {
  /** A store writing into another Member's log, which the rules refuse, and what it reports. */
  async function refused() {
    const store = firestoreLogStore(await emulator.freshClient(), core.uid('someone-else'))
    const onRefused = vi.fn()
    store.watchRefusals(onRefused)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    return { store, onRefused }
  }

  afterEach(() => vi.restoreAllMocks())

  it('reports a create the rules reject', async () => {
    const { store, onRefused } = await refused()
    await store.create(schnitzel)
    await vi.waitFor(() => expect(onRefused).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission-denied' })))
  })

  it('reports an update the rules reject', async () => {
    const { store, onRefused } = await refused()
    await store.update({ ...schnitzel, id: nutrition.logEntryId('theirs') }, { mealType: 'dinner' })
    await vi.waitFor(() => expect(onRefused).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission-denied' })))
  })

  it('reports a softDelete the rules reject', async () => {
    const { store, onRefused } = await refused()
    await store.softDelete(nutrition.logEntryId('theirs'))
    await vi.waitFor(() => expect(onRefused).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission-denied' })))
  })

  it('stops reporting to a subscriber that unsubscribed', async () => {
    const { store } = await refused()
    const gone = vi.fn()
    store.watchRefusals(gone)()
    const seen = vi.fn()
    store.watchRefusals(seen)
    await store.create(schnitzel)
    await vi.waitFor(() => expect(seen).toHaveBeenCalled())
    expect(gone).not.toHaveBeenCalled()
  })
})
