import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nutrition } from 'data-platform'
import { useState } from 'preact/hooks'
import { dayOf } from '../day.ts'
import type { TargetsPort } from '../targets/targets-port.ts'
import { servings } from '../log/servings.ts'
import type { LogStore, NewLogEntry } from '../log/log-store.ts'
import { fakeLogStore } from '../log/fake-log-store.ts'
import { fakeTargetsPort } from '../targets/fake-targets-port.ts'
import { fakeWaterLog } from '../water/fake-water-log.ts'
import { fakeSettingsPort } from '../settings/fake-settings-port.ts'
import { cssRule, cssRuleInMedia, hasRuleMatching, matchesWideRule } from '../test/css-rule.ts'
import { DayScreen, type DayScreenProps } from './DayScreen.tsx'

// 2026-03-10 12:00 in America/New_York (the test time zone).
const NOW = new Date('2026-03-10T16:00:00Z')

/** Holds the viewed Day the way the router does: it starts on today and follows `onDayChange`. */
function Harness(props: Partial<DayScreenProps>) {
  const [day, setDay] = useState(dayOf(NOW))
  return (
    <DayScreen
      log={fakeLogStore()}
      targets={fakeTargetsPort()}
      water={fakeWaterLog()}
      settings={fakeSettingsPort()}
      now={NOW}
      day={day}
      onDayChange={setDay}
      onOpenEntry={() => {}}
      onLog={() => {}}
      onSetTargets={() => {}}
      syncChip={null}
      {...props}
    />
  )
}

function renderScreen(props: Partial<DayScreenProps> = {}) {
  return render(<Harness {...props} />)
}

describe('DayScreen day navigation', () => {
  it('keeps the Day heading an h2', () => {
    renderScreen()
    expect(screen.getByRole('heading', { name: 'Today', level: 2 })).toBeInTheDocument()
  })

  it('gives the Previous day and Next day buttons a tooltip equal to their label', () => {
    renderScreen()
    expect(screen.getByRole('button', { name: 'Previous day' })).toHaveAttribute('title', 'Previous day')
    // Next day is disabled on today, where a tooltip does not reliably show; check it on a past day.
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(screen.getByRole('button', { name: 'Next day' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Next day' })).toHaveAttribute('title', 'Next day')
  })

  it('shows today by default, with next disabled', () => {
    renderScreen()
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled()
  })

  it('steps to earlier Days and back', () => {
    renderScreen()
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(screen.getByRole('heading', { name: 'Sun 8 Mar' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
    expect(screen.getByRole('button', { name: 'Next day' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled()
  })
})

const { grams, kcal } = nutrition

function entry(name: string, mealType: NewLogEntry['mealType'], hour: number, kcalTotal = 100, servingCount = 1): NewLogEntry {
  return {
    name,
    source: { kind: 'quick' },
    nutrition: { kcal: kcal(kcalTotal), proteinG: grams(10), carbsG: grams(20), fatG: grams(5) },
    servings: servings(servingCount),
    mealType,
    eatenAt: new Date(2026, 2, 10, hour),
  }
}

describe('DayScreen entries', () => {
  it('marks an estimated entry Estimated in its row, and a measured one not', async () => {
    const log = fakeLogStore()
    await log.create({ ...entry('Falafel', 'lunch', 12), estimated: true })
    await log.create(entry('Toast', 'breakfast', 8))
    renderScreen({ log })
    const falafel = (await screen.findByText('Falafel')).closest('li')!
    expect(within(falafel).getByText('Estimated')).toHaveClass('estimated-mark')
    expect(within(screen.getByText('Toast').closest('li')!).queryByText('Estimated')).not.toBeInTheDocument()
  })

  it('groups entries by Meal Type with name, servings, kcal and protein, hiding empty groups', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 180, 2))
    await log.create(entry('Schnitzel', 'lunch', 12, 650, 1.5))
    renderScreen({ log })
    const breakfast = await screen.findByRole('group', { name: 'Breakfast' })
    expect(within(breakfast).getByText('Toast')).toBeInTheDocument()
    expect(within(breakfast).getByText('2 servings · 180 kcal · 10 g protein')).toBeInTheDocument()
    const lunch = screen.getByRole('group', { name: 'Lunch' })
    expect(within(lunch).getByText('1.5 servings · 650 kcal · 10 g protein')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Dinner' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Snack' })).not.toBeInTheDocument()
  })

  it('gives each Meal Type heading its kcal and protein subtotal', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 180))
    await log.create(entry('Egg', 'breakfast', 8, 70.04))
    await log.create(entry('Soup', 'lunch', 12, 300))
    renderScreen({ log })
    expect(await screen.findByRole('heading', { name: /Breakfast.*250 kcal · 20 g protein/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Lunch.*300 kcal · 10 g protein/ })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Breakfast' })).toBeInTheDocument()
  })

  it('keeps each Meal Type heading an h3', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8))
    renderScreen({ log })
    expect(await screen.findByRole('heading', { name: /Breakfast/, level: 3 })).toBeInTheDocument()
  })

  it('sets a Meal Type subtotal in body-medium on-surface-variant, leaving the name unstyled so it keeps the section-heading style', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 400))
    renderScreen({ log })
    const name = (await screen.findByRole('heading', { name: /Breakfast/ })).firstElementChild!
    expect(name).toHaveTextContent('Breakfast')
    expect(name).not.toHaveAttribute('class')
    const subtotal = cssRule('.day-screen .meal-subtotal,\n.day-screen .hydration-total')
    expect(subtotal).toContain('color: var(--md-sys-color-on-surface-variant)')
    for (const property of ['size', 'line-height', 'weight', 'tracking']) {
      expect(subtotal).toContain(`var(--md-sys-typescale-body-medium-${property})`)
    }
    expect(cssRule('.day-screen .meal-heading')).toMatch(/align-items:\s*baseline/)
  })

  it('rounds a subtotal from the summed values, as the Day totals do, not from the rounded rows', async () => {
    const log = fakeLogStore()
    for (const name of ['A', 'B', 'C']) {
      await log.create({ ...entry(name, 'breakfast', 8), nutrition: { kcal: kcal(100), proteinG: grams(0.05), carbsG: grams(20), fatG: grams(5) } })
    }
    renderScreen({ log })
    const breakfast = await screen.findByRole('group', { name: 'Breakfast' })
    expect(within(breakfast).getAllByText(/0\.1 g protein/)).toHaveLength(3)
    expect(screen.getByRole('heading', { name: /Breakfast.*300 kcal · 0\.2 g protein/ })).toBeInTheDocument()
  })

  it('updates a subtotal when an entry is added', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 180))
    renderScreen({ log })
    await screen.findByRole('group', { name: 'Breakfast' })
    await act(async () => {
      await log.create(entry('Jam', 'breakfast', 9, 50))
    })
    expect(screen.getByRole('heading', { name: /Breakfast.*230 kcal · 20 g protein/ })).toBeInTheDocument()
  })

  it('updates a subtotal when an entry is moved to another Meal Type, dropping the emptied group', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 180))
    const soup = entry('Soup', 'lunch', 12, 300)
    const lunchId = await log.create(soup)
    renderScreen({ log })
    await screen.findByRole('group', { name: 'Lunch' })
    await act(() => log.update({ ...soup, id: lunchId }, { mealType: 'breakfast' }))
    expect(screen.getByRole('heading', { name: /Breakfast.*480 kcal · 20 g protein/ })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Lunch' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Lunch/ })).not.toBeInTheDocument()
  })

  it('updates a subtotal when an entry’s servings change', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 180))
    const egg = entry('Egg', 'breakfast', 8, 70)
    const eggId = await log.create(egg)
    renderScreen({ log })
    await screen.findByRole('group', { name: 'Breakfast' })
    await act(() => log.update({ ...egg, id: eggId }, { servings: servings(2) }))
    expect(screen.getByRole('heading', { name: /Breakfast.*320 kcal · 30 g protein/ })).toBeInTheDocument()
  })

  it('updates a subtotal when an entry is deleted', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 180))
    const egg = entry('Egg', 'breakfast', 8, 70)
    const eggId = await log.create(egg)
    renderScreen({ log })
    await screen.findByRole('group', { name: 'Breakfast' })
    await act(() => log.softDelete(eggId))
    expect(screen.getByRole('heading', { name: /Breakfast.*180 kcal · 10 g protein/ })).toBeInTheDocument()
  })

  it('opens an entry when tapped', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8))
    const onOpenEntry = vi.fn()
    renderScreen({ log, onOpenEntry })
    fireEvent.click(await screen.findByRole('button', { name: /Toast/ }))
    expect(onOpenEntry).toHaveBeenCalledWith(expect.objectContaining({ name: 'Toast' }))
  })

  it('shows the entries of the viewed Day', async () => {
    const log = fakeLogStore()
    await log.create({ ...entry('Yesterday toast', 'breakfast', 8), eatenAt: new Date(2026, 2, 9, 8) })
    renderScreen({ log })
    expect(screen.queryByText('Yesterday toast')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(await screen.findByText('Yesterday toast')).toBeInTheDocument()
  })

  it('shows an empty state, not empty groups, for an empty Day', () => {
    renderScreen()
    expect(screen.getByText('Nothing logged this day.')).toBeInTheDocument()
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'Protein' })).toHaveTextContent('Protein0 g')
  })
})

describe('DayScreen Log action', () => {
  it('opens logging for the viewed Day', () => {
    const onLog = vi.fn()
    renderScreen({ onLog })
    fireEvent.click(screen.getByRole('button', { name: 'Log' }))
    expect(onLog).toHaveBeenLastCalledWith('2026-03-10')
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    fireEvent.click(screen.getByRole('button', { name: 'Log' }))
    expect(onLog).toHaveBeenLastCalledWith('2026-03-09')
  })
})

describe('DayScreen without Targets', () => {
  it('says no Targets are set and links to the Targets screen, until Targets exist', async () => {
    const targets = fakeTargetsPort()
    const onSetTargets = vi.fn()
    renderScreen({ targets, onSetTargets })
    expect(screen.getByText(/No Targets set/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Set Targets' })).toHaveAttribute('href', '#/targets')
    fireEvent.click(screen.getByRole('link', { name: 'Set Targets' }))
    expect(onSetTargets).toHaveBeenCalledOnce()
    await act(() => targets.write({ kcal: kcal(2000) }))
    expect(screen.queryByText(/No Targets set/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Set Targets' })).not.toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'Calories' })).toHaveAttribute('aria-valuemax', '2000')
  })

  it('offers to set Targets when every Target is unset', async () => {
    const targets = fakeTargetsPort()
    await targets.write({})
    renderScreen({ targets })
    expect(screen.getByText(/No Targets set/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Set Targets' })).toBeInTheDocument()
  })

  it('does not offer to set Targets while they are loading', () => {
    const targets: TargetsPort = { subscribe: () => () => {}, write: async () => {} }
    renderScreen({ targets })
    expect(screen.queryByText(/No Targets set/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Set Targets' })).not.toBeInTheDocument()
  })

  it('does not offer to set Targets when they cannot be read', () => {
    const targets: TargetsPort = {
      subscribe: (_onChange, onError) => {
        onError(new Error('offline'))
        return () => {}
      },
      write: async () => {},
    }
    renderScreen({ targets })
    expect(screen.getByText('Targets unavailable.')).toBeInTheDocument()
    expect(screen.queryByText(/No Targets set/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Set Targets' })).not.toBeInTheDocument()
  })
})

const bar = (name: string) => screen.getByRole('meter', { name })
// A meter's visible text keeps to what was eaten: for Calories the headline carries what is left or over.
const expectMeterReads = (name: string, shortFigure: string, figures?: string) => {
  expect(within(bar(name)).getByText(name)).toHaveClass('macro-name')
  expect(within(bar(name)).getByText(shortFigure)).toHaveClass('macro-figure')
  if (figures !== undefined) expect(bar(name)).toHaveAttribute('aria-valuetext', figures)
}

describe('DayScreen targets', () => {
  const expectCaloriesReads = (shortFigure: string, figures: string) =>
    expectMeterReads('Calories', shortFigure, figures)
  const expectMacroReads = (name: string, figures: string, shortFigure: string) =>
    expectMeterReads(name, shortFigure, figures)

  it('shows eaten and remaining against each Target', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 400))
    await log.create(entry('Rice', 'lunch', 12, 600))
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(2000), proteinG: grams(50), carbsG: grams(100), fatG: grams(20) })
    renderScreen({ log, targets })
    expect(bar('Calories')).toHaveAttribute('aria-valuenow', '1000')
    expect(bar('Calories')).toHaveAttribute('aria-valuemax', '2000')
    expectCaloriesReads('1000 kcal eaten', '1000 kcal eaten · 1000 kcal left')
    expectMacroReads('Protein', '20 g eaten · 30 g left', '20 / 50 g')
    expectMacroReads('Carbs', '40 g eaten · 60 g left', '40 / 100 g')
    expectMacroReads('Fat', '10 g eaten · 10 g left', '10 / 20 g')
  })

  it('shows only the total for a macro with no Target', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 400))
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(2000) })
    renderScreen({ log, targets })
    expectMacroReads('Protein', '10 g eaten', '10 g')
    expect(bar('Protein')).not.toHaveAttribute('aria-valuemax')
  })

  it('shows totals only when the Member has no Targets', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 400))
    renderScreen({ log })
    expectCaloriesReads('400 kcal eaten', '400 kcal eaten')
    expectMacroReads('Protein', '10 g eaten', '10 g')
    expectMacroReads('Carbs', '20 g eaten', '20 g')
    expectMacroReads('Fat', '5 g eaten', '5 g')
  })

  it('shows an over-target macro as over', async () => {
    const log = fakeLogStore()
    await log.create(entry('Feast', 'dinner', 19, 2500))
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(2000) })
    renderScreen({ log, targets })
    expectCaloriesReads('2500 kcal eaten', '2500 kcal eaten · 500 kcal over')
    expect(bar('Calories')).toHaveClass('over')
    expect(bar('Protein')).not.toHaveClass('over')
  })

  it('shows a macro name over its figure in the declared type and nowrap styles, with no bar when it has no Target', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 400))
    const targets = fakeTargetsPort()
    await targets.write({ proteinG: grams(50), fatG: grams(1) })
    renderScreen({ log, targets })
    expect(bar('Protein').querySelector('.ui-progress--determinate')).not.toBeNull()
    expect(bar('Carbs').querySelector('.ui-progress--determinate')).toBeNull()
    expect(bar('Fat')).toHaveClass('over')
    expect(bar('Protein')).not.toHaveClass('over')
    expect(cssRule('.macro-name')).toContain('var(--md-sys-typescale-label-medium-size)')
    expect(cssRule('.macro-name')).toContain('white-space: nowrap')
    expect(cssRule('.macro-figure')).toContain('var(--md-sys-typescale-body-medium-size)')
    expect(cssRule('.macro-figure')).toContain('white-space: nowrap')
    expect(cssRule('.macro-bar > div')).toContain('margin-top: auto')
  })

  it('says so when the Targets cannot be read', () => {
    const targets: TargetsPort = {
      subscribe: (_onChange, onError) => {
        onError(new Error('offline'))
        return () => {}
      },
      write: async () => {},
    }
    renderScreen({ targets })
    expect(screen.getByText('Targets unavailable.')).toBeInTheDocument()
  })
})

describe('DayScreen robustness', () => {

  it('rounds totals and differences for display', async () => {
    const log = fakeLogStore()
    const piece = (name: string) => ({
      ...entry(name, 'lunch', 12),
      nutrition: { kcal: kcal(100.04), proteinG: grams(0.1), carbsG: grams(0.2), fatG: grams(10) },
    })
    await log.create(piece('A'))
    await log.create(piece('B'))
    await log.create(piece('C'))
    const targets = fakeTargetsPort()
    await targets.write({ proteinG: grams(1), carbsG: grams(0.5) })
    renderScreen({ log, targets })
    expect(within(bar('Protein')).getByText('0.3 / 1 g')).toBeInTheDocument()
    expect(bar('Protein')).toHaveAttribute('aria-valuetext', '0.3 g eaten · 0.7 g left')
    expect(within(bar('Carbs')).getByText('0.6 / 0.5 g')).toBeInTheDocument()
    expect(bar('Carbs')).toHaveAttribute('aria-valuetext', '0.6 g eaten · 0.1 g over')
    expect(within(bar('Fat')).getByText('30 g')).toBeInTheDocument()
    expect(bar('Fat')).toHaveAttribute('aria-valuetext', '30 g eaten')
    expect(screen.getAllByText('1 serving · 100 kcal · 0.1 g protein')).toHaveLength(3)
  })

  it('renders no progress bar for a Target of 0', async () => {
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(0) })
    renderScreen({ targets })
    expectMeterReads('Calories', '0 kcal eaten')
    expect(bar('Calories').querySelector('[role="progressbar"]')).toBeNull()
  })

  it('says so, not "Nothing logged", when the Log cannot be read', () => {
    const log: LogStore = {
      ...fakeLogStore(),
      watchDay: (_start, _end, _onEntries, onError) => {
        onError?.(new Error('offline'))
        return () => {}
      },
    }
    renderScreen({ log })
    expect(screen.getByText('Log unavailable.')).toBeInTheDocument()
    expect(screen.queryByText('Nothing logged this day.')).not.toBeInTheDocument()
  })

  it('shows loading, not the empty state or the previous Day, until the snapshot arrives', () => {
    const base = fakeLogStore()
    const pending: Array<() => void> = []
    const log: LogStore = {
      ...base,
      watchDay: (start, end, onEntries, onError) => {
        let live = true
        pending.push(() => {
          if (live) base.watchDay(start, end, onEntries, onError)
        })
        return () => {
          live = false
        }
      },
    }
    renderScreen({ log })
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(screen.queryByText('Nothing logged this day.')).not.toBeInTheDocument()
    act(() => pending.splice(0).forEach((deliver) => deliver()))
    expect(screen.getByText('Nothing logged this day.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(screen.queryByRole('meter', { name: 'Calories' })).not.toBeInTheDocument()
  })
})

describe('DayScreen Today shortcut', () => {
  /** The Today shortcut: a button named Today that is not the Day heading's own. */
  const shortcut = () => screen.queryAllByRole('button', { name: 'Today' }).filter((button) => !button.closest('h2'))

  it('is absent on today', () => {
    renderScreen()
    expect(shortcut()).toHaveLength(0)
  })

  it('shows on any other Day and returns to today in one tap', () => {
    renderScreen()
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(shortcut()).toHaveLength(1)
    fireEvent.click(shortcut()[0]!)
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(shortcut()).toHaveLength(0)
  })
})

describe('DayScreen day picker', () => {
  const headingButton = () => within(screen.getByRole('heading', { level: 2 })).getByRole('button')

  it('opens the Day chosen from the picker the heading opens', () => {
    renderScreen()
    expect(screen.queryByLabelText('Pick a day')).toBeNull()
    fireEvent.click(headingButton())
    const picker = screen.getByLabelText('Pick a day')
    expect(picker).toHaveAttribute('max', '2026-03-10')
    fireEvent.change(picker, { target: { value: '2026-03-01' } })
    expect(screen.getByRole('heading', { name: 'Sun 1 Mar' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Pick a day')).toBeNull()
  })

  it('ignores the intermediate values typed on the way to a Day', () => {
    renderScreen()
    fireEvent.click(headingButton())
    fireEvent.input(screen.getByLabelText('Pick a day'), { target: { value: '0002-03-10' } })
    expect(screen.getByLabelText('Pick a day')).toBeInTheDocument()
  })

  it('marks the heading as a control with a caret and keeps its name', () => {
    renderScreen()
    expect(headingButton()).toHaveAccessibleName('Today')
    expect(within(headingButton()).getByTestId('day-caret')).toBeInTheDocument()
  })

  it('keeps the heading rendered while the picker is open', () => {
    renderScreen()
    fireEvent.click(headingButton())
    expect(screen.getByLabelText('Pick a day')).toBeInTheDocument()
    expect(headingButton()).toHaveAccessibleName('Today')
  })

  it('closes the picker on Escape and keeps the viewed Day', () => {
    renderScreen()
    fireEvent.click(headingButton())
    fireEvent.keyDown(screen.getByLabelText('Pick a day'), { key: 'Escape' })
    expect(screen.queryByLabelText('Pick a day')).toBeNull()
    expect(headingButton()).toHaveAccessibleName('Today')
  })

  it('closes the picker when the native popup is dismissed', () => {
    renderScreen()
    fireEvent.click(headingButton())
    fireEvent(screen.getByLabelText('Pick a day'), new Event('cancel'))
    expect(screen.queryByLabelText('Pick a day')).toBeNull()
  })

  it('leaves the input visible where the native picker cannot be shown', () => {
    renderScreen()
    fireEvent.click(headingButton())
    expect(screen.getByLabelText('Pick a day')).toHaveClass('day-picker-inline')
  })

  it('asks for the native picker again on every tap of the heading', () => {
    const showPicker = vi.fn()
    HTMLInputElement.prototype.showPicker = showPicker
    try {
      renderScreen()
      fireEvent.click(headingButton())
      fireEvent.click(headingButton())
      expect(showPicker).toHaveBeenCalledTimes(2)
    } finally {
      delete (HTMLInputElement.prototype as Partial<HTMLInputElement>).showPicker
    }
  })

  it('closes the picker when it is cleared and keeps the viewed Day', () => {
    renderScreen()
    fireEvent.click(headingButton())
    fireEvent.change(screen.getByLabelText('Pick a day'), { target: { value: '' } })
    expect(screen.queryByLabelText('Pick a day')).toBeNull()
    expect(headingButton()).toHaveAccessibleName('Today')
  })

  it('opens the native picker when the heading is tapped', () => {
    const showPicker = vi.fn()
    HTMLInputElement.prototype.showPicker = showPicker
    try {
      renderScreen()
      fireEvent.click(headingButton())
      expect(showPicker).toHaveBeenCalledTimes(1)
    } finally {
      delete (HTMLInputElement.prototype as Partial<HTMLInputElement>).showPicker
    }
  })
})

describe('DayScreen swipe', () => {
  const swipe = (from: number, to: number, dy = 0) => {
    const area = screen.getByRole('heading', { level: 2 }).closest('section')!
    fireEvent.touchStart(area, { changedTouches: [{ clientX: from, clientY: 100 }] })
    fireEvent.touchEnd(area, { changedTouches: [{ clientX: to, clientY: 100 + dy }] })
  }

  it('moves one Day either way', () => {
    renderScreen()
    swipe(50, 250)
    expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeInTheDocument()
    swipe(250, 50)
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })

  it('stays on today when swiping to the future', () => {
    renderScreen()
    swipe(250, 50)
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })

  it('ignores short and mostly vertical drags', () => {
    renderScreen()
    swipe(100, 130)
    swipe(50, 250, 300)
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })
})

describe('DayScreen swipe slide', () => {
  const area = () => screen.getByRole('heading', { level: 2 }).closest('section')!
  const slide = () => area().querySelector('.day-slide')!
  const swipe = (from: number, to: number) => {
    fireEvent.touchStart(area(), { changedTouches: [{ clientX: from, clientY: 100 }] })
    fireEvent.touchEnd(area(), { changedTouches: [{ clientX: to, clientY: 100 }] })
  }
  // jsdom has no AnimationEvent and no onanimationend, so Preact listens for 'AnimationEnd' there; the name is put on a plain event.
  const animationEnd = (animationName: string) => {
    act(() => {
      slide().dispatchEvent(Object.assign(new Event('AnimationEnd', { bubbles: true }), { animationName }))
    })
  }
  const slid = () => screen.findByText('Nothing logged this day.')

  it('brings the earlier Day in from the left when dragging right, and the next from the right when dragging left', async () => {
    renderScreen()
    swipe(50, 250)
    await slid()
    expect(slide()).toHaveAttribute('data-slide', 'from-left')
    swipe(250, 50)
    await slid()
    expect(slide()).toHaveAttribute('data-slide', 'from-right')
  })

  it('waits for the new Day entries before sliding', () => {
    renderScreen({ log: { ...fakeLogStore(), watchDay: () => () => {} } })
    swipe(50, 250)
    expect(slide()).not.toHaveAttribute('data-slide')
  })

  it('slides again for a second swipe the same way', async () => {
    renderScreen()
    swipe(50, 250)
    await slid()
    const first = slide()
    swipe(50, 250)
    await slid()
    expect(slide()).not.toBe(first)
    expect(slide()).toHaveAttribute('data-slide', 'from-left')
  })

  it('does not slide when the swipe leaves the Day as it was, or when a chevron or Today changes it', async () => {
    renderScreen()
    swipe(250, 50)
    expect(slide()).not.toHaveAttribute('data-slide')
    swipe(50, 250)
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    await slid()
    expect(slide()).not.toHaveAttribute('data-slide')
    swipe(50, 250)
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    await slid()
    expect(slide()).not.toHaveAttribute('data-slide')
  })

  it('clears the slide when the slide animation ends, but not for another animation', async () => {
    renderScreen()
    swipe(50, 250)
    await slid()
    animationEnd('indicator-spin')
    expect(slide()).toHaveAttribute('data-slide', 'from-left')
    animationEnd('day-slide-from-left')
    expect(slide()).not.toHaveAttribute('data-slide')
  })

  it('animates the Day content but not the Log button, and drops the animation under reduced motion', () => {
    expect(cssRule('.day-slide[data-slide="from-left"]')).toMatch(/animation:\s*day-slide-from-left/)
    expect(cssRule('.day-slide[data-slide="from-right"]')).toMatch(/animation:\s*day-slide-from-right/)
    expect(cssRuleInMedia('(prefers-reduced-motion: reduce)', '.day-slide[data-slide]')).toMatch(/animation:\s*none/)
  })
})

describe('DayScreen touch handling', () => {
  it('leaves horizontal swipes to the app: pan-y', () => {
    expect(cssRule('.day-screen')).toMatch(/touch-action:\s*pan-y/)
  })
})

describe('DayScreen swipe gestures that are not swipes', () => {
  it('ignores a cancelled touch and a multi-touch pinch', () => {
    renderScreen()
    const area = screen.getByRole('heading', { level: 2 }).closest('section')!
    fireEvent.touchStart(area, { changedTouches: [{ clientX: 50, clientY: 100 }] })
    fireEvent.touchCancel(area)
    fireEvent.touchEnd(area, { changedTouches: [{ clientX: 250, clientY: 100 }] })
    fireEvent.touchStart(area, {
      touches: [{ clientX: 50, clientY: 100 }, { clientX: 90, clientY: 100 }],
      changedTouches: [{ clientX: 50, clientY: 100 }],
    })
    fireEvent.touchEnd(area, { changedTouches: [{ clientX: 250, clientY: 100 }] })
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })
})

describe('DayScreen Log in reach', () => {
  it('shows Log as an extended FAB with no sticky strip', () => {
    const { container } = renderScreen()
    const log = screen.getByRole('button', { name: 'Log' })
    expect(log).toHaveClass('ui-fab', 'ui-fab--extended')
    expect(log.parentElement).toHaveClass('screen', 'day-screen')
    expect(log).toHaveTextContent('Log')
    expect(container.querySelector('.day-log-bar')).toBeNull()
  })

  it('leaves room under the last row for the FAB', () => {
    expect(cssRule('.screen:has(> .ui-fab)')).toContain('padding-block-end: calc(3.5rem + 2 * var(--md-sys-spacing-4))')
  })

  it('leaves the Today shortcut where it is on wide windows', () => {
    renderScreen()
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    const today = screen.getAllByRole('button', { name: 'Today' }).find((button) => !button.closest('h2'))!
    expect(matchesWideRule(today)).toBe(false)
  })
})

describe('DayScreen summary card', () => {
  it('sets calories remaining as a headline with a label caption on a card', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 400))
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(910) })
    const { container } = renderScreen({ log, targets })
    const card = container.querySelector('.day-summary')
    expect(card).not.toBeNull()
    const figure = card!.querySelector('.summary-figure')
    expect(figure).toHaveTextContent('510')
    expect(card!.querySelector('.summary-caption')).toHaveTextContent('kcal left')
    expect(cssRule('.day-summary')).toContain('background: var(--md-sys-color-surface-container-highest)')
    expect(cssRule('.summary-figure')).toContain('var(--md-sys-typescale-display-small-size)')
    expect(cssRule('.summary-figure')).toContain('var(--md-sys-typescale-display-small-line-height)')
    expect(cssRule('.summary-caption')).toContain('var(--md-sys-typescale-label-medium-size)')
  })

  it('names calories over target, and leaves eaten to the Calories row without one', async () => {
    const log = fakeLogStore()
    await log.create(entry('Feast', 'dinner', 19, 2500))
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(2000) })
    const over = renderScreen({ log, targets })
    expect(over.container.querySelector('.summary-figure')).toHaveTextContent('500')
    expect(over.container.querySelector('.summary-caption')).toHaveTextContent('kcal over')
    over.unmount()
    const none = renderScreen({ log })
    expect(none.container.querySelector('.summary-headline')).toBeNull()
    expect(none.container.textContent?.match(/2500 kcal eaten/g)).toHaveLength(1)
  })

  it('shows no headline once Targets have loaded with Calories cleared and the macros set', async () => {
    const log = fakeLogStore()
    await log.create(entry('Feast', 'dinner', 19, 2500))
    const targets = fakeTargetsPort()
    await targets.write({ proteinG: grams(50) })
    const { container } = renderScreen({ log, targets })
    await waitFor(() => expect(screen.getByRole('meter', { name: 'Protein' })).toHaveAttribute('aria-valuemax', '50'))
    expect(container.querySelector('.summary-headline')).toBeNull()
    expect(container.textContent?.match(/2500 kcal eaten/g)).toHaveLength(1)
  })
})

describe('DayScreen summary layout', () => {
  it('lays the three macros in a row inside the card, below calories', () => {
    const { container } = renderScreen()
    const card = container.querySelector('.day-summary')!
    const row = card.querySelector('.macro-row')!
    expect(within(row as HTMLElement).getAllByRole('meter').map((meter) => meter.getAttribute('aria-label'))).toEqual([
      'Protein',
      'Carbs',
      'Fat',
    ])
    const calories = within(card as HTMLElement).getByRole('meter', { name: 'Calories' })
    expect(calories.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(row.contains(calories)).toBe(false)
  })

  it('leaves 16dp between the card and the first Meal Type heading', () => {
    expect(cssRule('.day-screen')).toContain('gap: var(--md-sys-spacing-2)')
    expect(cssRule('.day-screen .day-summary')).toContain('margin-bottom: calc(var(--md-sys-spacing-4) - var(--md-sys-spacing-2))')
  })

  it('keeps every row of the summary at least 8dp apart', () => {
    for (const selector of ['.day-summary', '.macro-row', '.macro-bar']) {
      expect(cssRule(selector)).toMatch(/gap: var\(--md-sys-spacing-(?:[2-9]|\d\d)\)/)
    }
  })
})

describe('DayScreen macro bars', () => {
  // The kit's progressbar is aria-hidden, so it is found through its meter and the kit's class, not by role.
  const indicator = (name: string) => screen.getByRole('meter', { name }).querySelector<HTMLElement>('.ui-progress--determinate')!
  const fill = (name: string) => indicator(name).querySelector<HTMLElement>('.ui-progress__active')!.style.width

  it("draws each bar with the kit's determinate indicator, not a <progress>", async () => {
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(2000) })
    const { container } = renderScreen({ targets })
    expect(indicator('Calories')).not.toBeNull()
    expect(container.querySelector('progress')).toBeNull()
  })

  it("draws an under-Target bar with the kit's stop-ended remaining track", async () => {
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(2000) })
    renderScreen({ targets })
    expect(indicator('Calories').querySelector('.ui-progress__remaining')).not.toBeNull()
  })

  it("keeps the kit's progressbar out of the accessibility tree", async () => {
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(2000) })
    renderScreen({ targets })
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.getByRole('meter', { name: 'Calories' })).toBeInTheDocument()
  })

  it('fills to eaten against Target, in error only when over', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 100))
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(200), proteinG: grams(1) })
    renderScreen({ log, targets })
    expect(fill('Calories')).toBe('50%')
    expect(indicator('Calories')).not.toHaveClass('ui-progress--exceeded')
    expect(indicator('Protein')).toHaveClass('ui-progress--exceeded')
  })

  it('caps an over-target bar at full and draws it in error', async () => {
    const log = fakeLogStore()
    await log.create(entry('Toast', 'breakfast', 8, 300))
    const targets = fakeTargetsPort()
    await targets.write({ kcal: kcal(200) })
    renderScreen({ log, targets })
    expect(fill('Calories')).toBe('100%')
    expect(indicator('Calories')).toHaveClass('ui-progress--exceeded')
  })

  it('leaves no .macro-bar progress rule in the stylesheet', () => {
    expect(hasRuleMatching(/\.macro-bar[^{]*progress/)).toBe(false)
  })
})

describe('DayScreen hydration', () => {
  beforeEach(resetSnackbar)

  function renderHydration(props: Partial<DayScreenProps> = {}) {
    return render(
      <>
        <Harness {...props} />
        <SnackbarHost />
      </>,
    )
  }

  it('shows the water drunk against the hydration Target', async () => {
    const targets = fakeTargetsPort()
    await targets.write({ hydrationMl: nutrition.milliliters(2500) })
    const water = fakeWaterLog()
    await water.create({ amountMl: nutrition.milliliters(1200), drankAt: NOW })
    renderHydration({ targets, water })
    expect(await screen.findByRole('button', { name: 'Hydration 1.2 / 2.5 L' })).toBeInTheDocument()
  })

  it('shows Hydration as a heading containing the toggle button, with the total beside it', async () => {
    renderHydration()
    const toggle = await screen.findByRole('button', { name: 'Hydration 0 L' })
    expect(screen.getByRole('heading', { name: /Hydration/ })).toContainElement(toggle)
    expect(within(toggle).getByText('0 L')).toBeInTheDocument()
  })

  it('logs a glass in one tap, and Undo removes it', async () => {
    renderHydration()
    fireEvent.click(await screen.findByRole('button', { name: 'Glass 200 ml' }))
    expect(await screen.findByRole('button', { name: 'Hydration 0.2 L' })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('button', { name: 'Hydration 0 L' })).toBeInTheDocument()
  })
})

describe('DayScreen hydration, Other amount', () => {
  it('asks for ml and logs that amount', async () => {
    render(<Harness />)
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }))
    fireEvent.input(screen.getByLabelText('Amount (ml)'), { target: { value: '330' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add water' }))
    expect(await screen.findByRole('button', { name: 'Hydration 0.33 L' })).toBeInTheDocument()
  })

  it('does not log an amount that is not a positive number', async () => {
    render(<Harness />)
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }))
    fireEvent.input(screen.getByLabelText('Amount (ml)'), { target: { value: '0' } })
    expect(screen.getByRole('button', { name: 'Add water' })).toBeDisabled()
  })
})

describe('DayScreen hydration, spacing', () => {
  it('lays the preset buttons out as a wrapping row with an 8dp gap', async () => {
    render(<Harness />)
    const other = await screen.findByRole('button', { name: 'Other' })
    expect(other.parentElement).toHaveClass('hydration-presets')
    const rule = cssRule('.day-screen .hydration-presets')
    expect(rule).toMatch(/display:\s*flex/)
    expect(rule).toMatch(/flex-wrap:\s*wrap/)
    expect(rule).toContain('gap: var(--md-sys-spacing-2)')
  })

  it('spaces the heading, the preset buttons and the list 8dp apart', async () => {
    render(<Harness />)
    const section = (await screen.findByRole('button', { name: 'Other' })).closest('section')!
    expect(section).toHaveClass('hydration')
    const rule = cssRule('.day-screen .hydration')
    expect(rule).toMatch(/display:\s*flex/)
    expect(rule).toMatch(/flex-direction:\s*column/)
    expect(rule).toContain('gap: var(--md-sys-spacing-2)')
  })

  it('puts the Other form on the 16dp stack', async () => {
    render(<Harness />)
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }))
    expect(screen.getByLabelText('Amount (ml)').closest('form')).toHaveClass('stack')
    expect(cssRule('.day-screen .hydration form')).toContain('margin-block-start: var(--md-sys-spacing-2)')
  })
})

describe('DayScreen hydration, the day\'s water entries', () => {
  it('lists the water entries from the Hydration line, and deleting one lowers the total', async () => {
    const water = fakeWaterLog()
    await water.create({ amountMl: nutrition.milliliters(200), drankAt: NOW })
    await water.create({ amountMl: nutrition.milliliters(946), drankAt: NOW })
    render(<Harness water={water} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Hydration 1.15 L' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete 946 ml' }))
    expect(await screen.findByRole('button', { name: 'Hydration 0.2 L' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete 946 ml' })).not.toBeInTheDocument()
  })

  it('keeps water out of the meals', async () => {
    const water = fakeWaterLog()
    await water.create({ amountMl: nutrition.milliliters(200), drankAt: NOW })
    render(<Harness water={water} />)
    expect(await screen.findByRole('button', { name: 'Hydration 0.2 L' })).toBeInTheDocument()
    expect(screen.getByText('Nothing logged this day.')).toBeInTheDocument()
  })
})

describe('DayScreen hydration, drinks', () => {
  it('counts a drink Log Entry\'s volume with the water', async () => {
    const log = fakeLogStore()
    await log.create({ ...entry('Cola', 'snack', 15), servings: servings(2), mlPerServing: nutrition.milliliters(330) })
    const water = fakeWaterLog()
    await water.create({ amountMl: nutrition.milliliters(200), drankAt: NOW })
    render(<Harness log={log} water={water} />)
    expect(await screen.findByRole('button', { name: 'Hydration 0.86 L' })).toBeInTheDocument()
  })

  it('follows an edit of a drink entry\'s Servings', async () => {
    const log = fakeLogStore()
    await log.create({ ...entry('Cola', 'snack', 15), servings: servings(2), mlPerServing: nutrition.milliliters(330) })
    render(<Harness log={log} />)
    expect(await screen.findByRole('button', { name: 'Hydration 0.66 L' })).toBeInTheDocument()
    const [cola] = await log.recent(1)
    await log.update(cola!, { servings: servings(3) })
    expect(await screen.findByRole('button', { name: 'Hydration 0.99 L' })).toBeInTheDocument()
  })
})
