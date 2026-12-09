import type { Firestore } from 'firebase/firestore'
import { setItemState, watchItems } from 'data-platform/client'
import type { core } from 'data-platform'
import type { Items, SavedItem } from './items.ts'
import { byName } from '../foods/matches.ts'

/** `Items` over the platform's Items joined to their Catalogue Items; one that does not parse is left out of the list. */
export function firestoreItems(db: Firestore): Items {
  return {
    setState: (id, state) => setItemState(db, id, state),
    watch(listener, onError) {
      return watchItems(
        db,
        (watched) => listener(watched.map(({ id, item }) => savedItem(id, item)).sort(byName)),
        { onError },
      )
    },
  }
}

function savedItem(id: SavedItem['id'], item: { name: string; state: SavedItem['state']; barcodes?: readonly core.Barcode[] }): SavedItem {
  const [barcode] = item.barcodes ?? []
  return { id, name: item.name, state: item.state, ...(barcode !== undefined && { barcode }) }
}
