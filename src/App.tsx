import { Navigation, type NavigationDestination } from 'household-ui/shell/Navigation.tsx'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import type { nutrition } from 'data-platform'
import { StatusScreen } from './StatusScreen.tsx'
import { AccountAction } from './gate/account.tsx'
import { dayLabel, type Day } from './day.ts'
import { DayScreen } from './day-screen/DayScreen.tsx'
import { FoodsScreen } from './foods-screen/FoodsScreen.tsx'
import type { Foods } from './foods/foods.ts'
import type { Items } from './items/items.ts'
import type { ProductLookup } from './open-food-facts/open-food-facts.ts'
import type { GoogleHealth } from './google-health/google-health.ts'
import { useGoogleHealthPush } from './google-health/use-google-health-push.ts'
import { LogScreen } from './log-screen/LogScreen.tsx'
import { LogEntryScreen } from './log/LogEntryScreen.tsx'
import type { LogStore } from './log/log-store.ts'
import { useDayEntries } from './log/use-day-entries.ts'
import { activeDestination, routeFor, type Destination, type Route } from './routes.ts'
import type { SettingsPort } from './settings/settings-port.ts'
import type { WaterLog } from './water/water-log.ts'
import { TargetsScreen } from './targets/TargetsScreen.tsx'
import type { TargetsPort } from './targets/targets-port.ts'
import { useStrayTapGuard } from './stray-tap-guard.ts'
import { useNow } from './use-now.ts'
import { useRefusalSnackbar } from './use-refusal-snackbar.ts'
import { useRoute } from './use-route.ts'
import { addItemLink } from './catalogue-add-item-link.ts'
import { guardedExit } from './exit-guard.ts'
import { url } from './url.ts'
import Restaurant from '~icons/material-symbols/restaurant'
import Target from '~icons/material-symbols/target'
import Today from '~icons/material-symbols/today'

/** The ports of the signed-in Member's data that the screens work against. */
export interface AppPorts {
  log: LogStore
  foods: Foods
  items: Items
  targets: TargetsPort
  settings: SettingsPort
  water: WaterLog
  googleHealth: GoogleHealth
  /** How a new Food started from an Item with a barcode is prefilled. */
  lookUpProduct: ProductLookup
}

/** The signed-in app: the Member's Day as home, with the screens reached from it. */
export function App({ log: store, foods, items, targets, settings, water: waterLog, googleHealth, lookUpProduct }: AppPorts) {
  const { log, water, chip } = useGoogleHealthPush(store, waterLog, settings, googleHealth)
  // Whichever screen the Member is on, a write the server rolled back is told to them.
  useRefusalSnackbar(log, 'A Log Entry could not be saved and was rolled back.')
  useRefusalSnackbar(foods, 'A change to a Food was refused and rolled back.')
  useRefusalSnackbar(water, 'A Water Entry could not be saved and was rolled back.')
  const { now, today } = useNow()
  const { route, hashFor, go, back, replace } = useRoute(today)
  const destinations = DESTINATIONS.map((destination) => ({ ...destination, href: hashFor(routeFor(destination.key, today)) }))
  /** Armed by a Save, so its double tap's second tap does not activate what the Day shows under it. */
  const armStrayTapGuard = useStrayTapGuard()
  const backToDay = (day: Day) => back({ name: 'day', day })
  return (
    <TopAppBar title={titleOf(route, now)}>
      <AccountAction />
      <Navigation destinations={destinations} active={activeDestination(route)} onSelect={(key) => guardedExit(() => go(routeFor(key, today)))} />
      {route.name === 'day' && (
        <DayScreen
          log={log}
          targets={targets}
          water={water}
          settings={settings}
          now={now}
          day={route.day}
          onDayChange={(day) => replace({ name: 'day', day })}
          onOpenEntry={(entry) => go({ name: 'entry', day: route.day, id: entry.id })}
          onLog={(day) => go({ name: 'log', day })}
          onSetTargets={() => go({ name: 'targets' })}
          syncChip={chip}
        />
      )}
      {route.name === 'log' && (
        <LogScreen
          key={JSON.stringify(route.estimate ?? null)}
          log={log}
          foods={foods}
          items={items}
          day={route.day}
          now={now}
          estimate={route.estimate}
          newItem={route.newItem}
          onNewItemStarted={() => replace({ name: 'log', day: route.day, ...(route.estimate !== undefined && { estimate: route.estimate }) })}
          onAddToCatalogue={(barcode) => location.assign(addItemLink(barcode, url(`${location.origin}${location.pathname}${hashFor({ name: 'log', day: route.day })}`)))}
          lookUpProduct={lookUpProduct}
          onDone={() => backToDay(route.day)}
          onSaved={armStrayTapGuard}
        />
      )}
      {route.name === 'entry' && (
        <LogEntryLoader log={log} day={route.day} id={route.id} onDone={() => backToDay(route.day)} onSaved={armStrayTapGuard} />
      )}
      {route.name === 'foods' && (
        <FoodsScreen
          foods={foods}
          form={route.form}
          onOpenForm={(form) => go({ name: 'foods', form })}
          onCloseForm={() => back({ name: 'foods' })}
        />
      )}
      {route.name === 'targets' && <TargetsScreen targets={targets} settings={settings} />}
      <SnackbarHost />
    </TopAppBar>
  )
}

const DESTINATIONS: Omit<NavigationDestination<Destination>, 'href'>[] = [
  { key: 'day', label: 'Day', icon: Today },
  { key: 'foods', label: 'Foods', icon: Restaurant },
  { key: 'targets', label: 'Targets', icon: Target },
]

/** The app bar's title for `route`: the app's name on the Day, the screen's own elsewhere, the Log screen's naming the Day it logs to. */
function titleOf(route: Route, now: Date): string {
  switch (route.name) {
    case 'day':
      return 'Nutrition'
    case 'log':
      return `Log · ${dayLabel(route.day, now)}`
    case 'entry':
      return 'Log Entry'
    case 'foods':
      return route.form === undefined ? 'Foods' : route.form === 'new' ? 'Add food' : 'Edit food'
    case 'targets':
      return 'Targets'
  }
}

/** The Log Entry `id` on `day`, found by watching the Day, so a refresh on its URL still opens it. */
function LogEntryLoader({ log, day, id, onDone, onSaved }: { log: LogStore; day: Day; id: nutrition.LogEntryId; onDone: () => void; onSaved: () => void }) {
  const dayEntries = useDayEntries(log, day)
  if (dayEntries.status === 'loading') {
    return (
      <StatusScreen onBack={onDone}>
        <p>Loading…</p>
      </StatusScreen>
    )
  }
  if (dayEntries.status === 'error') {
    return (
      <StatusScreen onBack={onDone} alert>
        <p>Could not load the entry.</p>
      </StatusScreen>
    )
  }
  const entry = dayEntries.entries.find((candidate) => candidate.id === id)
  if (entry === undefined) {
    return (
      <StatusScreen onBack={onDone}>
        <p>That entry is no longer there.</p>
      </StatusScreen>
    )
  }
  return <LogEntryScreen store={log} entry={entry} onDone={onDone} onSaved={onSaved} />
}
