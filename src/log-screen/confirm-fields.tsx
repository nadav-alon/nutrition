import { useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { nutrition } from 'data-platform'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { defaultEatenTime, type Day } from '../day.ts'
import { fromLocalInput, toLocalInput } from '../log/local-datetime.ts'
import { MealTypeField } from '../log/MealTypeField.tsx'
import { isServings, servings as toServings, type Servings } from '../log/servings.ts'
import { guessMealType } from '../meal-type.ts'

/** What the confirm fields settle on once valid: how much, which Meal Type, and when. */
export interface ConfirmValues {
  servings: Servings
  mealType: nutrition.MealType
  eatenAt: Date
}

/** The values the confirm form starts with, untouched: 1 Serving at the Day's default eaten time (to the minute, as the form shows it) with the guessed Meal Type. */
export function defaultConfirmValues(day: Day, now: Date): ConfirmValues {
  const eatenAt = fromLocalInput(toLocalInput(defaultEatenTime(day, now)))!
  return { servings: toServings(1), mealType: guessMealType(eatenAt), eatenAt }
}

/** Where the confirm fields start, when not at the defaults. */
export interface ConfirmInitial {
  servings?: string
  eatenText?: string
  mealType?: nutrition.MealType
}

/**
 * The fields shared by logging a Food, a Recent and a Quick Entry: servings (default 1, fractions
 * allowed), Meal Type, and eaten time. The eaten time starts at the Day module's default; the Meal
 * Type follows the eaten time until the Member picks one themselves. `values` is undefined while
 * any field is invalid, `servings` is the parsed Servings alone (undefined while that field is invalid), and `fields` shows the message for each. `initial` overrides where
 * the fields start: the servings text, the eaten-time text, and a Meal Type that then counts as
 * already picked, so moving the eaten time leaves it alone. `dirty` is whether any field differs
 * from where it started, judged on the raw text so an invalid field still counts.
 */
export function useConfirmFields(
  day: Day,
  now: Date,
  initial: ConfirmInitial = {},
): { values: ConfirmValues | undefined; servings: Servings | undefined; dirty: boolean; fields: ComponentChildren } {
  const [start] = useState(() => ({
    servings: initial.servings ?? '1',
    eatenText: initial.eatenText ?? toLocalInput(defaultEatenTime(day, now)),
    mealType: initial.mealType ?? null,
  }))
  const [servingsText, setServingsText] = useState(start.servings)
  const [eatenText, setEatenText] = useState<string>(start.eatenText)
  const [pickedMealType, setPickedMealType] = useState<nutrition.MealType | null>(start.mealType)

  const parsedServings = Number(servingsText)
  const servingsValid = servingsText.trim() !== '' && isServings(parsedServings)
  const eatenAt = fromLocalInput(eatenText)
  const mealType = pickedMealType ?? (eatenAt ? guessMealType(eatenAt) : 'snack')

  const values =
    servingsValid && eatenAt ? { servings: toServings(parsedServings), mealType, eatenAt } : undefined
  const fields = (
    <>
      <TextField
        label="Servings"
        type="number"
        inputMode="decimal"
        step="any"
        value={servingsText}
        onInput={(event) => setServingsText(event.currentTarget.value)}
        error={servingsValid ? undefined : 'Servings must be a positive number.'}
      />
      <MealTypeField value={mealType} onChange={setPickedMealType} />
      <TextField
        label="Eaten at"
        type="datetime-local"
        value={eatenText}
        onInput={(event) => setEatenText(event.currentTarget.value)}
        error={eatenAt ? undefined : 'Enter the time you ate it.'}
      />
    </>
  )
  const dirty =
    servingsText !== start.servings || eatenText !== start.eatenText || pickedMealType !== start.mealType
  return { values, servings: servingsValid ? toServings(parsedServings) : undefined, dirty, fields }
}
