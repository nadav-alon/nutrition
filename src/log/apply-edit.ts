import { rescaleNutrition } from './rescale.ts'
import { servings as toServings } from './servings.ts'
import type { LogEntryEdit, LogEntry } from './log-store.ts'

/**
 * `entry` with `edit` applied: only servings, Meal Type and eaten time change, and new servings rescale the totals.
 * An entry already pushed to Google Health is marked `googleHealthStale`, and `hydrationGoogleHealthStale` too when the edit sets servings or eaten time.
 */
export function applyEdit(entry: LogEntry, edit: LogEntryEdit): LogEntry {
  // Re-checked at runtime so a caller that bypasses the type still meets the one checked door.
  const servings = edit.servings === undefined ? entry.servings : toServings(edit.servings)
  return {
    ...entry,
    servings,
    mealType: edit.mealType ?? entry.mealType,
    eatenAt: edit.eatenAt ?? entry.eatenAt,
    nutrition: servings === entry.servings ? entry.nutrition : rescaleNutrition(entry.nutrition, entry.servings, servings),
    ...(entry.googleHealthId !== undefined && { googleHealthStale: true as const }),
    // Meal Type is not in a hydration data point, so changing only it leaves that one matching.
    ...(entry.hydrationGoogleHealthId !== undefined &&
      (edit.servings !== undefined || edit.eatenAt !== undefined) && { hydrationGoogleHealthStale: true as const }),
  }
}
