import { nutrition as platformNutrition } from 'data-platform'

import type { LogEntry } from './log-store.ts'
import { rescaleNutrition } from './rescale.ts'
import { servings } from './servings.ts'

/** A thing offered for logging again: a saved Food, or a Quick Entry's name, per-Serving Nutrition, Estimated flag and ml per Serving. */
export type Recent =
  | { readonly kind: 'food'; readonly foodId: platformNutrition.FoodId; readonly name: string }
  | { readonly kind: 'quick'; readonly name: string; readonly perServing: platformNutrition.Nutrition; readonly estimated?: true; readonly mlPerServing?: platformNutrition.Milliliters }

export const MAX_RECENTS = 10

const quickEntryKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

interface Candidate {
  readonly recent: Recent
  count: number
  /** Whether any occurrence was logged under the current Meal Type. */
  atMealType: boolean
}

/**
 * The distinct things to offer for logging again, from `entries` (newest first): those logged at
 * least once under `mealType` first, then the most often logged first, ties by newest occurrence,
 * at most `MAX_RECENTS`. A Food entry whose Food is not in
 * `liveFoods` is dropped; the rest carry the live Food's current name. A Quick Entry, identified by
 * its name ignoring case and whitespace, carries the name, per-Serving Nutrition, Estimated flag and ml per Serving of its newest
 * occurrence.
 */
export function recents(
  entries: readonly LogEntry[],
  liveFoods: ReadonlyMap<platformNutrition.FoodId, Pick<platformNutrition.Food, 'name'>>,
  mealType: platformNutrition.MealType,
): readonly Recent[] {
  const candidates = new Map<string, Candidate>()
  for (const entry of entries) {
    const { source } = entry
    let key: string
    let recent: Recent
    if (source.kind === 'food') {
      const food = liveFoods.get(source.foodId)
      if (!food) continue
      key = `food:${source.foodId}`
      recent = { kind: 'food', foodId: source.foodId, name: food.name }
    } else {
      key = `quick:${quickEntryKey(entry.name)}`
      recent = {
        kind: 'quick',
        name: entry.name,
        perServing: rescaleNutrition(entry.nutrition, entry.servings, servings(1)),
        ...(entry.estimated && { estimated: true as const }),
        ...(entry.mlPerServing !== undefined && { mlPerServing: entry.mlPerServing }),
      }
    }
    const seen = candidates.get(key)
    const atMealType = entry.mealType === mealType
    if (seen) {
      seen.count += 1
      seen.atMealType ||= atMealType
    }
    else candidates.set(key, { recent, count: 1, atMealType })
  }
  // Map order is newest first and the sort is stable, so equal ranks stay newest first.
  return [...candidates.values()]
    .sort((a, b) => Number(b.atMealType) - Number(a.atMealType) || b.count - a.count)
    .slice(0, MAX_RECENTS)
    .map((candidate) => candidate.recent)
}
