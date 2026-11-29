// @vitest-environment node
import { afterAll, describe, expect, it } from 'vitest'
import { disableNetwork, enableNetwork, waitForPendingWrites } from 'firebase/firestore'
import { core } from 'data-platform'
import { startEmulator, type Emulator } from '../test/emulator.ts'
import { firestoreLogStore } from './firestore-log-store.ts'
import { entryOf, logStoreContract, quickToast, schnitzel, watchDay } from './log-store.contract.ts'
import { servings } from './servings.ts'

let emulator: Emulator

afterAll(async () => {
  await emulator?.close()
})

logStoreContract('firestoreLogStore', async () => {
  emulator ??= await startEmulator()
  await emulator.reset(['member'])
  return firestoreLogStore(emulator.client('member'), core.uid('member'))
})

describe('firestoreLogStore with the network off', () => {
  const member = core.uid('member')

  /** A store whose client cannot reach the server, and a second client reading what the server holds. */
  async function offline() {
    emulator ??= await startEmulator()
    await emulator.reset(['member'])
    const db = emulator.client('member')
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
