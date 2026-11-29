import { nutrition } from 'data-platform'

export type MacroKey = 'kcal' | 'proteinG' | 'carbsG' | 'fatG'

export interface Macro {
  readonly key: MacroKey
  /** The macro's name alone, as a bar reads it: "Calories". */
  readonly label: string
  readonly unit: 'kcal' | 'g'
  /** The label with its unit, as a field reads it: "Calories (kcal)". */
  readonly fieldLabel: string
  /** Brands a plain number as this macro's Nutrition value. */
  readonly fromNumber: (value: number) => number
}

function macro(key: MacroKey, label: string, unit: Macro['unit']): Macro {
  return { key, label, unit, fieldLabel: `${label} (${unit})`, fromNumber: unit === 'kcal' ? nutrition.kcal : nutrition.grams }
}

/** The four per-Serving macros, in the order every screen shows them. */
export const MACROS: readonly Macro[] = [
  macro('kcal', 'Calories', 'kcal'),
  macro('proteinG', 'Protein', 'g'),
  macro('carbsG', 'Carbs', 'g'),
  macro('fatG', 'Fat', 'g'),
]
