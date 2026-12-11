import type { BarcodeSeed } from './barcode-seed.ts'
import { describe, expect, it } from 'vitest'
import { core } from 'data-platform'
import type { ItemState, Items, SavedItem } from './items.ts'

/** The Items currently listed, once the listing has settled on a list satisfying `ready`. */
export function listed(items: Items, ready: (list: readonly SavedItem[]) => boolean): Promise<readonly SavedItem[]> {
  return new Promise((resolve) => {
    const stop = items.watch((list) => {
      if (!ready(list)) return
      queueMicrotask(() => stop())
      resolve(list)
    })
  })
}

/** The behaviour every `Items` adapter keeps; `open` returns one over an empty Household, and `seed` adds a live Item to it. */
export function itemsContract(name: string, open: () => Promise<{ items: Items; seed: (name: string, barcode?: BarcodeSeed, state?: ItemState) => Promise<core.ItemId> }>) {
  describe(`${name} as Items`, () => {
    it('lists nothing for a Household with no Items', async () => {
      const { items } = await open()
      expect(await listed(items, () => true)).toEqual([])
    })

    it('lists the live Items by name with their ids', async () => {
      const { items, seed } = await open()
      const protein = await seed('Protein drink')
      const apples = await seed('Apples')
      expect(await listed(items, (list) => list.length === 2)).toEqual([
        { id: apples, name: 'Apples', state: 'enough' },
        { id: protein, name: 'Protein drink', state: 'enough' },
      ])
    })

    it("lists all of an Item's barcodes in order, and none for an Item without one", async () => {
      const { items, seed } = await open()
      const bare = await seed('Apples')
      const coded = await seed('Protein drink', [core.barcode('7290000000001'), core.barcode('7290000000002')])
      expect(await listed(items, (list) => list.length === 2)).toEqual([
        { id: bare, name: 'Apples', state: 'enough' },
        { id: coded, name: 'Protein drink', state: 'enough', barcodes: ['7290000000001', '7290000000002'] },
      ])
    })

    it("lists an Item's State, and shows a State set through setState", async () => {
      const { items, seed } = await open()
      const protein = await seed('Protein drink', undefined, 'running low')
      expect(await listed(items, (list) => list.length === 1)).toEqual([{ id: protein, name: 'Protein drink', state: 'running low' }])
      await items.setState(protein, 'out')
      expect(await listed(items, (list) => list[0]?.state === 'out')).toEqual([{ id: protein, name: 'Protein drink', state: 'out' }])
    })
  })
}
