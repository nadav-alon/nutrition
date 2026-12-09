// @vitest-environment node
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { core, nutrition } from 'data-platform'
import { doc, getDoc } from 'firebase/firestore'
import { memberEmulator } from '../test/emulator.ts'
import { firestoreFoods } from './firestore-foods.ts'
import { apple, foodsContract, listed, schnitzel } from './foods.contract.ts'

const entryPath = 'nutritionLogs/member/entries/e1'

const emulator = memberEmulator()

afterAll(() => emulator.close())

foodsContract('firestoreFoods', async () => firestoreFoods(await emulator.freshClient()))

it('leaves the Log Entries that point at a soft-deleted Food untouched', async () => {
  const entry = {
    eatenAt: new Date('2026-11-24T12:00:00Z'),
    mealType: 'lunch',
    source: { kind: 'food', foodId: 'pending' },
    name: 'Canteen schnitzel',
    servings: 1,
    nutrition: { kcal: 620, proteinG: 34, carbsG: 41, fatG: 33 },
  }
  const db = await emulator.freshClient()
  const foods = firestoreFoods(db)
  const id = await foods.add(schnitzel)
  entry.source.foodId = id
  await emulator.seed(entryPath, entry)
  const before = (await getDoc(doc(db, entryPath))).data()
  await foods.softDelete(id)
  expect((await getDoc(doc(db, entryPath))).data()).toEqual(before)
  expect(before).toMatchObject({ source: { kind: 'food', foodId: id }, name: 'Canteen schnitzel' })
})

it('keeps a soft-deleted Food stored, marked with deletedAt', async () => {
  const db = await emulator.freshClient()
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
  const unwatchers: (() => void)[] = []
  afterEach(() => {
    for (const unwatch of unwatchers.splice(0)) unwatch()
  })

  async function offline() {
    const { db, goOffline, comeOnline } = await emulator.offline()
    const foods = firestoreFoods(db)
    unwatchers.push(foods.watch(() => {}))
    return { foods, server: firestoreFoods(emulator.serverClient()), goOffline, comeOnline }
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

describe('firestoreFoods when the server refuses a write', () => {
  /** Foods whose rules reject a Food with an empty name, and what they report. */
  async function refusing() {
    const foods = firestoreFoods(await emulator.freshClient())
    const onRefused = vi.fn()
    foods.watchRefusals(onRefused)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    return { foods, onRefused }
  }
  const permissionDenied = expect.objectContaining({ code: 'permission-denied' })

  afterEach(() => vi.restoreAllMocks())

  it('reports an add the rules reject', async () => {
    const { foods, onRefused } = await refusing()
    await foods.add({ ...schnitzel, name: '' })
    await vi.waitFor(() => expect(onRefused).toHaveBeenCalledWith(permissionDenied))
  })

  it('reports an edit the rules reject', async () => {
    const { foods, onRefused } = await refusing()
    const id = await foods.add(schnitzel)
    await foods.edit(id, { name: '' })
    await vi.waitFor(() => expect(onRefused).toHaveBeenCalledWith(permissionDenied))
  })

  it('reports a softDelete the rules reject', async () => {
    const { foods, onRefused } = await refusing()
    await emulator.seed('foods/invalid', { ...schnitzel, name: '' })
    await foods.softDelete(nutrition.foodId('invalid'))
    await vi.waitFor(() => expect(onRefused).toHaveBeenCalledWith(permissionDenied))
  })

  it('stops reporting to a subscriber that unsubscribed', async () => {
    const { foods } = await refusing()
    const gone = vi.fn()
    foods.watchRefusals(gone)()
    const seen = vi.fn()
    foods.watchRefusals(seen)
    await foods.add({ ...schnitzel, name: '' })
    await vi.waitFor(() => expect(seen).toHaveBeenCalled())
    expect(gone).not.toHaveBeenCalled()
  })
})

describe('firestoreFoods watchItems', () => {
  it('lists the live Items by name, leaving out soft-deleted ones', async () => {
    const foods = firestoreFoods(await emulator.freshClient())
    await emulator.seed('items/rice', { name: 'Rice', state: 'enough' })
    await emulator.seed('items/beans', { name: 'Beans', state: 'enough' })
    await emulator.seed('items/gone', { name: 'Gone', state: 'enough', deletedAt: new Date() })
    const seen = vi.fn()
    const stop = foods.watchItems(seen)
    await vi.waitFor(() => expect(seen).toHaveBeenLastCalledWith([{ id: 'beans', name: 'Beans' }, { id: 'rice', name: 'Rice' }]))
    stop()
  })
})

describe('firestoreFoods Item claims', () => {
  const claim = async (db: Awaited<ReturnType<typeof emulator.freshClient>>, itemId: string) => {
    const snap = await getDoc(doc(db, `itemFoods/${itemId}`))
    return snap.exists() ? snap.data() : undefined
  }
  const settled = async (db: Awaited<ReturnType<typeof emulator.freshClient>>, itemId: string, foodId: string | undefined) =>
    vi.waitFor(async () => expect((await claim(db, itemId))?.foodId).toBe(foodId))

  it('claims the Item when a Food is added linked to it', async () => {
    const db = await emulator.freshClient()
    const foods = firestoreFoods(db)
    const id = await foods.add({ ...schnitzel, itemId: core.itemId('rice') })
    await settled(db, 'rice', id)
  })

  it('moves the claim when a Food is relinked, releasing the old one', async () => {
    const db = await emulator.freshClient()
    const foods = firestoreFoods(db)
    const id = await foods.add({ ...schnitzel, itemId: core.itemId('rice') })
    await settled(db, 'rice', id)
    await foods.edit(id, { itemId: core.itemId('beans') })
    await settled(db, 'beans', id)
    await settled(db, 'rice', undefined)
  })

  it('releases the claim when the link is cleared', async () => {
    const db = await emulator.freshClient()
    const foods = firestoreFoods(db)
    const id = await foods.add({ ...schnitzel, itemId: core.itemId('rice') })
    await settled(db, 'rice', id)
    await foods.edit(id, { itemId: null })
    await settled(db, 'rice', undefined)
  })

  it('leaves a claim another Food holds when this Food relinks', async () => {
    const db = await emulator.freshClient()
    const foods = firestoreFoods(db)
    await emulator.seed('foods/other', { ...apple, itemId: 'rice' })
    await emulator.seed('itemFoods/rice', { foodId: 'other' })
    await emulator.seed('foods/mine', { ...schnitzel, itemId: 'rice' })
    await foods.edit(nutrition.foodId('mine'), { itemId: core.itemId('beans') })
    await settled(db, 'beans', 'mine')
    expect((await claim(db, 'rice'))?.foodId).toBe('other')
  })

  it('leaves the claim in place when a linked Food is soft-deleted, which the platform lets the next Food take over', async () => {
    const db = await emulator.freshClient()
    const foods = firestoreFoods(db)
    const id = await foods.add({ ...schnitzel, itemId: core.itemId('rice') })
    await settled(db, 'rice', id)
    await foods.softDelete(id)
    const next = await foods.add({ ...apple, itemId: core.itemId('rice') })
    await settled(db, 'rice', next)
  })
})
