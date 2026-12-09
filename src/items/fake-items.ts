import { core } from 'data-platform'
import type { Items, SavedItem } from './items.ts'
import { byName } from '../foods/matches.ts'

/** An in-memory `Items` the test fills with `seed`. */
export interface FakeItems extends Items {
  /** Adds a live Item called `name`, with `barcode` when given, and returns its id. */
  seed(name: string, barcode?: core.Barcode): core.ItemId
}

/** An in-memory `Items`, for tests of everything that reads the Household's Catalogue Items. */
export function fakeItems(): FakeItems {
  const saved: SavedItem[] = []
  const listeners = new Set<(items: readonly SavedItem[]) => void>()
  const live = () => [...saved].sort(byName)
  return {
    seed(name, barcode) {
      const id = core.itemId(`item-${saved.length + 1}`)
      saved.push({ id, name, ...(barcode !== undefined && { barcode }) })
      for (const listener of listeners) listener(live())
      return id
    },
    watch(listener) {
      listeners.add(listener)
      listener(live())
      return () => listeners.delete(listener)
    },
  }
}
