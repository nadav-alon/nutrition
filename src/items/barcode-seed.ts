import type { core } from 'data-platform'

/** What a test seeds an Item with: one barcode, or several in the Catalogue's order. */
export type BarcodeSeed = core.Barcode | readonly core.Barcode[]

/** The barcodes a seed stands for: none, one, or the list as given. */
export function toBarcodes(seed: BarcodeSeed | undefined): readonly core.Barcode[] {
  return seed === undefined ? [] : typeof seed === 'string' ? [seed] : seed
}
