import { core, type nutrition } from 'data-platform'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Button } from 'household-ui/ui/Button.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import Add from '~icons/material-symbols/add'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { SectionHeading } from 'household-ui/ui/SectionHeading.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { SearchBar } from 'household-ui/ui/SearchBar.tsx'
import { ScanEntry } from 'household-ui/scan/ScanEntry.tsx'
import { type Day } from '../day.ts'
import type { EstimateLink } from '../estimate-link.ts'
import type { Foods, SavedFood } from '../foods/foods.ts'
import { nextStockAction, type Items, type SavedItem } from '../items/items.ts'
import { BackArrow } from '../BackArrow.tsx'
import { estimatedMark } from '../foods/EstimatedMark.tsx'
import { byName, matches } from '../foods/matches.ts'
import { supportingLine } from '../foods/supporting-line.ts'
import { errorMessage } from '../error-message.ts'
import type { LogEntry, LogStore } from '../log/log-store.ts'
import { guessMealType } from '../meal-type.ts'
import { mealTypeLabel } from '../log/meal-type-label.ts'
import { recents, type Recent } from '../log/recents.ts'
import { ConfirmStep, type Picked } from './ConfirmStep.tsx'
import { defaultConfirmValues } from './confirm-fields.tsx'
import { logPicked } from './log-picked.ts'
import type { ProductLookup } from '../open-food-facts/open-food-facts.ts'
import { QuickEntryForm } from './QuickEntryForm.tsx'
import { useStepHistory } from './use-step-history.ts'

/** How many of the newest Log Entries Recents are drawn from; enough that duplicates still leave `MAX_RECENTS` distinct ones. */
const RECENT_ENTRY_WINDOW = 100

export interface LogScreenProps {
  log: LogStore
  foods: Foods
  items: Items
  /** The Day being logged on. */
  day: Day
  /** The current instant; the eaten time is defaulted from it. */
  now: Date
  /** Called when the Member leaves the screen, after saving or without logging. */
  onDone: () => void
  /** Called just before `onDone` when the Member leaves by saving an entry, not by going back. */
  onSaved?: () => void
  /** An estimate link's contents: the screen opens on a Quick Entry filled with them. */
  estimate?: EstimateLink
  /** How a new Food started from an Item with a barcode is prefilled; without one the form starts empty. */
  lookUpProduct?: ProductLookup
  /** A Catalogue Item just added for a scanned barcode: once it has loaded, the screen starts a Food linked to it. */
  newItem?: core.ItemId
  /** Called once the screen has started a Food for `newItem`, so the route can stop naming it. */
  onNewItemStarted?: () => void
  /** Sends the Member to the Catalogue to add an Item with the barcode; without it a barcode no Item has can only be looked up. */
  onAddToCatalogue?: (barcode: core.Barcode) => void
}

/** What a row on the choose step shows and what picking it confirms: a Recent, or a Food only listed. */
type PickRow = PickRowFields & ({ recent: true } | { recent: false })
/** A row for something logged before, so it can be logged again in one tap. */
type RecentPickRow = PickRowFields & { recent: true }

interface PickRowFields {
  key: string
  name: string
  place?: string
  perServing: nutrition.Nutrition
  estimated: boolean
  picked: Picked
}

/** The confirm step's subject for a saved Food. */
function pickedFood(food: SavedFood): Picked {
  return {
    name: food.name,
    source: { kind: 'food', foodId: food.id },
    perServing: food.perServing,
    servingLabel: food.servingLabel,
    ...(food.mlPerServing !== undefined && { mlPerServing: food.mlPerServing }),
    ...(food.estimated && { estimated: true as const }),
  }
}

/** A saved Food as a row; `recent` is whether it was logged before. */
function foodRow(food: SavedFood, recent: boolean): PickRow {
  return { key: food.id, name: food.name, place: food.place, perServing: food.perServing, estimated: food.estimated, picked: pickedFood(food), recent }
}

/** A Recent as a row; undefined when it is a Food that is no longer there. */
function recentRow(recent: Recent, foodsById: ReadonlyMap<nutrition.FoodId, SavedFood>): RecentPickRow | undefined {
  if (recent.kind === 'quick') {
    const estimated = recent.estimated === true
    return {
      key: `quick:${recent.name}`,
      name: recent.name,
      perServing: recent.perServing,
      estimated,
      recent: true,
      picked: { name: recent.name, source: { kind: 'quick' }, perServing: recent.perServing, ...(recent.mlPerServing !== undefined && { mlPerServing: recent.mlPerServing }), ...(estimated && { estimated: true as const }) },
    }
  }
  const food = foodsById.get(recent.foodId)
  if (!food) return undefined
  return { ...foodRow(food, true), recent: true }
}

/** Which step of logging the screen is on: choosing what to log, confirming a pick, or typing a Quick Entry. */
type Mode = { kind: 'choose' } | { kind: 'confirm'; picked: Picked } | { kind: 'quick'; name?: string; itemId?: core.ItemId; barcode?: core.Barcode }
  | { kind: 'unknown-barcode'; barcode: core.Barcode }

/** Logging one thing on a Day: a Recent, a saved Food, or a Quick Entry. */
export function LogScreen({ log, foods, items, day, now, onDone, onSaved, estimate, lookUpProduct, newItem, onNewItemStarted, onAddToCatalogue }: LogScreenProps) {
  const [mode, setMode] = useState<Mode>(estimate === undefined ? { kind: 'choose' } : { kind: 'quick' })
  const [savedFoods, setSavedFoods] = useState<readonly SavedFood[]>([])
  // Items are offered only once Foods have loaded, so an Item with a Food is never shown as its own row first.
  const [foodsLoaded, setFoodsLoaded] = useState(false)
  const [savedItems, setSavedItems] = useState<readonly SavedItem[]>([])
  const [itemsLoaded, setItemsLoaded] = useState(false)
  // The latest Items, for the snackbar action, which outlives the render that offered it.
  const liveItems = useRef<readonly SavedItem[]>([])
  liveItems.current = savedItems
  const [recentEntries, setRecentEntries] = useState<readonly LogEntry[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Set synchronously, so a second tap in the same tick sees it before `busy` has rendered.
  const inFlight = useRef(false)
  useEffect(() => foods.watch((loaded) => {
    setSavedFoods(loaded)
    setFoodsLoaded(true)
  }, (err) => setLoadError(errorMessage(err, 'Could not load Foods.'))), [foods])
  useEffect(() => items.watch((loaded) => {
    setSavedItems(loaded)
    setItemsLoaded(true)
  }, (err) => setLoadError(errorMessage(err, 'Could not load Catalogue Items.'))), [items])
  useEffect(() => {
    let current = true
    log
      .recent(RECENT_ENTRY_WINDOW)
      .then((entries) => {
        if (current) setRecentEntries(entries)
      })
      .catch((err: unknown) => {
        if (current) setLoadError(errorMessage(err, 'Could not load Recents.'))
      })
    return () => {
      current = false
    }
  }, [log])

  const stepHistory = useStepHistory({ inStep: mode.kind !== 'choose', onPopped: () => setMode({ kind: 'choose' }),
    onDone: () => {
      onSaved?.()
      onDone()
    },
  })
  const enter = (next: Mode) => {
    stepHistory.enter()
    setMode(next)
  }

  const startedNewItem = useRef(false)
  useEffect(() => {
    if (newItem === undefined || startedNewItem.current || !foodsLoaded) return
    const item = savedItems.find((candidate) => candidate.id === newItem)
    if (item === undefined) return
    startedNewItem.current = true
    // The Item is consumed: drop it from the route, so a refresh or Back to this URL does not start a second Food for it.
    onNewItemStarted?.()
    // An Item that already has a live Food opens that Food, never a second one.
    const food = savedFoods.find((candidate) => candidate.itemId === item.id)
    if (food !== undefined) pickFood(food)
    else enter({ kind: 'quick', name: item.name, itemId: item.id, barcode: item.barcodes?.[0] })
  }, [newItem, savedItems, savedFoods, foodsLoaded])

  const [query, setQuery] = useState('')
  const typed = query.trim()
  const found = typed === '' ? [] : savedFoods.filter((food) => matches(food, query))
  // An Item with a Food is offered as that Food, so only Items no live Food links to are offered themselves.
  const linkedItemIds = new Set(savedFoods.flatMap((food) => food.itemId ?? []))
  const foundItems = typed === '' || !foodsLoaded ? [] : savedItems.filter((item) => !linkedItemIds.has(item.id) && matches(item, query))
  const foodsById = new Map(savedFoods.map((food) => [food.id, food]))
  const offered = recents(recentEntries, foodsById, guessMealType(now)).flatMap((recent) => recentRow(recent, foodsById) ?? [])
  const offeredFoodIds = new Set(offered.map((row) => row.key))
  // Foods not already offered as a Recent, by name, so a Food never logged can be found without typing.
  const remainingFoodRows = savedFoods
    .filter((food) => !offeredFoodIds.has(food.id))
    .sort(byName)
    .map((food) => foodRow(food, false))
  // One list, so a Food keeps its row when logging it moves it from the rest of the Foods into Recents.
  const recentsSectionRows: readonly PickRow[] = [...offered, ...remainingFoodRows]

  /** Logs one Serving of a Recent at the Day's default eaten time, stays on this screen, and offers Undo. */
  const logNow = async (row: RecentPickRow) => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setActionError(null)
    try {
      const values = defaultConfirmValues(day, now)
      const id = await logPicked(log, row.picked, values)
      const text = `Logged ${row.name} to ${mealTypeLabel(values.mealType)}`
      // The snackbar holds one action: the linked Item's next State when it has one, otherwise Undo.
      const itemId = row.picked.source.kind === 'food' ? foodsById.get(row.picked.source.foodId)?.itemId : undefined
      const item = itemId === undefined ? undefined : savedItems.find((candidate) => candidate.id === itemId)
      const next = item === undefined ? undefined : nextStockAction(item.state)
      // The snackbar outlives this screen, so a failure is reported on the snackbar, not in screen state.
      const reportFailure = (fallback: string) => (err: unknown) => showSnackbar({ text: errorMessage(err, fallback) })
      showSnackbar({
        text,
        action:
          item !== undefined && next !== undefined
            ? {
                label: next.label,
                onAction: () => {
                  // The Item may have moved since the snackbar was offered; a stale transition is not written.
                  if (liveItems.current.find((candidate) => candidate.id === item.id)?.state !== item.state) return
                  void items.setState(item.id, next.state).catch(reportFailure('Could not update stock.'))
                },
              }
            : { label: 'Undo', onAction: () => void log.softDelete(id).catch(reportFailure('Could not undo.')) },
      })
    } catch (err) {
      setActionError(errorMessage(err, 'Could not save.'))
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  /** A scanned barcode logs the Food of the Item that has it, or starts a Food for an Item with none. */
  const onScan = (scanned: string) => {
    // The scanner's Barcode and the platform's are the same shape under different brands; the platform's is the one stored on Items.
    if (!core.isBarcode(scanned)) return
    setScanned(scanned)
  }
  // A scan made before Items and Foods have loaded waits for them, so a known barcode is never taken for an unknown one.
  const [scanned, setScanned] = useState<core.Barcode | undefined>()
  useEffect(() => {
    if (scanned === undefined || !itemsLoaded || !foodsLoaded) return
    setScanned(undefined)
    startFromBarcode(scanned)
  }, [scanned, itemsLoaded, foodsLoaded])
  const startFromBarcode = (barcode: core.Barcode) => {
    const item = savedItems.find((candidate) => candidate.barcodes?.includes(barcode))
    if (item === undefined) return enter({ kind: 'unknown-barcode', barcode })
    const food = savedFoods.find((candidate) => candidate.itemId === item.id)
    if (food !== undefined) pickFood(food)
    else enter({ kind: 'quick', name: item.name, itemId: item.id, barcode })
  }
  const pickFood = (food: SavedFood) => enter({ kind: 'confirm', picked: pickedFood(food) })
  const backToChoosing = stepHistory.back
  const saved = stepHistory.finish
  if (mode.kind === 'confirm') {
    return <ConfirmStep log={log} picked={mode.picked} day={day} now={now} onSaved={saved} onBack={backToChoosing} />
  }
  if (mode.kind === 'quick') {
    return <QuickEntryForm log={log} foods={foods} day={day} now={now} estimate={estimate} onSaved={saved} onBack={backToChoosing} initialName={mode.name} itemId={mode.itemId} barcode={mode.barcode} lookUpProduct={lookUpProduct} />
  }
  if (mode.kind === 'unknown-barcode') {
    const { barcode } = mode
    return (
      <main class="screen log-unknown-barcode">
        <BackArrow onClick={backToChoosing} />
        <h2 class="screen-headline">Barcode {barcode}</h2>
        <p>No Catalogue Item has this barcode.</p>
        {onAddToCatalogue !== undefined && (
          <Button variant="filled" onClick={() => onAddToCatalogue(barcode)}>
            Add to Catalogue
          </Button>
        )}
        <Button variant="tonal" onClick={() => enter({ kind: 'quick', barcode })}>
          Just look it up
        </Button>
      </main>
    )
  }
  const searching = typed !== ''
  return (
    <main class="screen log-screen">
      <BackArrow onClick={onDone} />
      <ScanEntry onScan={onScan} />
      <SearchBar label="Search foods" value={query} onChange={setQuery} />
      {loadError !== null && <p role="alert">{loadError}</p>}
      {actionError !== null && <p role="alert">{actionError}</p>}
      {searching ? (
        <>
          <section aria-label="Foods">
            <SectionHeading level={3}>Foods</SectionHeading>
            {found.length === 0 ? (
              <p>No Foods match.</p>
            ) : (
              <ul class="entry-list">
                {found.map((food) => (
                  <ListRow
                    key={food.id}
                    headline={food.name}
                    supporting={supportingLine(food)}
                    onActivate={() => pickFood(food)}
                    trailing={estimatedMark(food.estimated)}
                  />
                ))}
              </ul>
            )}
            <Button variant="tonal" onClick={() => enter({ kind: 'quick', name: typed })}>
              Quick entry for “{typed}”
            </Button>
          </section>
          {foundItems.length > 0 && (
            <section aria-label="Catalogue items">
              <SectionHeading level={3}>Catalogue items</SectionHeading>
              <ul class="entry-list">
                {foundItems.map((item) => (
                  <ListRow key={item.id} headline={item.name} onActivate={() => enter({ kind: 'quick', name: item.name, itemId: item.id, barcode: item.barcodes?.[0] })} />
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <>
          {recentsSectionRows.length > 0 && (
            <section aria-label="Recents">
              <SectionHeading level={3}>Recents</SectionHeading>
              <ul class="entry-list">
                {recentsSectionRows.map((row) => (
                  <ListRow
                    key={row.key}
                    headline={row.name}
                    supporting={supportingLine(row)}
                    onActivate={() => enter({ kind: 'confirm', picked: row.picked })}
                    trailing={
                      <>
                        {estimatedMark(row.estimated)}
                        {row.recent && (
                          <IconButton symbol={Add} label={`Log ${row.name} now`} disabled={busy} onClick={() => void logNow(row)} />
                        )}
                      </>
                    }
                  />
                ))}
              </ul>
            </section>
          )}
          <Button variant="tonal" onClick={() => enter({ kind: 'quick' })}>
            Quick entry
          </Button>
        </>
      )}
    </main>
  )
}
