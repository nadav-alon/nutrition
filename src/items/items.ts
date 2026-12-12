import type { core } from 'data-platform'

/** How much of an Item the Household has left. */
export type ItemState = 'enough' | 'running low' | 'out'

/** A live Catalogue Item as the Household sees it: what it is called and, when it has any, its barcodes in the Catalogue's order. A scan matches any of them. The first is the one looked up on Open Food Facts when a Food is started from the Item (from search, or a freshly added Item); when it is started from a scan, the scanned barcode is looked up instead. */
export interface SavedItem {
  id: core.ItemId
  name: string
  state: ItemState
  barcodes?: readonly core.Barcode[]
}

/** The Household's Catalogue Items, owned by the home catalogue app; read here, and their State is set when the Member reports stock. */
export interface Items {
  /**
   * Calls `listener` with every live Item, ordered by name, and again after each change. The first
   * call is the current list, so an empty list means the Household has no Items. A listening failure is
   * passed to `onError`, after which no more lists arrive. Returns how to stop.
   */
  watch(listener: (items: readonly SavedItem[]) => void, onError?: (error: Error) => void): () => void
  /** Sets the Item's State, keeping the State history entry. Rejects when the write fails. */
  setState(id: core.ItemId, state: ItemState): Promise<void>
}

/** What the Member can report next about an Item in `state`: the State it moves to when used, with its button label; none once it is out. */
export function nextStockAction(state: ItemState): { state: ItemState; label: string } | undefined {
  if (state === 'enough') return { state: 'running low', label: 'Running low' }
  if (state === 'running low') return { state: 'out', label: 'Out' }
  return undefined
}
