import { useEffect, useId, useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import type { SettingsPort, WaterSizes } from '../settings/settings-port.ts'
import type { Targets, TargetsPort } from './targets-port.ts'
import { GoogleHealthSwitch } from './GoogleHealthSwitch.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { useLeaveGuard } from '../use-leave-guard.tsx'
import { StatusScreen } from '../StatusScreen.tsx'
import { MACROS } from '../macros.ts'
import { SectionHeading } from 'household-ui/ui/SectionHeading.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { nutrition } from 'data-platform'

/** A Target the form edits: each is a key of `Targets`. */
type TargetKey = keyof Targets

/** Brands a plain number as each Target's value, so a wrong constructor for a key does not compile. */
const BRAND_TARGET: { readonly [K in TargetKey]-?: (value: number) => NonNullable<Targets[K]> } = {
  kcal: nutrition.kcal,
  proteinG: nutrition.grams,
  carbsG: nutrition.grams,
  fatG: nutrition.grams,
  hydrationMl: nutrition.milliliters,
}

interface TargetField {
  readonly key: TargetKey
  readonly fieldLabel: string
}

/** The Target fields, in order: the macros, then the daily hydration Target in ml. Every Target may be left empty, and its label says so. */
const FIELDS: readonly TargetField[] = [...MACROS, { key: 'hydrationMl', fieldLabel: 'Hydration (ml)' }].map(({ key, fieldLabel }) => ({
  key,
  fieldLabel: `${fieldLabel} (optional)`,
}))

/** A glass or bottle size the form edits, kept in Nutrition Settings rather than with the Targets. */
type SizeKey = keyof WaterSizes

interface SizeField {
  readonly key: SizeKey
  readonly fieldLabel: string
}

/** The size fields, in order, shown under the Targets. */
const SIZE_FIELDS: readonly SizeField[] = [
  { key: 'glassMl', fieldLabel: 'Glass (ml)' },
  { key: 'bottleMl', fieldLabel: 'Bottle (ml)' },
]

type FieldKey = TargetKey | SizeKey
type Draft = Record<FieldKey, string>
type Errors = Partial<Record<FieldKey, string>>
/** Fields whose input holds text the number field could not parse, which it reports as empty. */
type BadInput = Partial<Record<FieldKey, true>>

const ALL_FIELDS: readonly { readonly key: FieldKey; readonly fieldLabel: string }[] = [...FIELDS, ...SIZE_FIELDS]

const blankDraft = Object.fromEntries(ALL_FIELDS.map(({ key }) => [key, ''])) as Draft
const sizeRequired = 'Enter a size in ml.'

const notANumber = 'Enter a number, or leave it empty for no Target.'

/** What a field's text is: empty, not a number, a number at or below zero, or a number above zero. */
function parse(text: string, badInput: boolean): 'empty' | 'invalid' | 'notPositive' | 'ok' {
  if (badInput) return 'invalid'
  const trimmed = text.trim()
  if (trimmed === '') return 'empty'
  const value = Number(trimmed)
  if (!Number.isFinite(value)) return 'invalid'
  return value <= 0 ? 'notPositive' : 'ok'
}

/** The message for each field that is not acceptable: a Target may be empty, a size may not. */
function validate(draft: Draft, badInput: BadInput): Errors {
  const errors: Errors = {}
  for (const { key } of FIELDS) {
    const parsed = parse(draft[key], badInput[key] === true)
    if (parsed === 'invalid') errors[key] = notANumber
    else if (parsed === 'notPositive') errors[key] = 'Must be above zero. Leave it empty for no Target.'
  }
  for (const { key } of SIZE_FIELDS) {
    if (parse(draft[key], badInput[key] === true) !== 'ok') errors[key] = sizeRequired
  }
  return errors
}

function setTarget<K extends TargetKey>(targets: Targets, key: K, value: number) {
  targets[key] = BRAND_TARGET[key](value)
}

/** The Targets a validated draft stands for: an empty field is left out, so it is unset. */
function toTargets(draft: Draft): Targets {
  const targets: Targets = {}
  for (const { key } of FIELDS) {
    const text = draft[key].trim()
    if (text !== '') setTarget(targets, key, Number(text))
  }
  return targets
}

/** The sizes a validated draft holds that differ from `saved`, so a size the Member never touched stays unset. */
function changedSizes(draft: Draft, saved: Draft): { glassMl?: nutrition.Milliliters; bottleMl?: nutrition.Milliliters } {
  const sizes: { glassMl?: nutrition.Milliliters; bottleMl?: nutrition.Milliliters } = {}
  for (const { key } of SIZE_FIELDS) {
    if (draft[key] !== saved[key]) sizes[key] = nutrition.milliliters(Number(draft[key]))
  }
  return sizes
}

export type TargetsScreenProps = {
  targets: TargetsPort
  /** Where the glass and bottle sizes are edited with the form, and the Push to Google Health switch is read and written at once, apart from it. */
  settings: SettingsPort
}

/**
 * Sets the Member's daily Targets; a field left empty means no Target for that macro. Also edits the
 * Glass and Bottle sizes in their own Water buttons section of the same form, and hosts the Push to Google Health switch.
 */
export function TargetsScreen({ targets: port, settings }: TargetsScreenProps) {
  const waterHeadingId = useId()
  const [draft, setDraft] = useState<Draft>(blankDraft)
  /** The fields as last loaded or saved, which unsaved changes are measured against. */
  const [saved, setSaved] = useState<Draft>(blankDraft)
  const savedRef = useRef(saved)
  const [targetsLoaded, setTargetsLoaded] = useState(false)
  const [sizesLoaded, setSizesLoaded] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [badInput, setBadInput] = useState<BadInput>({})
  const badInputRef = useRef(badInput)
  badInputRef.current = badInput
  const [saving, setSaving] = useState(false)
  const [targetsError, setTargetsError] = useState<string | null>(null)
  const [sizesError, setSizesError] = useState<string | null>(null)
  const portError = targetsError ?? sizesError

  const hasBadInput = ALL_FIELDS.some(({ key }) => badInput[key] === true)
  const dirty = hasBadInput || ALL_FIELDS.some(({ key }) => draft[key] !== saved[key])

  /** Records `values` as saved. */
  function commitSaved(values: Partial<Draft>) {
    const next = { ...savedRef.current }
    for (const key of Object.keys(values) as FieldKey[]) next[key] = values[key] ?? next[key]
    savedRef.current = next
    setSaved(savedRef.current)
  }

  /** Follows a change from a port: a field the Member has not edited takes it, one they have keeps their edit. */
  function follow(loaded: Partial<Draft>) {
    const before = savedRef.current
    setDraft((previous) => {
      const next = { ...previous }
      for (const key of Object.keys(loaded) as FieldKey[]) {
        if (previous[key] === before[key] && badInputRef.current[key] !== true) next[key] = loaded[key] ?? ''
      }
      return next
    })
    commitSaved(loaded)
  }

  useEffect(() => {
    return port.subscribe(
      (targets) => {
        setTargetsError(null)
        follow(Object.fromEntries(FIELDS.map(({ key }) => [key, targets?.[key] === undefined ? '' : String(targets[key])])))
        setTargetsLoaded(true)
      },
      (error) => setTargetsError(error.message),
    )
  }, [port])

  useEffect(() => {
    return settings.watchWaterSizes(
      (sizes) => {
        setSizesError(null)
        follow({ glassMl: String(sizes.glassMl), bottleMl: String(sizes.bottleMl) })
        setSizesLoaded(true)
      },
      (error) => setSizesError(error.message),
    )
  }, [settings])

  const { discardDialog } = useLeaveGuard(dirty, { guardsRouter: true })

  if (!targetsLoaded || !sizesLoaded) {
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
    const found = validate(current, badInput)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setSaveError(null)
    setSaving(true)
    try {
      // The sizes go first, and each part is recorded as saved once it lands, so a failure in the
      // second leaves the form dirty only for what did not.
      const sizes = changedSizes(current, savedRef.current)
      if (Object.keys(sizes).length > 0) {
        await settings.setWaterSizes(sizes)
        commitSaved(Object.fromEntries(SIZE_FIELDS.map(({ key }) => [key, current[key]])))
      }
      await port.write(toTargets(current))
      commitSaved(Object.fromEntries(FIELDS.map(({ key }) => [key, current[key]])))
      showSnackbar({ text: 'Targets saved' })
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save your Targets.')
    } finally {
      setSaving(false)
    }
  }

  function renderField({ key, fieldLabel }: { readonly key: FieldKey; readonly fieldLabel: string }) {
    return (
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
    )
  }

  return (
    <main class="screen targets">
      <form class="stack" noValidate onSubmit={handleSubmit}>
        {FIELDS.map(renderField)}
        <section class="stack" aria-labelledby={waterHeadingId}>
          <hr class="section-divider" />
          <SectionHeading level={2} id={waterHeadingId}>
            Water buttons
          </SectionHeading>
          <p>Sets how much the Glass and Bottle buttons on the Day add. These are sizes, not Targets.</p>
          {SIZE_FIELDS.map(renderField)}
        </section>
        {saveError !== null && <p role="alert">{saveError}</p>}
        {portError !== null && <p role="alert">{portError}</p>}
        <Button type="submit" variant="filled" disabled={saving || !dirty}>
          Save
        </Button>
      </form>
      <GoogleHealthSwitch settings={settings} />
      {discardDialog}
    </main>
  )
}
