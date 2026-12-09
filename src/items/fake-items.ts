import { core } from 'data-platform'
import type { ItemState, Items, SavedItem } from './items.ts'
import { byName } from '../foods/matches.ts'

/** An in-memory `Items` the test fills with `seed`. */
export interface FakeItems extends Items {
  /** Adds a live Item called `name`, with `barcode` when given and `state` (enough by default), and returns its id. */
  seed(name: string, barcode?: core.Barcode, state?: ItemState): core.ItemId
}

/** An in-memory `Items`, for tests of everything that reads the Household's Catalogue Items. */
export function fakeItems(): FakeItems {
  const saved: SavedItem[] = []
  const listeners = new Set<(items: readonly SavedItem[]) => void>()
  const live = () => [...saved].sort(byName)
  return {
    seed(name, barcode, state = 'enough') {
      const id = core.itemId(`item-${saved.length + 1}`)
      saved.push({ id, name, state, ...(barcode !== undefined && { barcode }) })
      for (const listener of listeners) listener(live())
      return id
    },
    async setState(id, state) {
      const index = saved.findIndex((candidate) => candidate.id === id)
      if (index === -1) throw new Error(`No Item ${id}`)
      // Replaced, not mutated, so a list already handed to a listener keeps the State it had.
      saved[index] = { ...saved[index]!, state }
      for (const listener of listeners) listener(live())
    },
    watch(listener) {
      listeners.add(listener)
      listener(live())
      return () => listeners.delete(listener)
    },
  }
}
