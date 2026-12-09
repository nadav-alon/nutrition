import type { Firestore } from 'firebase/firestore'
import { watchItems } from 'data-platform/client'
import type { Items } from './items.ts'
import { byName } from '../foods/matches.ts'

/** `Items` over the platform's Items joined to their Catalogue Items; one that does not parse is left out of the list. */
export function firestoreItems(db: Firestore): Items {
  return {
    watch(listener, onError) {
      return watchItems(
        db,
        (watched) => listener(watched.map(({ id, item }) => ({ id, name: item.name, ...(item.barcodes?.[0] !== undefined && { barcode: item.barcodes[0] }) })).sort(byName)),
        { onError },
      )
    },
  }
}
