import type { core } from 'data-platform'

/** What a barcode's product gives a new Food to start from, as text the form's fields can hold. */
export interface ProductPrefill {
  name: string
  /** The label of the Serving the Nutrition is for: the product's own serving, or its whole package. */
  servingLabel?: string
  perServing: { kcal: string; proteinG: string; carbsG: string; fatG: string }
}

/**
 * Looks a barcode up. Resolves to nothing when the source does not know it, or knows nothing usable of its
 * Nutrition; rejects when the source could not be asked.
 */
export type ProductLookup = (barcode: core.Barcode) => Promise<ProductPrefill | undefined>

const PRODUCT_URL = 'https://world.openfoodfacts.org/api/v2/product'

type Nutriments = Record<string, unknown>

/** The macros of `suffix`'s basis (`serving` or `100g`) when the product carries all four, otherwise undefined. */
function macros(nutriments: Nutriments, suffix: 'serving' | '100g'): [kcal: number, proteinG: number, carbsG: number, fatG: number] | undefined {
  const values = ['energy-kcal', 'proteins', 'carbohydrates', 'fat'].map((key) => nutriments[`${key}_${suffix}`])
  return values.every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0) ? (values as [number, number, number, number]) : undefined
}

/** The grams (or millilitres, which Open Food Facts quantities treat alike) in a quantity such as `500 g` or `1.5 l`. */
function quantityAmount(quantity: string): number | undefined {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|cl)\b/i.exec(quantity)
  if (match === null) return undefined
  const amount = Number(match[1]!.replace(',', '.'))
  const factor = { kg: 1000, g: 1, l: 1000, ml: 1, cl: 10 }[match[2]!.toLowerCase() as 'kg' | 'g' | 'l' | 'ml' | 'cl']
  return amount * factor
}

/** Rounds to a tenth, which is as precise as a label. */
const text = (value: number) => String(Math.round(value * 10) / 10)

/** The prefill an Open Food Facts product document stands for, or undefined when it has no name or no usable Nutrition. */
export function prefillFromProduct(product: unknown): ProductPrefill | undefined {
  if (typeof product !== 'object' || product === null) return undefined
  const { product_name, serving_size, quantity, nutriments } = product as Record<string, unknown>
  if (typeof product_name !== 'string' || product_name.trim() === '') return undefined
  if (typeof nutriments !== 'object' || nutriments === null) return undefined
  const name = product_name.trim()
  const toPrefill = (values: readonly number[], servingLabel: string | undefined): ProductPrefill => {
    const [kcal, proteinG, carbsG, fatG] = values.map(text) as [string, string, string, string]
    return { name, ...(servingLabel !== undefined && servingLabel.trim() !== '' && { servingLabel: servingLabel.trim() }), perServing: { kcal, proteinG, carbsG, fatG } }
  }
  const perServing = macros(nutriments as Nutriments, 'serving')
  if (perServing !== undefined) return toPrefill(perServing, typeof serving_size === 'string' ? serving_size : undefined)
  const per100g = macros(nutriments as Nutriments, '100g')
  const amount = typeof quantity === 'string' ? quantityAmount(quantity) : undefined
  if (per100g === undefined || amount === undefined) return undefined
  return toPrefill(per100g.map((value) => (value * amount) / 100), quantity as string)
}

/** A `ProductLookup` over Open Food Facts. Only the barcode leaves the app. */
export function openFoodFacts(fetchJson: typeof fetch = (...args) => fetch(...args)): ProductLookup {
  return async (barcode) => {
    const response = await fetchJson(`${PRODUCT_URL}/${barcode}.json?fields=product_name,serving_size,quantity,nutriments`)
    if (response.status === 404) return undefined
    if (!response.ok) throw new Error(`Open Food Facts answered ${response.status}.`)
    const body = (await response.json()) as { status?: unknown; product?: unknown }
    return body.status === 1 ? prefillFromProduct(body.product) : undefined
  }
}
