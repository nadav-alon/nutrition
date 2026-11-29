// @vitest-environment node
import { afterAll, describe, expect, it } from 'vitest'
import { disableNetwork, doc, enableNetwork, getDoc, waitForPendingWrites, type Firestore } from 'firebase/firestore'
import { startEmulator, type Emulator } from '../test/emulator.ts'
import { firestoreFoods } from './firestore-foods.ts'
import { apple, foodsContract, listed, schnitzel } from './foods.contract.ts'

const entryPath = 'nutritionLogs/member/entries/e1'

let emulator: Emulator | undefined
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

foodsContract('firestoreFoods', async () => firestoreFoods(await freshClient()))

it('leaves the Log Entries that point at a soft-deleted Food untouched', async () => {
  const entry = {
    eatenAt: new Date('2026-11-24T12:00:00Z'),
    mealType: 'lunch',
    source: { kind: 'food', foodId: 'pending' },
    name: 'Canteen schnitzel',
    servings: 1,
    nutrition: { kcal: 620, proteinG: 34, carbsG: 41, fatG: 33 },
  }
  const db = await freshClient()
  const foods = firestoreFoods(db)
  const id = await foods.add(schnitzel)
  entry.source.foodId = id
  await emulator?.seed(entryPath, entry)
  const before = (await getDoc(doc(db, entryPath))).data()
  await foods.softDelete(id)
  expect((await getDoc(doc(db, entryPath))).data()).toEqual(before)
  expect(before).toMatchObject({ source: { kind: 'food', foodId: id }, name: 'Canteen schnitzel' })
})

it('keeps a soft-deleted Food stored, marked with deletedAt', async () => {
  const db = await freshClient()
  const foods = firestoreFoods(db)
  const id = await foods.add(schnitzel)
  await foods.softDelete(id)
  const stored = await getDoc(doc(db, `foods/${id}`))
  expect(stored.exists()).toBe(true)
  expect(stored.data()?.deletedAt).toBeDefined()
})

describe('firestoreFoods with the network off', () => {
  /**
   * Foods whose client cannot reach the server, and a second client reading what the server holds. The
   * Foods are being listened to, as on the Foods screen, so the local cache holds them.
   */
  async function offline() {
    const db = await freshClient()
    const foods = firestoreFoods(db)
    foods.watch(() => {})
    const server = firestoreFoods(emulator!.client('member'))
    return {
      foods,
      server,
      goOffline: () => disableNetwork(db),
      async comeOnline() {
        await enableNetwork(db)
        await waitForPendingWrites(db)
      },
    }
  }
  it('resolves add and lists the Food, and the server holds it once back online', async () => {
    const { foods, server, goOffline, comeOnline } = await offline()
    await goOffline()
    const id = await foods.add(schnitzel)
    expect(await listed(foods, (list) => list.length > 0)).toEqual([{ ...schnitzel, id }])
    await comeOnline()
    expect(await listed(server, (list) => list.length > 0)).toEqual([{ ...schnitzel, id }])
  })

  it('resolves edit and lists the change, and the server holds it once back online', async () => {
    const { foods, server, goOffline, comeOnline } = await offline()
    const id = await foods.add(schnitzel)
    await goOffline()
    await foods.edit(id, { name: 'Schnitzel', place: null })
    const { place: _place, ...withoutPlace } = schnitzel
    const edited = [{ ...withoutPlace, name: 'Schnitzel', id }]
    expect(await listed(foods, (list) => list[0]?.name === 'Schnitzel')).toEqual(edited)
    await comeOnline()
    expect(await listed(server, (list) => list[0]?.name === 'Schnitzel')).toEqual(edited)
  })

  it('resolves softDelete and lists without the Food, and the server holds the deletion once back online', async () => {
    const { foods, server, goOffline, comeOnline } = await offline()
    const gone = await foods.add(schnitzel)
    const kept = await foods.add(apple)
    await goOffline()
    await foods.softDelete(gone)
    expect((await listed(foods, (list) => list.length === 1)).map((food) => food.id)).toEqual([kept])
    await comeOnline()
    expect((await listed(server, (list) => list.length === 1)).map((food) => food.id)).toEqual([kept])
  })
})
