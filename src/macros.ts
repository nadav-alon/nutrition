import { nutrition } from 'data-platform'

/** A field of Nutrition, read from its schema (the Nutrition type itself also admits unknown keys). */
export type MacroKey = keyof typeof nutrition.nutritionSchema.shape

// Compile-time check: every Target but hydration (not a per-Serving macro) is a macro, so a Target added to the platform fails here until it is listed.
type AssertTargetsAreMacros = Exclude<keyof typeof nutrition.targetsSchema.shape, 'hydrationMl'> extends MacroKey ? true : never
export const targetsAreMacros: AssertTargetsAreMacros = true

export interface Macro<K extends MacroKey = MacroKey> {
  readonly key: K
  /** The macro's name alone, as a bar reads it: "Calories". */
  readonly label: string
  readonly unit: 'kcal' | 'g'
  /** The label with its unit, as a field reads it: "Calories (kcal)". */
  readonly fieldLabel: string
  /** Brands a plain number as this macro's Nutrition value. */
  readonly fromNumber: (value: number) => nutrition.Nutrition[K]
}

function macro<K extends MacroKey>(
  key: K,
  label: string,
  unit: Macro['unit'],
  fromNumber: (value: number) => nutrition.Nutrition[K],
): Macro<K> {
  return { key, label, unit, fieldLabel: `${label} (${unit})`, fromNumber }
}

/** The four per-Serving macros, in the order every screen shows them. */
export const MACROS: readonly Macro[] = [
  macro('kcal', 'Calories', 'kcal', nutrition.kcal),
  macro('proteinG', 'Protein', 'g', nutrition.grams),
  macro('carbsG', 'Carbs', 'g', nutrition.grams),
  macro('fatG', 'Fat', 'g', nutrition.grams),
]
