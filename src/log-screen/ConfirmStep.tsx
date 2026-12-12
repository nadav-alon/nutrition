import { useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Button } from 'household-ui/ui/Button.tsx'
import { BackArrow } from '../BackArrow.tsx'
import { NutritionGrid } from '../NutritionGrid.tsx'
import { errorMessage } from '../error-message.ts'
import { rescaleNutrition } from '../log/rescale.ts'
import { servings as toServings } from '../log/servings.ts'
import { newEntryInitial, useConfirmFields } from './confirm-fields.tsx'
import { logPicked, showLoggedWithUndo, type LogStepProps, type Picked } from './log-picked.ts'

export type { Picked }

export type ConfirmStepProps = LogStepProps & { picked: Picked }


/** Confirms a picked Food or Recent: servings, Meal Type and eaten time, then logs it. */
export function ConfirmStep({ log, picked, day, now, onSaved, onBack }: ConfirmStepProps) {
  const { values, servings, fields } = useConfirmFields(newEntryInitial(day, now))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const eaten = servings && rescaleNutrition(picked.perServing, toServings(1), servings)

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!values || saving) return
    setSaving(true)
    setError(null)
    try {
      showLoggedWithUndo(log, picked, values, await logPicked(log, picked, values))
      onSaved()
    } catch (err) {
      setError(errorMessage(err, 'Could not save.'))
      setSaving(false)
    }
  }

  return (
    <main class="screen log-confirm">
      <BackArrow onClick={onBack} />
      <h2 class="screen-headline">{picked.name}</h2>
      {picked.servingLabel !== undefined && <p>1 serving: {picked.servingLabel}</p>}
      {eaten !== undefined && <NutritionGrid nutrition={eaten} label="Nutrition for these Servings" />}
      <form class="stack" onSubmit={handleSubmit}>
        {fields}
        {error !== null && <p role="alert">{error}</p>}
        <Button type="submit" variant="filled" disabled={!values || saving}>
          Save
        </Button>
      </form>
    </main>
  )
}
