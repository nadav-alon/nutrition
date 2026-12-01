import { useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Button } from 'household-ui/ui/Button.tsx'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { BackArrow } from '../BackArrow.tsx'
import { NutritionGrid } from '../NutritionGrid.tsx'
import { estimatedMark } from '../foods/EstimatedMark.tsx'
import { errorMessage } from '../error-message.ts'
import { useConfirmFields, type ConfirmInitial, type ConfirmValues } from '../log-screen/confirm-fields.tsx'
import type { LogEntry, LogEntryEdit, LogStore } from './log-store.ts'
import { toLocalInput } from './local-datetime.ts'
import { useLeaveGuard } from '../use-leave-guard.tsx'

export interface LogEntryScreenProps {
  store: LogStore
  entry: LogEntry
  /** Called when the screen is done with the entry (after a delete) or the Member leaves it: back to the Day. */
  onDone: () => void
  /** Called just before `onDone` when the entry was saved or deleted, not when the Member went back. */
  onSaved?: () => void
}

/** Where the confirm fields start for an entry: the three editable fields, as the form shows them. */
function confirmInitialOf(entry: LogEntry): ConfirmInitial {
  return { servingsText: String(entry.servings), eatenText: toLocalInput(entry.eatenAt), mealType: entry.mealType }
}

/** What changed between the entry and the confirmed values; the eaten time only when its minute changed, so an untouched entry keeps its seconds. */
function editOf(values: ConfirmValues, entry: LogEntry): LogEntryEdit {
  return {
    ...(values.servings !== entry.servings && { servings: values.servings }),
    ...(values.mealType !== entry.mealType && { mealType: values.mealType }),
    ...(toLocalInput(values.eatenAt) !== toLocalInput(entry.eatenAt) && { eatenAt: values.eatenAt }),
  }
}

/** One logged entry: its snapshot name and totals read-only, with servings, Meal Type and eaten time editable. */
export function LogEntryScreen({ store, entry, onDone, onSaved }: LogEntryScreenProps) {
  const { values, dirty, fields } = useConfirmFields(confirmInitialOf(entry))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Set synchronously, so a second submit in the same tick sees it before `busy` has rendered.
  const inFlight = useRef(false)

  const edit: LogEntryEdit = values ? editOf(values, entry) : {}
  const canSave = values !== undefined && Object.keys(edit).length > 0
  const { leave, discardDialog } = useLeaveGuard(dirty)

  /** Runs one action at a time: owns both in-flight flags, and re-opens the screen if the action fails. */
  async function runExclusive(action: () => Promise<void>, fallbackMessage: string) {
    inFlight.current = true
    setBusy(true)
    try {
      await action()
      onSaved?.()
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
    if (inFlight.current) return
    await runExclusive(async () => {
      await store.softDelete(entry.id)
      showSnackbar({
        text: `Deleted ${entry.name}`,
        action: {
          label: 'Undo',
          // The snackbar outlives this screen, so an undo failure is reported on the snackbar, not in screen state.
          onAction: () => void store.restore(entry.id).catch((err: unknown) => showSnackbar({ text: errorMessage(err, 'Could not undo.') })),
        },
      })
    }, 'Could not delete.')
  }

  return (
    <main class="screen log-entry">
      <BackArrow onClick={() => leave(onDone)} />
      <div class="headline-row">
        <h2 class="screen-headline">{entry.name}</h2>
        {estimatedMark(entry.estimated)}
      </div>
      <NutritionGrid nutrition={entry.nutrition} />
      <form class="stack" onSubmit={handleSubmit}>
        {fields}
        {error !== null && <p role="alert">{error}</p>}
        <Button type="submit" variant="filled" disabled={!canSave || busy}>
          Save
        </Button>
      </form>
      <div class="log-entry-delete">
        <Button variant="text" destructive disabled={busy} onClick={handleDelete}>
          Delete
        </Button>
      </div>
      {discardDialog}
    </main>
  )
}
