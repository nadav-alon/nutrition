import type { nutrition } from 'data-platform'

/** Display rounding: one decimal, so summed or scaled floats never print as `30.000000000000004`. */
export function roundForDisplay(value: number): number {
  return Math.round(value * 10) / 10
}

/** The supporting line of a Food's row: its place, when it has one, then the kcal and protein of one Serving. */
export function supportingLine({ place, perServing }: { place?: string; perServing: nutrition.Nutrition }): string {
  const macros = kcalProteinText({ kcal: perServing.kcal, proteinG: perServing.proteinG })
  return place === undefined ? macros : `${place} · ${macros}`
}

/** The sum of one macro across `entries`; the one way the Day and each Meal Type add up. */
export function sumNutrition(entries: readonly { nutrition: nutrition.Nutrition }[], key: 'kcal' | 'proteinG' | 'carbsG' | 'fatG'): number {
  return entries.reduce((sum, entry) => sum + entry.nutrition[key], 0)
}

/** The kcal and protein of a row or a subtotal, rounded for display. */
export function kcalProteinText({ kcal, proteinG }: { kcal: number; proteinG: number }): string {
  return `${roundForDisplay(kcal)} kcal · ${roundForDisplay(proteinG)} g protein`
}
