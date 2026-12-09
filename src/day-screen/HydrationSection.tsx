import { nutrition } from 'data-platform'
import { useEffect, useState } from 'preact/hooks'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { dayEnd, dayStart, defaultEatenTime, type Day } from '../day.ts'
import { errorMessage } from '../error-message.ts'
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
  const [asking, setAsking] = useState(false)
  const [otherText, setOtherText] = useState('')
  const otherMl = nutrition.isMilliliters(Number(otherText)) && otherText.trim() !== '' ? nutrition.milliliters(Number(otherText)) : undefined
  useEffect(() => water.watchDay(dayStart(day), dayEnd(day), setEntries), [water, day])
  useEffect(() => settings.watchWaterSizes(setSizes, () => {}), [settings])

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

  return (
    <section aria-label="Hydration">
      <p>{`Hydration ${line}`}</p>
      {sizes === null ? null : (
        <div>
          <Button variant="tonal" onClick={() => void logWater(sizes.glassMl)}>{`Glass ${sizes.glassMl} ml`}</Button>
          <Button variant="tonal" onClick={() => void logWater(sizes.bottleMl)}>{`Bottle ${sizes.bottleMl} ml`}</Button>
          <Button variant="tonal" onClick={() => setAsking(true)}>Other</Button>
        </div>
      )}
      {asking ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (otherMl === undefined) return
            void logWater(otherMl)
            setAsking(false)
            setOtherText('')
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
