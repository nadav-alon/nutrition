import { useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Button } from 'household-ui/ui/Button.tsx'
import { BackArrow } from '../BackArrow.tsx'
import { NutritionGrid } from '../NutritionGrid.tsx'
import { dayOf } from '../day.ts'
import { errorMessage } from '../error-message.ts'
import { useConfirmFields } from '../log-screen/confirm-fields.tsx'
import type { LogEntry, LogEntryEdit, LogStore } from './log-store.ts'
import { toLocalInput } from './local-datetime.ts'
import { useLeaveGuard } from './use-leave-guard.ts'

export interface LogEntryScreenProps {
  store: LogStore
  entry: LogEntry
  /** Called when the screen is done with the entry (after a delete) or the Member leaves it: back to the Day. */
  onDone: () => void
}

/** One logged entry: its snapshot name and totals read-only, with servings, Meal Type and eaten time editable. */
export function LogEntryScreen({ store, entry, onDone }: LogEntryScreenProps) {
  const initialEatenText = toLocalInput(entry.eatenAt)
  const { values, dirty, fields } = useConfirmFields(dayOf(entry.eatenAt), new Date(), {
    servings: String(entry.servings),
    eatenText: initialEatenText,
    mealType: entry.mealType,
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Set synchronously, so a second submit in the same tick sees it before `busy` has rendered.
  const inFlight = useRef(false)

  // The eaten time is only written when its minute changed, so an untouched entry keeps its seconds.
  const edit: LogEntryEdit = values
    ? {
        ...(values.servings !== entry.servings && { servings: values.servings }),
        ...(values.mealType !== entry.mealType && { mealType: values.mealType }),
        ...(toLocalInput(values.eatenAt) !== initialEatenText && { eatenAt: values.eatenAt }),
      }
    : {}
  const canSave = values !== undefined && Object.keys(edit).length > 0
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
    await runExclusive(() => store.update(entry, edit), 'Could not save.')
  }

  async function handleDelete() {
    if (inFlight.current || !confirm(`Delete "${entry.name}"?`)) return
    await runExclusive(() => store.softDelete(entry.id), 'Could not delete.')
  }

  return (
    <main class="screen log-entry">
      <BackArrow onClick={() => confirmLeave() && onDone()} />
      <h2 class="screen-headline">{entry.name}</h2>
      <NutritionGrid nutrition={entry.nutrition} />
      <form class="stack" onSubmit={handleSubmit}>
        {fields}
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
