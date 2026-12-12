import { useEffect, useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { type core, nutrition } from 'data-platform'
import { Button } from 'household-ui/ui/Button.tsx'
import { Checkbox } from 'household-ui/ui/Checkbox.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import type { EstimateLink } from '../estimate-link.ts'
import { BackArrow } from '../BackArrow.tsx'
import { errorMessage } from '../error-message.ts'
import { findSameFood, type FoodFields, type Foods, type SavedFood } from '../foods/foods.ts'
import { MACRO_ERROR, NAME_ERROR } from '../food-field-errors.ts'
import { MACROS, type MacroKey } from '../macros.ts'
import { parseMlPerServing } from '../ml-per-serving.ts'
import type { ProductLookup } from '../open-food-facts/open-food-facts.ts'
import { useLeaveGuard } from '../use-leave-guard.tsx'
import { newEntryInitial, useConfirmFields } from './confirm-fields.tsx'
import { logPicked, showLoggedWithUndo, type LogStepProps, type Picked } from './log-picked.ts'

type MacroText = Record<MacroKey, string>

/** The message for a macro's text, or undefined when it is a number of zero or more. */
function macroError(text: string): string | undefined {
  if (text.trim() === '') return MACRO_ERROR
  const value = Number(text)
  if (!Number.isFinite(value) || value < 0) return MACRO_ERROR
  return undefined
}

/** The per-Serving Nutrition the macro texts hold; only call it once every text is valid. */
function toNutrition(text: MacroText): nutrition.Nutrition {
  return {
    kcal: nutrition.kcal(Number(text.kcal)),
    proteinG: nutrition.grams(Number(text.proteinG)),
    carbsG: nutrition.grams(Number(text.carbsG)),
    fatG: nutrition.grams(Number(text.fatG)),
  }
}

/** The Household's Foods as they are now. */
function currentFoods(foods: Foods): Promise<readonly SavedFood[]> {
  return new Promise((resolve, reject) => {
    let stop: (() => void) | undefined
    let settled = false
    const settle = () => {
      settled = true
      stop?.()
    }
    stop = foods.watch(
      (list) => {
        if (settled) return
        settle()
        resolve(list)
      },
      (error) => {
        if (settled) return
        settle()
        reject(error)
      },
    )
    // A listener that fired before `stop` was assigned could not stop itself.
    if (settled) stop()
  })
}

export type QuickEntryFormProps = LogStepProps & {
  foods: Foods
  /** An estimate to start the form from; "Save as Food" then starts ticked, and saving logs against a Food of the same name and place rather than adding a duplicate. */
  estimate?: EstimateLink
  /** A name to start the form with when there is no estimate to take it from. */
  initialName?: string
  /** The Catalogue Item the Food being made is linked to; the form then starts with "Save as Food" ticked. */
  itemId?: core.ItemId
  /** The Item's barcode; with `lookUpProduct`, the form is prefilled from what the barcode's product is known to be. */
  barcode?: core.Barcode
  lookUpProduct?: ProductLookup
}

/**
 * A name and per-Serving Nutrition typed once, with the confirm fields, logged as a Quick Entry; or,
 * with "Save as Food", saved as a Food first and logged as an entry of that Food.
 */
export function QuickEntryForm({ log, foods, day, now, estimate, initialName, itemId, barcode, lookUpProduct, onSaved, onBack }: QuickEntryFormProps) {
  const { values, dirty: confirmDirty, fields } = useConfirmFields(newEntryInitial(day, now, estimate?.servings))
  const [name, setName] = useState(estimate?.name ?? initialName ?? '')
  const [macroText, setMacroText] = useState<MacroText>({
    kcal: estimate?.kcal ?? '',
    proteinG: estimate?.proteinG ?? '',
    carbsG: estimate?.carbsG ?? '',
    fatG: estimate?.fatG ?? '',
  })
  const [saveAsFood, setSaveAsFood] = useState(estimate !== undefined || itemId !== undefined)
  const [place, setPlace] = useState(estimate?.place ?? '')
  const [servingLabel, setServingLabel] = useState('')
  const [mlText, setMlText] = useState('')
  /** Whether the ml field holds text the number input could not parse, which it reports as empty. */
  const [mlBadInput, setMlBadInput] = useState(false)
  const [estimated, setEstimated] = useState(estimate?.estimated ?? false)
  /** The Food created by a save whose logging then failed, with the fields it was saved with, so a retry brings it up to date rather than saving a second one. */
  const createdFood = useRef<{ id: nutrition.FoodId; fields: FoodFields } | null>(null)
  /** The fields the Member has typed in, whose messages show; the rest stay quiet until they do. */
  const [touched, setTouched] = useState<ReadonlySet<'name' | MacroKey>>(new Set())
  /** Whether Save has been tapped, after which every field's message shows. */
  const [saveTapped, setSaveTapped] = useState(false)
  const touch = (field: 'name' | MacroKey) => setTouched((previous) => new Set(previous).add(field))
  /** Whether a field's message shows: every one does once Save is tapped, before that only those the Member has touched. */
  const shows = (field: 'name' | MacroKey) => saveTapped || touched.has(field)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** What became of the barcode lookup: still asking, prefilled, or why the fields were left for typing. */
  const [lookup, setLookup] = useState<'none' | 'asking' | 'found' | 'unknown' | 'failed'>(barcode !== undefined && lookUpProduct !== undefined ? 'asking' : 'none')
  const startName = useRef(name)
  /** Whether the Member has ticked or unticked Estimated, after which a late answer leaves it alone. */
  const estimatedTouched = useRef(false)

  useEffect(() => {
    if (barcode === undefined || lookUpProduct === undefined) return
    let current = true
    lookUpProduct(barcode).then(
      (product) => {
        if (!current) return
        if (product === undefined) return setLookup('unknown')
        // A prefill the Member did not type is not unsaved input: the form it makes is the new starting point.
        rebaseOnPrefill.current = latestSnapshot.current === initialSnapshot.current
        // The Member's own typing wins over what arrives late: only a field still as it started is filled.
        setName((typed) => (typed === startName.current ? product.name : typed))
        setMacroText((typed) => Object.fromEntries(MACROS.map(({ key }) => [key, typed[key] === '' ? product.perServing[key] : typed[key]])) as MacroText)
        setServingLabel((typed) => (typed === '' ? (product.servingLabel ?? '') : typed))
        if (!estimatedTouched.current) setEstimated(true)
        setLookup('found')
      },
      () => current && setLookup('failed'),
    )
    return () => {
      current = false
    }
  }, [barcode, lookUpProduct])

  const formSnapshot = JSON.stringify([name, macroText, saveAsFood, place, servingLabel, mlText, mlBadInput, estimated])
  const latestSnapshot = useRef(formSnapshot)
  latestSnapshot.current = formSnapshot
  /** The form as it started, or as an untouched form was left by a late prefill; unsaved input is whatever differs from it. */
  const initialSnapshot = useRef(formSnapshot)
  /** Set when a late prefill landed on a form the Member had not touched. */
  const rebaseOnPrefill = useRef(false)
  // Taken in the render the prefill lands in, so the guard never sees the prefilled form against the old start.
  if (lookup === 'found' && rebaseOnPrefill.current) {
    rebaseOnPrefill.current = false
    initialSnapshot.current = formSnapshot
  }
  const { leave, discardDialog } = useLeaveGuard(confirmDirty || formSnapshot !== initialSnapshot.current, { guardsRouter: true })

  const trimmedName = name.trim()
  const nameError = trimmedName === '' ? NAME_ERROR : undefined
  const macroErrors: Record<MacroKey, string | undefined> = {
    kcal: macroError(macroText.kcal),
    proteinG: macroError(macroText.proteinG),
    carbsG: macroError(macroText.carbsG),
    fatG: macroError(macroText.fatG),
  }
  const ml = parseMlPerServing(mlText, mlBadInput)
  const mlError = 'error' in ml ? ml.error : undefined
  const valid = values !== undefined && mlError === undefined && nameError === undefined && MACROS.every(({ key }) => macroErrors[key] === undefined)

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if (!valid) {
      setSaveTapped(true)
      return
    }
    const perServing = toNutrition(macroText)
    setSaving(true)
    setError(null)
    try {
      const mlPerServing = 'ml' in ml ? ml.ml : undefined
      const drink = mlPerServing === undefined ? {} : { mlPerServing }
      let picked: Picked = { name: trimmedName, source: { kind: 'quick' }, perServing, ...drink, ...(estimated && { estimated: true as const }) }
      if (saveAsFood) {
        const foodFields: FoodFields = {
          name: trimmedName,
          ...(place.trim() !== '' && { place: place.trim() }),
          ...(servingLabel.trim() !== '' && { servingLabel: servingLabel.trim() }),
          perServing,
          ...drink,
          estimated,
          ...(itemId !== undefined && { itemId }),
        }
        const created = createdFood.current
        const reusesExisting = estimate !== undefined
        const found = reusesExisting ? findSameFood(await currentFoods(foods), foodFields) : undefined
        // The Food this form's own earlier attempt created is not "an existing Food" to reuse.
        const existing = found !== undefined && found.id !== created?.id ? found : undefined
        let foodId: nutrition.FoodId
        if (existing !== undefined) {
          foodId = existing.id
          if (created !== null) {
            // A first attempt saved a Food that the Member has since edited into a match for an existing one: drop it, so no duplicate is left.
            await foods.softDelete(created.id)
            createdFood.current = null
          }
          // Logged as picking that Food would: with its own Nutrition, label and Estimated mark.
          picked = {
            name: existing.name,
            source: { kind: 'food', foodId },
            perServing: existing.perServing,
            servingLabel: existing.servingLabel,
            // A Food with no volume of its own takes the one typed here, so the entry is still a Drink.
            ...((existing.mlPerServing ?? mlPerServing) !== undefined && { mlPerServing: existing.mlPerServing ?? mlPerServing }),
            ...(existing.estimated && { estimated: true as const }),
          }
        } else if (created === null) {
          foodId = await foods.add(foodFields)
          createdFood.current = { id: foodId, fields: foodFields }
        } else {
          foodId = created.id
          const { itemId: _linked, ...editable } = foodFields
          if (JSON.stringify(created.fields) !== JSON.stringify(foodFields)) {
            await foods.edit(foodId, {
              ...editable,
              place: foodFields.place ?? null,
              servingLabel: foodFields.servingLabel ?? null,
              mlPerServing: foodFields.mlPerServing ?? null,
            })
            createdFood.current = { id: foodId, fields: foodFields }
          }
        }
        if (existing === undefined) picked = { name: trimmedName, source: { kind: 'food', foodId }, perServing, ...drink, ...(estimated && { estimated: true as const }) }
      } else if (createdFood.current !== null) {
        // A first attempt saved a Food that the Member has since opted out of: drop it, so it is not left behind unlogged.
        await foods.softDelete(createdFood.current.id)
        createdFood.current = null
      }
      showLoggedWithUndo(log, picked, values, await logPicked(log, picked, values))
      onSaved()
    } catch (err) {
      setError(errorMessage(err, 'Could not save.'))
      setSaving(false)
    }
  }

  return (
    <main class="screen log-quick">
      <BackArrow onClick={() => leave(onBack)} />
      <h2 class="screen-headline">Quick entry</h2>
      <form class="stack" onSubmit={handleSubmit}>
        <TextField
          label="Name"
          value={name}
          onInput={(event) => {
            touch('name')
            setName(event.currentTarget.value)
          }}
          error={shows('name') ? nameError : undefined}
        />
        {MACROS.map(({ key, fieldLabel }) => (
          <TextField
            key={key}
            label={fieldLabel}
            type="number"
            inputMode="decimal"
            step="any"
            value={macroText[key]}
            onInput={(event) => {
              touch(key)
              setMacroText({ ...macroText, [key]: event.currentTarget.value })
            }}
            error={shows(key) ? macroErrors[key] : undefined}
          />
        ))}
        <TextField
          label="ml per Serving (optional)"
          type="number"
          inputMode="decimal"
          step="any"
          value={mlText}
          onInput={(event) => {
            const { value, validity } = event.currentTarget
            setMlBadInput(value === '' && validity.badInput)
            setMlText(value)
          }}
          error={saveTapped ? mlError : undefined}
        />
        {lookup === 'found' && <p role="status">Prefilled from Open Food Facts for one serving. Check it against the label, and untick Estimated once you have.</p>}
        {lookup === 'unknown' && <p role="status">Open Food Facts does not know this barcode.</p>}
        {lookup === 'failed' && <p role="status">Could not reach Open Food Facts.</p>}
        <Checkbox label="Save as Food" checked={saveAsFood} disabled={itemId !== undefined} onChange={(event) => setSaveAsFood(event.currentTarget.checked)} />
        {saveAsFood && (
          <>
            <TextField label="Place (optional)" value={place} onInput={(event) => setPlace(event.currentTarget.value)} />
            <TextField
              label="Serving label (optional)"
              value={servingLabel}
              onInput={(event) => setServingLabel(event.currentTarget.value)}
            />
          </>
        )}
        <Checkbox label="Estimated" checked={estimated} onChange={(event) => {
            estimatedTouched.current = true
            setEstimated(event.currentTarget.checked)
          }} />
        {fields}
        {error !== null && <p role="alert">{error}</p>}
        <Button type="submit" variant="filled" disabled={saving}>
          Save
        </Button>
      </form>
      {discardDialog}
    </main>
  )
}
