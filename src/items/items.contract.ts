import { describe, expect, it } from 'vitest'
import type { core } from 'data-platform'
import type { Items, SavedItem } from './items.ts'

/** The Items currently listed, once the listing has settled on a list satisfying `ready`. */
function listed(items: Items, ready: (list: readonly SavedItem[]) => boolean): Promise<readonly SavedItem[]> {
  return new Promise((resolve) => {
    const stop = items.watch((list) => {
      if (!ready(list)) return
      queueMicrotask(() => stop())
      resolve(list)
    })
  })
}

/** The behaviour every `Items` adapter keeps; `open` returns one over an empty Household, and `seed` adds a live Item to it. */
export function itemsContract(name: string, open: () => Promise<{ items: Items; seed: (name: string) => Promise<core.ItemId> }>) {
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
        { id: apples, name: 'Apples' },
        { id: protein, name: 'Protein drink' },
      ])
    })
  })
}
