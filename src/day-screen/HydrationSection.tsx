import { nutrition } from 'data-platform'
import { useEffect, useState } from 'preact/hooks'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import { Icon } from 'household-ui/ui/Icon.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import ExpandLess from '~icons/material-symbols/expand-less'
import ExpandMore from '~icons/material-symbols/expand-more'
import Delete from '~icons/material-symbols/delete'
import { dayEnd, dayStart, defaultEatenTime, type Day } from '../day.ts'
import { errorMessage } from '../error-message.ts'
import { showDeletedWithUndo } from '../show-deleted-with-undo.ts'
import type { SettingsPort, WaterSizes } from '../settings/settings-port.ts'
import type { WaterEntry, WaterLog } from '../water/water-log.ts'

export interface HydrationSectionProps {
  water: WaterLog
  settings: SettingsPort
  /** The current instant; a Day other than today is logged on at the current clock time. */
  now: Date
  /** The Day being viewed. */
  day: Day
  /** The Member's hydration Target in ml; absent means they have none. */
  targetMl: nutrition.Milliliters | undefined
  /** Ml drunk as Log Entries (drinks) on the Day, counted with the water. */
  drinksMl: number
}

/** Litres to at most two decimals: 1200 is "1.2", 2500 is "2.5", 200 is "0.2". */
function litres(ml: number): string {
  return String(Number((ml / 1000).toFixed(2)))
}

/** The Day's hydration against its Target, and the buttons that log water in one tap. */
export function HydrationSection({ water, settings, now, day, targetMl, drinksMl }: HydrationSectionProps) {
  const [entries, setEntries] = useState<readonly WaterEntry[]>([])
  const [sizes, setSizes] = useState<WaterSizes | null>(null)
  const [listing, setListing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [otherText, setOtherText] = useState('')
  const otherMl = nutrition.isMilliliters(Number(otherText)) && otherText.trim() !== '' ? nutrition.milliliters(Number(otherText)) : undefined
  const [loadError, setLoadError] = useState<string | null>(null)
  const [sizesError, setSizesError] = useState<string | null>(null)
  useEffect(() => {
    setLoadError(null)
    return water.watchDay(dayStart(day), dayEnd(day), setEntries, (error) => setLoadError(errorMessage(error, 'Could not load water.')))
  }, [water, day])
  useEffect(() => {
    setSizesError(null)
    return settings.watchWaterSizes(setSizes, (error) => setSizesError(errorMessage(error, 'Could not load water sizes.')))
  }, [settings])

  const totalMl = entries.reduce((sum, entry) => sum + entry.amountMl, drinksMl)
  const line = targetMl === undefined ? `${litres(totalMl)} L` : `${litres(totalMl)} / ${litres(targetMl)} L`

  const logWater = async (amountMl: nutrition.Milliliters) => {
    const id = await water.create({ amountMl, drankAt: defaultEatenTime(day, now) })
    showSnackbar({
      text: `Added ${amountMl} ml of water`,
      action: {
        label: 'Undo',
        onAction: () => void water.softDelete(id).catch((err: unknown) => showSnackbar({ text: errorMessage(err, 'Could not undo.') })),
      },
    })
  }

  /** Logs water, telling the Member if it fails; true when it was logged. */
  const tryLogWater = async (amountMl: nutrition.Milliliters): Promise<boolean> => {
    try {
      await logWater(amountMl)
      return true
    } catch (err) {
      showSnackbar({ text: errorMessage(err, 'Could not add water.') })
      return false
    }
  }

  const deleteEntry = async (entry: WaterEntry) => {
    await water.softDelete(entry.id)
    showDeletedWithUndo(`${entry.amountMl} ml of water`, () => water.restore(entry.id))
  }

  return (
    <section aria-label="Hydration" class="hydration">
      <h3 class="ui-section-heading">
        <button
          type="button"
          class="hydration-toggle ui-state-layer"
          aria-expanded={listing}
          onClick={() => setListing(!listing)}
        >
          <span class="hydration-title">Hydration</span>{' '}
          <span class="hydration-total">{line}</span>
          <Icon symbol={listing ? ExpandLess : ExpandMore} />
        </button>
      </h3>
      {loadError === null ? null : <p>{loadError}</p>}
      {sizesError === null ? null : <p>{sizesError}</p>}
      {listing ? (
        <ul class="entry-list">
          {entries.map((entry) => (
            <ListRow
              key={entry.id}
              headline={`${entry.amountMl} ml`}
              supporting={entry.drankAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              trailing={<IconButton symbol={Delete} label={`Delete ${entry.amountMl} ml`} onClick={() => void deleteEntry(entry)} />}
            />
          ))}
        </ul>
      ) : null}
      {sizes === null ? null : (
        <div class="hydration-presets">
          <Button variant="tonal" onClick={() => void tryLogWater(sizes.glassMl)}>{`Glass ${sizes.glassMl} ml`}</Button>
          <Button variant="tonal" onClick={() => void tryLogWater(sizes.bottleMl)}>{`Bottle ${sizes.bottleMl} ml`}</Button>
          <Button variant="tonal" onClick={() => setAsking(true)}>Other</Button>
        </div>
      )}
      {asking ? (
        <form
          class="stack"
          onSubmit={(event) => {
            event.preventDefault()
            if (otherMl === undefined) return
            void tryLogWater(otherMl).then((logged) => {
              if (!logged) return
              setAsking(false)
              setOtherText('')
            })
          }}
        >
          <TextField
            label="Amount (ml)"
            type="number"
            inputMode="decimal"
            step="any"
            value={otherText}
            onInput={(event) => setOtherText(event.currentTarget.value)}
          />
          <Button type="submit" variant="tonal" disabled={otherMl === undefined}>Add water</Button>
        </form>
      ) : null}
    </section>
  )
}
