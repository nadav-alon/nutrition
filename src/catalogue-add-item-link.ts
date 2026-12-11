import type { core } from 'data-platform'
import { catalogueUrl } from './catalogue-url.ts'
import { url, type Url } from './url.ts'

/**
 * The Catalogue's add-Item hand-off for `barcode`: it opens the add-Item dialog with the barcode
 * on the new Item, then sends the Member to `returnTo` with the new Item's id appended as `itemId`.
 * The Catalogue honours only a return URL on its own origin, which this app shares.
 */
export function addItemLink(barcode: core.Barcode, returnTo: Url): Url {
  return url(`${catalogueUrl()}#/items?barcode=${encodeURIComponent(barcode)}&return=${encodeURIComponent(returnTo)}`)
}
