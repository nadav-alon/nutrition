import { useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { core, nutrition } from 'data-platform'
import { Button } from 'household-ui/ui/Button.tsx'
import { Checkbox } from 'household-ui/ui/Checkbox.tsx'
import { Select } from 'household-ui/ui/Select.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { BackArrow } from '../BackArrow.tsx'
import { errorMessage } from '../error-message.ts'
import { showDeletedWithUndo } from '../show-deleted-with-undo.ts'
import { useLeaveGuard } from '../use-leave-guard.tsx'
import { MACRO_ERROR, NAME_ERROR } from '../food-field-errors.ts'
import { MACROS, type MacroKey } from '../macros.ts'
import { parseMlPerServing } from '../ml-per-serving.ts'
import type { FoodChanges, FoodFields, FoodItem, Foods, SavedFood } from '../foods/foods.ts'

type Errors = Partial<Record<'name' | 'mlPerServing' | MacroKey, string>>
/** Macro and ml per Serving fields whose input holds text the number field could not parse, which it reports as empty. */
type BadInput = Partial<Record<'mlPerServing' | MacroKey, true>>

/** What the form's fields hold, as the text typed into them. */
interface Draft {
  name: string
  place: string
  servingLabel: string
  macros: Record<MacroKey, string>
  /** The volume per Serving, or empty when the Food is not a Drink. */
  mlPerServing: string
  estimated: boolean
  /** The id of the linked Item, or empty for none. */
  itemId: string
}

/** The changes that make a Food read as `fields`: a place, serving label or volume left out is cleared. */
function toChanges({ place, servingLabel, mlPerServing, itemId, ...rest }: FoodFields): FoodChanges {
  return { ...rest, place: place ?? null, servingLabel: servingLabel ?? null, mlPerServing: mlPerServing ?? null, itemId: itemId ?? null }
}

export interface FoodFormProps {
  foods: Foods
  /** The Food being edited; without one the form adds a new Food. */
  food?: SavedFood
  /** The live Items this Food may be linked to: those no other Food has. The Food's own Item is offered even when it is missing from here. */
  items: readonly FoodItem[]
  /** Called when the form is done: after a save or delete, or when the Member backs out, which with unsaved changes needs their agreement to discard them. */
  onDone: () => void
}

/** The form for a Food's fields: name, place, serving label, per-Serving Nutrition, its volume per Serving if it is a Drink, and whether it is Estimated, and the Item it is made from. */
export function FoodForm({ foods, food, items, onDone }: FoodFormProps) {
  /** The fields as loaded, which unsaved changes are measured against. */
  const initial: Draft = {
    name: food?.name ?? '',
    place: food?.place ?? '',
    servingLabel: food?.servingLabel ?? '',
    macros: Object.fromEntries(MACROS.map(({ key }) => [key, food === undefined ? '' : String(food.perServing[key])])) as Record<MacroKey, string>,
    mlPerServing: food?.mlPerServing === undefined ? '' : String(food.mlPerServing),
    estimated: food?.estimated ?? false,
    itemId: food?.itemId ?? '',
  }
  const itemOptions = food?.itemId === undefined || items.some((item) => item.id === food.itemId) ? items : [{ id: food.itemId, name: 'Unavailable item' }, ...items]
  const [draft, setDraft] = useState<Draft>(initial)
  const [badInput, setBadInput] = useState<BadInput>({})
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const dirty = Object.keys(badInput).length > 0 || JSON.stringify(draft) !== JSON.stringify(initial)
  const { leave, discardDialog } = useLeaveGuard(dirty, { guardsRouter: true })

  /** The message for each field that cannot be saved, or the Food the fields stand for when all can. */
  function parse(): { errors: Errors } | { fields: FoodFields } {
    const found: Errors = {}
    if (draft.name.trim() === '') found.name = NAME_ERROR
    for (const { key } of MACROS) {
      const text = draft.macros[key].trim()
      const value = Number(text)
      if (badInput[key] === true || text === '' || !Number.isFinite(value) || value < 0) found[key] = MACRO_ERROR
    }
    const ml = parseMlPerServing(draft.mlPerServing, badInput.mlPerServing === true)
    if ('error' in ml) found.mlPerServing = ml.error
    if (Object.keys(found).length > 0) return { errors: found }
    const { place, servingLabel } = draft
    return {
      fields: {
        name: draft.name.trim(),
        ...(place.trim() !== '' && { place: place.trim() }),
        ...(servingLabel.trim() !== '' && { servingLabel: servingLabel.trim() }),
        // Every macro passed validation above, so each converts.
        perServing: Object.fromEntries(MACROS.map(({ key, fromNumber }) => [key, fromNumber(Number(draft.macros[key]))])) as unknown as nutrition.Nutrition,
        ...('ml' in ml && ml.ml !== undefined && { mlPerServing: ml.ml }),
        estimated: draft.estimated,
        ...(draft.itemId !== '' && { itemId: core.itemId(draft.itemId) }),
      },
    }
  }

  async function handleDelete() {
    if (saving || food === undefined) return
    setSaveError(null)
    setSaving(true)
    try {
      await foods.softDelete(food.id)
      const { id, name } = food
      showDeletedWithUndo(name, () => foods.restore(id))
      onDone()
    } catch (error) {
      setSaveError(errorMessage(error, 'Could not delete.'))
      setSaving(false)
    }
  }

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const parsed = parse()
    if ('errors' in parsed) {
      setErrors(parsed.errors)
      return
    }
    setErrors({})
    setSaveError(null)
    setSaving(true)
    try {
      if (food === undefined) await foods.add(parsed.fields)
      else await foods.edit(food.id, toChanges(parsed.fields))
      onDone()
    } catch (error) {
      setSaveError(errorMessage(error, 'Could not save.'))
      setSaving(false)
    }
  }

  return (
    <main class="screen food-form">
      <BackArrow onClick={() => leave(onDone)} />
      <form class="stack" noValidate onSubmit={handleSubmit}>
        <TextField label="Name" value={draft.name} error={errors.name} onInput={(event) => setDraft({ ...draft, name: event.currentTarget.value })} />
        <TextField label="Place (optional)" value={draft.place} onInput={(event) => setDraft({ ...draft, place: event.currentTarget.value })} />
        <TextField label="Serving label (optional)" value={draft.servingLabel} onInput={(event) => setDraft({ ...draft, servingLabel: event.currentTarget.value })} />
        <h2 class="ui-section-heading">Per serving</h2>
        {MACROS.map(({ key, fieldLabel }) => (
          <TextField
            key={key}
            label={fieldLabel}
            type="number"
            inputMode="decimal"
            step="any"
            value={draft.macros[key]}
            error={errors[key]}
            onInput={(event) => {
              const { value, validity } = event.currentTarget
              setBadInput((previous) => {
                const next = { ...previous }
                if (value === '' && validity.badInput) next[key] = true
                else delete next[key]
                return next
              })
              setDraft({ ...draft, macros: { ...draft.macros, [key]: value } })
            }}
          />
        ))}
        <TextField
          label="ml per Serving (optional)"
          type="number"
          inputMode="decimal"
          step="any"
          value={draft.mlPerServing}
          error={errors.mlPerServing}
          onInput={(event) => {
            const { value, validity } = event.currentTarget
            setBadInput((previous) => {
              const next = { ...previous }
              if (value === '' && validity.badInput) next.mlPerServing = true
              else delete next.mlPerServing
              return next
            })
            setDraft({ ...draft, mlPerServing: value })
          }}
        />
        <Select label="Item" value={draft.itemId} onChange={(event) => setDraft({ ...draft, itemId: event.currentTarget.value })}>
          <option value="">None</option>
          {itemOptions.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
        <Checkbox label="Estimated" checked={draft.estimated} onChange={(event) => setDraft({ ...draft, estimated: event.currentTarget.checked })} />
        {saveError !== null && <p role="alert">{saveError}</p>}
        <Button type="submit" variant="filled" disabled={saving}>
          Save
        </Button>
      </form>
      {food !== undefined && (
        <div class="destructive-action">
          <Button variant="text" destructive disabled={saving} onClick={handleDelete}>
            Delete
          </Button>
        </div>
      )}
      {discardDialog}
    </main>
  )
}
