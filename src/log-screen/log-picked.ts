import type { nutrition } from 'data-platform'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { errorMessage } from '../error-message.ts'
import { mealTypeLabel } from '../log/meal-type-label.ts'
import type { Day } from '../day.ts'
import type { LogStore } from '../log/log-store.ts'
import { rescaleNutrition } from '../log/rescale.ts'
import { servings } from '../log/servings.ts'
import type { ConfirmValues } from './confirm-fields.tsx'

/** A thing chosen to log: what a Log Entry snapshots, with the Nutrition of one Serving. */
export interface Picked {
  readonly name: string
  readonly source: nutrition.LogEntrySource
  readonly perServing: nutrition.Nutrition
  readonly servingLabel?: string
  /** The volume of one Serving when it is a Drink; the Log Entry snapshots it. */
  readonly mlPerServing?: nutrition.Milliliters
  /** The Nutrition is an estimate: a Food's Estimated flag, or a Quick Entry's own. The Log Entry keeps it. */
  readonly estimated?: true
}

/** What both steps after choosing take: where to log, and how to leave. */
export interface LogStepProps {
  log: LogStore
  day: Day
  now: Date
  /** Called once the entry is saved. */
  onSaved: () => void
  /** Called to go back to choosing. */
  onBack: () => void
}

/** Logs `picked` with the confirm values, its Nutrition scaled from one Serving to the servings eaten. */
export function logPicked(log: LogStore, picked: Picked, values: ConfirmValues): Promise<nutrition.LogEntryId> {
  return log.create({
    name: picked.name,
    source: picked.source,
    nutrition: rescaleNutrition(picked.perServing, servings(1), values.servings),
    ...(picked.estimated && { estimated: true as const }),
    ...(picked.mlPerServing !== undefined && { mlPerServing: picked.mlPerServing }),
    ...values,
  })
}

/** What the snackbar says after logging `name`, so every way of logging answers alike. */
export function loggedText(name: string, mealType: ConfirmValues['mealType']): string {
  return `Logged ${name} to ${mealTypeLabel(mealType)}`
}

/**
 * Tells the user `picked` was logged under `values`' Meal Type, with an Undo that soft-deletes entry `id`. The
 * snackbar outlives the step that logged, so an undo failure is reported on the snackbar, not in screen state.
 */
export function showLoggedWithUndo(log: LogStore, picked: Picked, values: ConfirmValues, id: nutrition.LogEntryId): void {
  showSnackbar({
    text: loggedText(picked.name, values.mealType),
    action: { label: 'Undo', onAction: () => void log.softDelete(id).catch((err: unknown) => showSnackbar({ text: errorMessage(err, 'Could not undo.') })) },
  })
}
