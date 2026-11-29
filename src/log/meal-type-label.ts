import { nutrition } from 'data-platform'

/** A Meal Type as the Member reads it: capitalised. */
export function mealTypeLabel(type: nutrition.MealType): string {
  return type.charAt(0).toUpperCase() + type.slice(1)
}
