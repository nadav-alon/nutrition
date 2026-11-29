import { useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { nutrition } from 'data-platform'
import { Button } from 'household-ui/ui/Button.tsx'
import { Select } from 'household-ui/ui/Select.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { BackArrow } from '../BackArrow.tsx'
import { roundForDisplay } from '../foods/supporting-line.ts'
import { errorMessage } from '../error-message.ts'
import type { LogEntry, LogEntryEdit, LogStore } from './log-store.ts'
import { fromLocalInput, toLocalInput } from './local-datetime.ts'
import { isMealType, mealTypeLabel } from './meal-type-label.ts'
import { isServings, servings as toServings } from './servings.ts'
import { useLeaveGuard } from './use-leave-guard.ts'

export interface LogEntryScreenProps {
  store: LogStore
  entry: LogEntry
  /** Called when the screen is done with the entry (after a delete) or the Member leaves it: back to the Day. */
  onDone: () => void
}

/** One logged entry: its snapshot name and totals read-only, with servings, Meal Type and eaten time editable. */
export function LogEntryScreen({ store, entry, onDone }: LogEntryScreenProps) {
  const initialServingsText = String(entry.servings)
  const initialEatenText = toLocalInput(entry.eatenAt)
  const [servingsText, setServingsText] = useState(initialServingsText)
  const [mealType, setMealType] = useState(entry.mealType)
  const [eatenText, setEatenText] = useState<string>(initialEatenText)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Set synchronously, so a second submit in the same tick sees it before `busy` has rendered.
  const inFlight = useRef(false)

  const parsedServings = Number(servingsText)
  const parsedEatenAt = fromLocalInput(eatenText)
  const servingsValid = servingsText.trim() !== '' && isServings(parsedServings)

  const edit: LogEntryEdit = {
    ...(servingsValid && parsedServings !== entry.servings && { servings: toServings(parsedServings) }),
    ...(mealType !== entry.mealType && { mealType }),
    ...(parsedEatenAt && eatenText !== initialEatenText && { eatenAt: parsedEatenAt }),
  }
  // Dirty is keyed on the raw field text, so an invalid or cleared field still counts as unsaved.
  const dirty = servingsText !== initialServingsText || mealType !== entry.mealType || eatenText !== initialEatenText
  const canSave = servingsValid && parsedEatenAt !== undefined && Object.keys(edit).length > 0
  const { confirmLeave } = useLeaveGuard(dirty)

  /** Runs one action at a time: owns both in-flight flags, and re-opens the screen if the action fails. */
  async function runExclusive(action: () => Promise<void>, fallbackMessage: string) {
    inFlight.current = true
    setBusy(true)
    try {
      await action()
      onDone()
    } catch (err) {
      setError(errorMessage(err, fallbackMessage))
      inFlight.current = false
      setBusy(false)
    }
  }

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave || inFlight.current) return
    await runExclusive(() => store.update(entry.id, edit), 'Could not save.')
  }

  async function handleDelete() {
    if (inFlight.current || !confirm(`Delete "${entry.name}"?`)) return
    await runExclusive(() => store.softDelete(entry.id), 'Could not delete.')
  }

  const { kcal, proteinG, carbsG, fatG } = entry.nutrition
  return (
    <main class="screen log-entry">
      <BackArrow onClick={() => confirmLeave() && onDone()} />
      <h2 class="screen-headline">{entry.name}</h2>
      <dl class="totals">
        <dt>Calories</dt>
        <dd>{roundForDisplay(kcal)} kcal</dd>
        <dt>Protein</dt>
        <dd>{roundForDisplay(proteinG)} g</dd>
        <dt>Carbs</dt>
        <dd>{roundForDisplay(carbsG)} g</dd>
        <dt>Fat</dt>
        <dd>{roundForDisplay(fatG)} g</dd>
      </dl>
      <form class="stack" onSubmit={handleSubmit}>
        <TextField
          label="Servings"
          type="number"
          inputMode="decimal"
          step="any"
          value={servingsText}
          onInput={(event) => setServingsText(event.currentTarget.value)}
          error={servingsValid ? undefined : 'Servings must be a positive number.'}
        />
        <Select
          label="Meal type"
          value={mealType}
          onChange={(event) => {
            const { value } = event.currentTarget
            if (isMealType(value)) setMealType(value)
          }}
        >
          {nutrition.MEAL_TYPES.map((type) => (
            <option value={type}>{mealTypeLabel(type)}</option>
          ))}
        </Select>
        <TextField
          label="Eaten at"
          type="datetime-local"
          value={eatenText}
          onInput={(event) => setEatenText(event.currentTarget.value)}
        />
        {error !== null && <p role="alert">{error}</p>}
        <Button type="submit" variant="filled" disabled={!canSave || busy}>
          Save
        </Button>
      </form>
      <Button variant="text" destructive disabled={busy} onClick={handleDelete}>
        Delete
      </Button>
    </main>
  )
}
