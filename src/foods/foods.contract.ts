import { describe, expect, it, vi } from 'vitest'
import { core, nutrition } from 'data-platform'
import type { FoodFields, Foods, SavedFood } from './foods.ts'

export const schnitzel: FoodFields = {
  name: 'Canteen schnitzel',
  place: 'Work canteen',
  servingLabel: '1 plate',
  perServing: { kcal: nutrition.kcal(620), proteinG: nutrition.grams(34), carbsG: nutrition.grams(41), fatG: nutrition.grams(33) },
  estimated: true,
}

export const apple: FoodFields = {
  name: 'Apple',
  perServing: { kcal: nutrition.kcal(95), proteinG: nutrition.grams(0.5), carbsG: nutrition.grams(25), fatG: nutrition.grams(0.3) },
  estimated: false,
}

/** The Foods currently listed, once the listing has settled on a list satisfying `ready`. */
export function listed(foods: Foods, ready: (list: readonly SavedFood[]) => boolean = () => true): Promise<readonly SavedFood[]> {
  return new Promise((resolve) => {
    const stop = foods.watch((list) => {
      if (!ready(list)) return
      queueMicrotask(() => stop())
      resolve(list)
    })
  })
}

/** The behaviour every `Foods` adapter keeps; `open` returns one over an empty Household. */
export function foodsContract(name: string, open: () => Promise<Foods>) {
  describe(`${name} as Foods`, () => {
    it('lists nothing for a Household with no Foods', async () => {
      expect(await listed(await open())).toEqual([])
    })

    it('adds a Food and lists it under the id add returned', async () => {
      const foods = await open()
      const id = await foods.add(schnitzel)
      expect(await listed(foods, (list) => list.length > 0)).toEqual([{ ...schnitzel, id }])
    })

    it('adds a Food linked to a Catalogue Item and lists it with the link', async () => {
      const foods = await open()
      const id = await foods.add({ ...apple, itemId: core.itemId('item-1') })
      expect(await listed(foods, (list) => list.length > 0)).toEqual([{ ...apple, id, itemId: 'item-1' }])
    })

    it('keeps the volume per Serving of a Drink, changes it, and clears it with null', async () => {
      const foods = await open()
      const id = await foods.add({ ...apple, name: 'Cola', mlPerServing: nutrition.milliliters(330) })
      expect((await listed(foods, (l) => l.length > 0))[0]?.mlPerServing).toBe(330)
      await foods.edit(id, { mlPerServing: nutrition.milliliters(500) })
      expect((await listed(foods, (l) => l[0]?.mlPerServing === 500))[0]?.mlPerServing).toBe(500)
      await foods.edit(id, { mlPerServing: null })
      expect((await listed(foods, (l) => l[0]?.mlPerServing === undefined))[0]?.mlPerServing).toBeUndefined()
    })

    it('adds a Food with no place or serving label', async () => {
      const foods = await open()
      const id = await foods.add(apple)
      const [food] = await listed(foods, (list) => list.length > 0)
      expect(food).toMatchObject({ ...apple, id })
      expect(food?.place).toBeUndefined()
      expect(food?.servingLabel).toBeUndefined()
    })

    it('lists Foods by name', async () => {
      const foods = await open()
      await foods.add(schnitzel)
      await foods.add(apple)
      const list = await listed(foods, (l) => l.length === 2)
      expect(list.map((f) => f.name)).toEqual(['Apple', 'Canteen schnitzel'])
    })

    it('tells an open watcher about each add, edit and soft delete as it happens', async () => {
      const foods = await open()
      const seen: string[][] = []
      const stop = foods.watch((list) => seen.push(list.map((f) => f.name)))
      const settled = (names: string[]) =>
        vi.waitFor(() => expect(seen.at(-1)).toEqual(names))
      await settled([])
      const id = await foods.add(apple)
      await settled(['Apple'])
      await foods.add(schnitzel)
      await settled(['Apple', 'Canteen schnitzel'])
      await foods.edit(id, { name: 'Zucchini' })
      await settled(['Canteen schnitzel', 'Zucchini'])
      await foods.softDelete(id)
      await settled(['Canteen schnitzel'])
      stop()
    })

    it('edits every field of a Food', async () => {
      const foods = await open()
      const id = await foods.add(apple)
      await foods.edit(id, { name: 'Green apple', place: 'Market', servingLabel: '1 medium', perServing: schnitzel.perServing, estimated: true })
      expect(await listed(foods, (l) => l[0]?.name === 'Green apple')).toEqual([
        { id, name: 'Green apple', place: 'Market', servingLabel: '1 medium', perServing: schnitzel.perServing, estimated: true },
      ])
    })

    it('leaves what an edit does not name as it was', async () => {
      const foods = await open()
      const id = await foods.add(schnitzel)
      await foods.edit(id, { name: 'Schnitzel' })
      expect(await listed(foods, (l) => l[0]?.name === 'Schnitzel')).toEqual([{ ...schnitzel, name: 'Schnitzel', id }])
    })

    it('clears the place and serving label with null, and the Estimated flag with false', async () => {
      const foods = await open()
      const id = await foods.add(schnitzel)
      await foods.edit(id, { place: null, servingLabel: null, estimated: false })
      const [food] = await listed(foods, (l) => l[0]?.estimated === false)
      expect(food?.place).toBeUndefined()
      expect(food?.servingLabel).toBeUndefined()
    })

    it('links a Food to an Item on add, relinks it on edit and clears the link with null', async () => {
      const foods = await open()
      const id = await foods.add({ ...apple, itemId: core.itemId('item-1') })
      expect((await listed(foods, (l) => l.length > 0))[0]?.itemId).toBe('item-1')
      await foods.edit(id, { itemId: core.itemId('item-2') })
      expect((await listed(foods, (l) => l[0]?.itemId === 'item-2'))[0]?.itemId).toBe('item-2')
      await foods.edit(id, { itemId: null })
      expect((await listed(foods, (l) => l[0]?.itemId === undefined))[0]?.itemId).toBeUndefined()
    })

    it('rejects an edit of a Food that does not exist', async () => {
      const foods = await open()
      await expect(foods.edit(nutrition.foodId('missing'), { name: 'Ghost' })).rejects.toThrow()
    })

    it('never lists a soft-deleted Food', async () => {
      const foods = await open()
      const gone = await foods.add(schnitzel)
      await foods.add(apple)
      await foods.softDelete(gone)
      const list = await listed(foods, (l) => l.length === 1)
      expect(list.map((f) => f.name)).toEqual(['Apple'])
    })

    it('rejects an edit of a Food that was soft-deleted, leaving it unlisted', async () => {
      const foods = await open()
      const id = await foods.add(schnitzel)
      await foods.add(apple)
      await foods.softDelete(id)
      await expect(foods.edit(id, { name: 'Ghost' })).rejects.toThrow()
      const list = await listed(foods, (l) => l.length === 1)
      expect(list.map((f) => f.name)).toEqual(['Apple'])
    })

    it('rejects a soft delete of a Food that was already soft-deleted', async () => {
      const foods = await open()
      const id = await foods.add(schnitzel)
      await foods.softDelete(id)
      await expect(foods.softDelete(id)).rejects.toThrow()
    })

    it('rejects a soft delete of a Food that does not exist', async () => {
      const foods = await open()
      await expect(foods.softDelete(nutrition.foodId('missing'))).rejects.toThrow()
    })

    it('lists a soft-deleted Food again once restored', async () => {
      const foods = await open()
      const id = await foods.add(schnitzel)
      await foods.softDelete(id)
      await listed(foods, (l) => l.length === 0)
      await foods.restore(id)
      expect(await listed(foods, (l) => l.length === 1)).toEqual([{ ...schnitzel, id }])
    })

    it('rejects a restore of a Food that does not exist', async () => {
      const foods = await open()
      await expect(foods.restore(nutrition.foodId('missing'))).rejects.toThrow()
    })

    it('leaves a live Food as it was when restored', async () => {
      const foods = await open()
      const id = await foods.add(schnitzel)
      await foods.restore(id)
      expect(await listed(foods, (l) => l.length === 1)).toEqual([{ ...schnitzel, id }])
    })
  })
}
