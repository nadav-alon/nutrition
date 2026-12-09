import { useEffect, useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import type { SettingsPort, WaterSizes } from '../settings/settings-port.ts'
import type { Targets, TargetsPort } from './targets-port.ts'
import { GoogleHealthSwitch } from './GoogleHealthSwitch.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { useLeaveGuard } from '../use-leave-guard.tsx'
import { StatusScreen } from '../StatusScreen.tsx'
import { MACROS } from '../macros.ts'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { nutrition } from 'data-platform'

/** A Target the form edits: each is a key of `Targets`. */
type TargetKey = keyof Targets

interface TargetField {
  readonly key: TargetKey
  readonly fieldLabel: string
  /** Brands a plain number as this Target's value. */
  readonly fromNumber: (value: number) => unknown
}

/** The form's fields, in order: the macros, then the daily hydration Target in ml. */
const FIELDS: readonly TargetField[] = [
  ...MACROS,
  { key: 'hydrationMl', fieldLabel: 'Hydration (ml)', fromNumber: nutrition.milliliters },
]

/** A glass or bottle size the form edits, kept in Nutrition Settings rather than with the Targets. */
type SizeKey = keyof WaterSizes

interface SizeField {
  readonly key: SizeKey
  readonly fieldLabel: string
}

/** The size fields, in order, shown under the Targets once the Member's sizes have loaded. */
const SIZE_FIELDS: readonly SizeField[] = [
  { key: 'glassMl', fieldLabel: 'Glass (ml)' },
  { key: 'bottleMl', fieldLabel: 'Bottle (ml)' },
]

type FieldKey = TargetKey | SizeKey
type Draft = Record<FieldKey, string>
type Errors = Partial<Record<FieldKey, string>>
/** Fields whose input holds text the number field could not parse, which it reports as empty. */
type BadInput = Partial<Record<FieldKey, true>>

const blankDraft: Draft = { kcal: '', proteinG: '', carbsG: '', fatG: '', hydrationMl: '', glassMl: '', bottleMl: '' }
const sizeRequired = 'Enter a size in ml.'

const notANumber = 'Enter a number, or leave it empty for no Target.'

/** The message for each field holding something other than empty or a number above zero. */
function validate(draft: Draft, badInput: BadInput, sizesLoaded: boolean): Errors {
  const errors: Errors = {}
  for (const { key } of FIELDS) {
    if (badInput[key] === true) {
      errors[key] = notANumber
      continue
    }
    const text = draft[key].trim()
    if (text === '') continue
    const value = Number(text)
    if (!Number.isFinite(value)) errors[key] = notANumber
    else if (value <= 0) errors[key] = 'Must be above zero. Leave it empty for no Target.'
  }
  if (!sizesLoaded) return errors
  for (const { key } of SIZE_FIELDS) {
    const text = draft[key].trim()
    const value = Number(text)
    if (badInput[key] === true || text === '' || !Number.isFinite(value) || value <= 0) errors[key] = sizeRequired
  }
  return errors
}

/** The Targets a validated draft stands for: an empty field is left out, so it is unset. */
function toTargets(draft: Draft): Targets {
  const targets: Targets = {}
  for (const { key, fromNumber } of FIELDS) {
    const text = draft[key].trim()
    if (text !== '') (targets as Record<TargetKey, unknown>)[key] = fromNumber(Number(text))
  }
  return targets
}

/** The sizes a validated draft stands for. */
function toSizes(draft: Draft): WaterSizes {
  return { glassMl: nutrition.milliliters(Number(draft.glassMl)), bottleMl: nutrition.milliliters(Number(draft.bottleMl)) }
}

export type TargetsScreenProps = {
  targets: TargetsPort
  /** Where the glass and bottle sizes are edited with the form, and the Push to Google Health switch is read and written at once, apart from it. */
  settings: SettingsPort
}

/**
 * Sets the Member's daily Targets; a field left empty means no Target for that macro. Also hosts the
 * Push to Google Health switch.
 */
export function TargetsScreen({ targets: port, settings }: TargetsScreenProps) {
  const [draft, setDraft] = useState<Draft>(blankDraft)
  /** The fields as last loaded or saved, which unsaved changes are measured against. */
  const [saved, setSaved] = useState<Draft>(blankDraft)
  const [targetsLoaded, setTargetsLoaded] = useState(false)
  const [sizesLoaded, setSizesLoaded] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [badInput, setBadInput] = useState<BadInput>({})
  const [saving, setSaving] = useState(false)
  const [portError, setPortError] = useState<string | null>(null)

  const allFields: readonly { key: FieldKey }[] = [...FIELDS, ...SIZE_FIELDS]
  const hasBadInput = allFields.some(({ key }) => badInput[key] === true)
  const dirty = hasBadInput || allFields.some(({ key }) => draft[key] !== saved[key])
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const sizesLoadedRef = useRef(false)
  sizesLoadedRef.current = sizesLoaded

  useEffect(() => {
    return port.subscribe(
      (targets) => {
        setPortError(null)
        // Unsaved edits win over a change made elsewhere; a form with none follows the port.
        if (dirtyRef.current) return
        const loaded = Object.fromEntries(FIELDS.map(({ key }) => [key, targets?.[key] === undefined ? '' : String(targets[key])]))
        setDraft((previous) => ({ ...previous, ...loaded }))
        setSaved((previous) => ({ ...previous, ...loaded }))
        setTargetsLoaded(true)
      },
      (error) => setPortError(error.message),
    )
  }, [port])

  useEffect(() => {
    return settings.watchWaterSizes(
      (sizes) => {
        setPortError(null)
        // Unsaved edits win, but the first report always lands: the fields wait for it.
        if (dirtyRef.current && sizesLoadedRef.current) return
        const loaded = { glassMl: String(sizes.glassMl), bottleMl: String(sizes.bottleMl) }
        setDraft((previous) => ({ ...previous, ...loaded }))
        setSaved((previous) => ({ ...previous, ...loaded }))
        setSizesLoaded(true)
      },
      (error) => setPortError(error.message),
    )
  }, [settings])

  useLeaveGuard(dirty)

  if (!targetsLoaded) {
    return portError !== null ? (
      <StatusScreen alert>
        {portError}
      </StatusScreen>
    ) : (
      <StatusScreen>
        <p>Loading…</p>
      </StatusScreen>
    )
  }
  const current = draft

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const found = validate(current, badInput, sizesLoaded)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setSaveError(null)
    setSaving(true)
    try {
      await port.write(toTargets(current))
      if (sizesLoaded && SIZE_FIELDS.some(({ key }) => current[key] !== saved[key])) await settings.setWaterSizes(toSizes(current))
      setSaved(current)
      showSnackbar({ text: 'Targets saved' })
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save your Targets.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main class="screen targets">
      <form class="stack" noValidate onSubmit={handleSubmit}>
        {[...FIELDS, ...(sizesLoaded ? SIZE_FIELDS : [])].map(({ key, fieldLabel }) => (
          <TextField
            key={key}
            label={fieldLabel}
            type="number"
            inputMode="decimal"
            value={draft[key]}
            error={errors[key]}
            onInput={(event) => {
              const { value, validity } = event.currentTarget
              setBadInput((previous) => {
                const next = { ...previous }
                if (value === '' && validity.badInput) next[key] = true
                else delete next[key]
                return next
              })
              setDraft({ ...current, [key]: value })
            }}
          />
        ))}
        {saveError !== null && <p role="alert">{saveError}</p>}
        {portError !== null && <p role="alert">{portError}</p>}
        <Button type="submit" variant="filled" disabled={saving || !dirty}>
          Save
        </Button>
      </form>
      <GoogleHealthSwitch settings={settings} />
    </main>
  )
}
