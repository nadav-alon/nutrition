import type { core } from 'data-platform'

/** A live Catalogue Item as the Household sees it: what it is called and, when it has any, its first barcode. Only that one is kept, so an Item whose first barcode Open Food Facts does not know never tries its others. */
export interface SavedItem {
  id: core.ItemId
  name: string
  barcode?: core.Barcode
}

/** The Household's Catalogue Items, owned by the home catalogue app and only read here. */
export interface Items {
  /**
   * Calls `listener` with every live Item, ordered by name, and again after each change. The first
   * call is the current list, so an empty list means the Household has no Items. A listening failure is
   * passed to `onError`, after which no more lists arrive. Returns how to stop.
   */
  watch(listener: (items: readonly SavedItem[]) => void, onError?: (error: Error) => void): () => void
}
