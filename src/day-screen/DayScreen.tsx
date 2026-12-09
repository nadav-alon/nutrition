import { nutrition } from 'data-platform'
import { useEffect, useState } from 'preact/hooks'
import { Button } from 'household-ui/ui/Button.tsx'
import { Fab } from 'household-ui/ui/Fab.tsx'
import { Icon } from 'household-ui/ui/Icon.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import 'household-ui/ui/SectionHeading.css'
import { ProgressIndicator } from 'household-ui/ui/ProgressIndicator.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import Add from '~icons/material-symbols/add'
import ArrowDropDown from '~icons/material-symbols/arrow-drop-down'
import ChevronLeft from '~icons/material-symbols/chevron-left'
import ChevronRight from '~icons/material-symbols/chevron-right'
import { dayLabel, dayOf, isDay, nextDay, previousDay, type Day } from '../day.ts'
import { estimatedMark } from '../foods/EstimatedMark.tsx'
import { kcalProteinText, roundForDisplay, sumNutrition } from '../foods/supporting-line.ts'
import type { LogEntry, LogStore } from '../log/log-store.ts'
import type { SyncChip } from '../google-health/use-google-health-push.ts'
import { MACROS, type MacroKey } from '../macros.ts'
import { mealTypeLabel } from '../log/meal-type-label.ts'
import { HydrationSection } from './HydrationSection.tsx'
import { useSwipe } from './use-swipe.ts'
import { useDayEntries } from '../log/use-day-entries.ts'
import type { Targets, TargetsPort } from '../targets/targets-port.ts'
import type { SettingsPort } from '../settings/settings-port.ts'
import type { WaterLog } from '../water/water-log.ts'

export interface DayScreenProps {
  log: LogStore
  targets: TargetsPort
  water: WaterLog
  settings: SettingsPort
  /** The current instant; decides which Day is today. */
  now: Date
  /** The Day being viewed. */
  day: Day
  /** Called with the Day the Member steps to. */
  onDayChange: (day: Day) => void
  /** Called with the tapped entry. */
  onOpenEntry: (entry: LogEntry) => void
  /** Called with the viewed Day when the Member asks to log on it. */
  onLog: (day: Day) => void
  /** Called when the Member asks to set their Targets. */
  onSetTargets: () => void
  /** Entries waiting on Google Health; null when nothing waits or the Member does not push. */
  syncChip: SyncChip | null
}

const CALORIES = MACROS.find((macro) => macro.key === 'kcal')!
const MACRO_ROW = MACROS.filter((macro) => macro.key !== 'kcal')

/** The side a swiped-to Day slides in from. */
type SlideSide = 'from-left' | 'from-right'

/** The Member's Targets as the subscription has reported them: not yet, unreadable, or loaded (`null` when none are saved). */
type TargetsState = { status: 'loading' } | { status: 'failed' } | { status: 'loaded'; targets: Targets | null }

/** Where a total stands against its Target: eaten with none, over it, or left of it. Rounded for display. */
function standing(rawEaten: number, target: number | undefined): { eaten: number; figure: number; state: 'eaten' | 'over' | 'left' } {
  const eaten = roundForDisplay(rawEaten)
  if (target === undefined) return { eaten, figure: eaten, state: 'eaten' }
  if (eaten > target) return { eaten, figure: roundForDisplay(eaten - target), state: 'over' }
  return { eaten, figure: roundForDisplay(target - eaten), state: 'left' }
}

interface MacroBarProps {
  macro: (typeof MACROS)[number]
  eaten: number
  target: number | undefined
  /** The headline above already says what is left or over, so the visible text keeps to what was eaten. */
  headlined?: boolean
}

function MacroBar({ macro: { label, unit }, eaten: rawEaten, target, headlined = false }: MacroBarProps) {
  const { eaten, figure, state } = standing(rawEaten, target)
  const eatenFigure = `${eaten} ${unit} eaten`
  const shortFigure = target === undefined ? `${eaten} ${unit}` : `${eaten} / ${target} ${unit}`
  const figures = state === 'eaten' ? eatenFigure : `${eatenFigure} · ${figure} ${unit} ${state}`
  return (
    <div
      class={state === 'over' ? 'macro-bar over' : 'macro-bar'}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuenow={eaten}
      aria-valuemax={target}
      aria-valuetext={figures}
    >
      {headlined ? (
        <span>{`${label} ${eatenFigure}`}</span>
      ) : (
        <>
          <span class="macro-name">{label}</span>
          <span class="macro-figure">{shortFigure}</span>
        </>
      )}
      {target === undefined || target <= 0 ? null : (
        <div aria-hidden="true">
          <ProgressIndicator variant="linear" label={label} value={eaten} max={target} exceeded={state === 'over'} />
        </div>
      )}
    </div>
  )
}

interface SummaryHeadlineProps {
  eaten: nutrition.Kcal
  target: nutrition.Kcal | undefined
}

/** The figure Day exists for: calories left, or over, or eaten when there is no Target. The meters carry the accessible reading. */
function SummaryHeadline({ eaten, target }: SummaryHeadlineProps) {
  const { figure, state } = standing(eaten, target)
  return (
    <p class="summary-headline" aria-hidden="true">
      <span class="summary-figure">{figure}</span>
      <span class="summary-caption">{`kcal ${state}`}</span>
    </p>
  )
}

/** What the Sync chip's button says it syncs: "N entries", or "1 entry". */
function syncLabel(queued: number): string {
  return `Sync ${queued} ${queued === 1 ? 'entry' : 'entries'} to Google Health`
}

/** One Day's Log Entries against the Member's Targets; stepping to earlier Days. */
export function DayScreen({ log, targets, water, settings, now, day: viewed, onDayChange, onOpenEntry, onLog, onSetTargets, syncChip }: DayScreenProps) {
  const today = dayOf(now)
  const [picking, setPicking] = useState(false)
  // Counts the heading's taps, so each one mounts a fresh input and asks for the native picker again.
  const [opened, setOpened] = useState(0)
  // Set when the native picker cannot be shown: the input is then left visible, as the way to pick a Day.
  const [inlinePicker, setInlinePicker] = useState(false)
  const closePicker = () => {
    setPicking(false)
    setInlinePicker(false)
  }
  const [slideFrom, setSlideFrom] = useState<{ side: SlideSide; day: Day } | null>(null)
  const changeDay = (day: Day, side: SlideSide | null = null) => {
    setSlideFrom(side && { side, day })
    onDayChange(day)
  }
  const toPrevious = () => changeDay(previousDay(viewed))
  const toNext = () => changeDay(nextDay(viewed, now))
  // Dragging right pulls the earlier Day in, as turning a page back does.
  const swipe = useSwipe({
    onRight: () => changeDay(previousDay(viewed), 'from-left'),
    onLeft: () => {
      if (viewed !== today) changeDay(nextDay(viewed, now), 'from-right')
    },
  })
  const dayEntries = useDayEntries(log, viewed)
  const [targetsState, setTargetsState] = useState<TargetsState>({ status: 'loading' })
  useEffect(() => {
    return targets.subscribe(
      (loaded) => setTargetsState({ status: 'loaded', targets: loaded }),
      () => setTargetsState({ status: 'failed' }),
    )
  }, [targets])
  const memberTargets = targetsState.status === 'loaded' ? targetsState.targets : null
  // A Member with every Target unset has none either.
  const noTargets =
    targetsState.status === 'loaded' &&
    (memberTargets === null || Object.values(memberTargets).every((value) => value === undefined))
  const entries = dayEntries.status === 'loaded' ? dayEntries.entries : null
  const total = (key: MacroKey) => sumNutrition(entries ?? [], key)
  // Water does not depend on the log: drinks count as 0 until the entries load.
  const hydration = (
    <HydrationSection
      water={water}
      settings={settings}
      now={now}
      day={viewed}
      targetMl={memberTargets?.hydrationMl}
      drinksMl={(entries ?? []).reduce((sum, entry) => sum + (entry.mlPerServing ?? 0) * entry.servings, 0)}
    />
  )
  const kcalEaten = nutrition.kcal(total('kcal'))
  const kcalTarget = memberTargets?.kcal
  return (
    <section class="screen day-screen" {...swipe}>
      {/* Keyed by the Day, so every Day change remounts it and restarts the slide; the slide waits for the entries. */}
      <div
        key={viewed}
        class="day-slide"
        data-slide={slideFrom?.day === viewed && dayEntries.status !== 'loading' ? slideFrom.side : undefined}
        onAnimationEnd={(event) => {
          if (event.animationName.startsWith('day-slide-')) setSlideFrom(null)
        }}
      >
      <header class="day-nav">
        <IconButton symbol={ChevronLeft} label="Previous day" onClick={toPrevious} />
        <h2 class="screen-headline">
          <button type="button" class="day-heading" title="Pick a day" onClick={() => {
              setOpened((count) => count + 1)
              setPicking(true)
            }}>
            {dayLabel(viewed, now)}
            <span data-testid="day-caret" class="day-caret">
              <Icon symbol={ArrowDropDown} size="1.5rem" />
            </span>
          </button>
          {picking ? (
            <input
              key={opened}
              class={inlinePicker ? 'day-picker day-picker-inline' : 'day-picker'}
              type="date"
              aria-label="Pick a day"
              value={viewed}
              max={today}
              ref={(input) => {
                if (!input) return
                // Focus alone does not open the native picker on phones; ask for it where supported.
                input.focus()
                try {
                  if (input.showPicker === undefined) setInlinePicker(true)
                  else input.showPicker()
                } catch {
                  // Not allowed here (no user activation): show the focused input itself.
                  setInlinePicker(true)
                }
              }}
              onChange={(event) => {
                const chosen = event.currentTarget.value
                if (!isDay(chosen)) {
                  // Clear empties the field; the viewed Day stays as it was.
                  if (chosen === '') closePicker()
                  return
                }
                closePicker()
                changeDay(chosen > today ? today : chosen)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') closePicker()
              }}
              // The native popup takes Escape itself; the input reports its dismissal as cancel.
              onCancel={closePicker}
              onBlur={closePicker}
            />
          ) : null}
        </h2>
        <IconButton
          symbol={ChevronRight}
          label="Next day"
          disabled={viewed === today}
          onClick={toNext}
        />
      </header>
      {viewed === today ? null : (
        <Button variant="text" onClick={() => changeDay(today)}>
          Today
        </Button>
      )}
      {syncChip ? (
        <Button variant="tonal" onClick={syncChip.connect}>
          {syncLabel(syncChip.queued)}
        </Button>
      ) : null}
      {targetsState.status === 'failed' ? <p>Targets unavailable.</p> : null}
      {noTargets ? (
        <p>
          No Targets set. <a
            href="#/targets"
            onClick={(event) => {
              event.preventDefault()
              onSetTargets()
            }}
          >
            Set Targets
          </a>
        </p>
      ) : null}
      {dayEntries.status === 'error' ? (
        <>
          <p>Log unavailable.</p>
          {hydration}
        </>
      ) : entries === null ? (
        <>
          <p>Loading…</p>
          {hydration}
        </>
      ) : (
        <>
          <div class="day-summary">
            <SummaryHeadline eaten={kcalEaten} target={kcalTarget} />
            <MacroBar macro={CALORIES} eaten={kcalEaten} target={kcalTarget} headlined />
            <div class="macro-row">
              {MACRO_ROW.map((macro) => (
                <MacroBar key={macro.key} macro={macro} eaten={total(macro.key)} target={memberTargets?.[macro.key]} />
              ))}
            </div>
          </div>
          {hydration}
          {entries.length === 0 ? (
            <p>Nothing logged this day.</p>
          ) : (
            nutrition.MEAL_TYPES.map((mealType) => {
              const group = entries.filter((entry) => entry.mealType === mealType)
              if (group.length === 0) return null
              return (
                <section key={mealType} role="group" aria-labelledby={`meal-${mealType}-name`}>
                  <h3 class="ui-section-heading meal-heading">
                    <span id={`meal-${mealType}-name`}>{mealTypeLabel(mealType)}</span>
                    <span class="meal-subtotal">{kcalProteinText({ kcal: sumNutrition(group, 'kcal'), proteinG: sumNutrition(group, 'proteinG') })}</span>
                  </h3>
                  <ul class="entry-list">
                    {group.map((entry) => (
                      <ListRow
                        key={entry.id}
                        headline={entry.name}
                        supporting={`${entry.servings} ${entry.servings === 1 ? 'serving' : 'servings'} · ${kcalProteinText(entry.nutrition)}`}
                        onActivate={() => onOpenEntry(entry)}
                        trailing={estimatedMark(entry.estimated)}
                      />
                    ))}
                  </ul>
                </section>
              )
            })
          )}
        </>
      )}
      </div>
      <Fab extended symbol={Add} label="Log" onClick={() => onLog(viewed)} />
    </section>
  )
}
