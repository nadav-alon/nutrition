import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { nutrition } from 'data-platform'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeLogStore } from './fake-log-store.ts'
import { chooseInDiscardDialog, discardDialog, expectNotOnDialogEntry, noDialogOpen, stateWhenCalled } from '../test/discard-dialog.ts'
import { expectOneBackInAppBar, renderInAppBar } from '../test/render-in-app-bar.tsx'
import { closingTheTabIsWarned } from '../test/unload-warning.ts'
import { expectMealType, pickMealType } from '../test/meal-type-field.ts'
import { cssRule, matchesWideRule } from '../test/css-rule.ts'
import { LogEntryScreen } from './LogEntryScreen.tsx'
import { schnitzel } from './log-store.contract.ts'
import type { LogEntry, NewLogEntry } from './log-store.ts'

/** The latest instant a Date can hold: an upper bound that includes every entry. */
const END_OF_TIME = new Date(8.64e15)

/** A fake store holding the schnitzel entry, with the entry as the screen is handed it. */
async function setup(logged: NewLogEntry = schnitzel) {
  const store = fakeLogStore()
  const id = await store.create(logged)
  const entry: LogEntry = { ...logged, id }
  const onDone = vi.fn()
  const view = renderInAppBar(<LogEntryScreen store={store} entry={entry} onDone={onDone} />)
  render(<SnackbarHost />)
  const stored = () => {
    let latest: readonly LogEntry[] = []
    store.watchDay(new Date(0), END_OF_TIME, (entries) => (latest = entries))()
    return latest[0]
  }
  return { store, entry, onDone, stored, ...view }
}

beforeEach(resetSnackbar)
afterEach(() => vi.restoreAllMocks())

describe('LogEntryScreen', () => {
  it('has one Back, as an arrow in the app bar', async () => {
    await setup()
    expectOneBackInAppBar()
  })

  it('shows the entry name and Nutrition totals as text, not inputs', async () => {
    await setup()
    const heading = screen.getByRole('heading', { name: 'Schnitzel plate', level: 2 })
    expect(screen.getByRole('heading', { level: 2 })).toBe(heading)
    expect(screen.getByText('650 kcal')).toBeInTheDocument()
    expect(screen.getByText('30 g', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('70 g', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('25 g', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.queryByLabelText(/name/i)).toBeNull()
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
    expect(screen.getAllByRole('spinbutton')).toEqual([screen.getByLabelText('Servings')])
  })

  it('rescales the Nutrition grid live as Servings change, and restores it while Servings are invalid', async () => {
    await setup()
    const expectGrid = (kcal: string, protein: string, carbs: string, fat: string) => {
      expect(screen.getByText(kcal)).toBeInTheDocument()
      for (const grams of [protein, carbs, fat]) expect(screen.getByText(grams, { selector: 'dd' })).toBeInTheDocument()
    }
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '3' } })
    expectGrid('1300 kcal', '60 g', '140 g', '50 g')
    for (const invalid of ['0', '']) {
      fireEvent.input(screen.getByLabelText('Servings'), { target: { value: invalid } })
      expectGrid('650 kcal', '30 g', '70 g', '25 g')
      fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '3' } })
      expectGrid('1300 kcal', '60 g', '140 g', '50 g')
    }
  })

  it('marks an estimated entry Estimated beside its headline, and a measured one not', async () => {
    const view = await setup({ ...schnitzel, estimated: true })
    expect(screen.getByText('Estimated')).toHaveClass('estimated-mark')
    expect(screen.getByRole('heading', { level: 2 })).toHaveAccessibleName('Schnitzel plate')
    view.unmount()
    await setup()
    expect(screen.queryByText('Estimated')).not.toBeInTheDocument()
  })

  it('saves changed servings through update, so the totals rescale from the snapshot', async () => {
    const { stored, onDone } = await setup()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    const saved = stored()
    expect(saved?.servings).toBe(3)
    expect(saved?.nutrition.kcal).toBe(1300)
  })

  it('is not dirty on open for an entry eaten at a time with seconds', async () => {
    const { onDone } = await setup({ ...schnitzel, eatenAt: new Date('2026-03-10T12:30:45.678Z') })
    const confirm = vi.spyOn(window, 'confirm')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(confirm).not.toHaveBeenCalled()
    expect(onDone).toHaveBeenCalled()
  })

  it('keeps the eaten time to the second when only servings change', async () => {
    const eatenAt = new Date('2026-03-10T12:30:45.678Z')
    const { stored, onDone } = await setup({ ...schnitzel, eatenAt })
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect((stored())?.eatenAt).toEqual(eatenAt)
  })

  it('does not save servings that are not positive', async () => {
    await setup()
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '0' } })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent(/positive/i)
  })
})

describe('LogEntryScreen totals', () => {
  it('rounds the four totals for display', async () => {
    await setup({ ...schnitzel, nutrition: { kcal: nutrition.kcal(650.04), proteinG: nutrition.grams(30.26), carbsG: nutrition.grams(70.0000001), fatG: nutrition.grams(25.5) } })
    const totals = [...document.querySelectorAll('dd')].map((dd) => dd.textContent)
    expect(totals).toEqual(['650 kcal', '30.3 g', '70 g', '25.5 g'])
  })
})

describe('LogEntryScreen in-flight guard', () => {
  it('sends one update for a double submit and disables Save and Delete while saving', async () => {
    const { store, onDone } = await setup()
    let finish: () => void = () => {}
    const update = vi.spyOn(store, 'update').mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)))
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '3' } })
    const form = screen.getByRole('button', { name: 'Save' }).closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(update).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
    finish()
    await waitFor(() => expect(onDone).toHaveBeenCalled())
  })

  it('re-enables Save and Delete after a failed save', async () => {
    const { store } = await setup()
    vi.spyOn(store, 'update').mockRejectedValue(new Error('boom'))
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()
  })

  it('sends one softDelete for a double Delete and disables Save and Delete while deleting', async () => {
    const { store, onDone } = await setup()
    let finish: () => void = () => {}
    const softDelete = vi.spyOn(store, 'softDelete').mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)))
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '3' } })
    const del = screen.getByRole('button', { name: 'Delete' })
    fireEvent.click(del)
    fireEvent.click(del)
    expect(softDelete).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    finish()
    await waitFor(() => expect(onDone).toHaveBeenCalled())
  })

  it('re-enables Save and Delete after a failed delete', async () => {
    const { store } = await setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.spyOn(store, 'softDelete').mockRejectedValue(new Error('boom'))
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()
  })
})

describe('LogEntryScreen Meal Type and eaten time', () => {
  it('saves a changed Meal Type', async () => {
    const { stored, onDone } = await setup()
    expectMealType('Lunch')
    pickMealType('Snack')
    expectMealType('Snack')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect((stored())?.mealType).toBe('snack')
  })

  it('keeps the chosen Meal Type when the eaten time moves from the breakfast band into the dinner band', async () => {
    const { stored, onDone } = await setup()
    // The entry starts at 08:30 local (the breakfast band) as lunch; 19:00 would be guessed as dinner,
    // but the Member's lunch stands.
    fireEvent.input(screen.getByLabelText('Eaten at'), { target: { value: '2026-03-10T19:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    const saved = stored()
    expect(saved?.eatenAt).toEqual(new Date('2026-03-10T19:00'))
    expect(saved?.mealType).toBe('lunch')
  })

  it('does not save an eaten time that is cleared', async () => {
    await setup()
    fireEvent.input(screen.getByLabelText('Eaten at'), { target: { value: '' } })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('shows the eaten-time error for an invalid eaten time', async () => {
    await setup()
    fireEvent.input(screen.getByLabelText('Eaten at'), { target: { value: '' } })
    expect(screen.getByText('Enter the time you ate it.')).toBeInTheDocument()
  })
})

describe('LogEntryScreen delete', () => {
  it('soft deletes at once, with no dialog, and returns to the Day', async () => {
    const { onDone, stored } = await setup()
    const confirm = vi.spyOn(window, 'confirm')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(confirm).not.toHaveBeenCalled()
    expect(noDialogOpen()).toBe(true)
    expect(stored()).toBeUndefined()
  })

  it('deletes with pending edits without asking anything', async () => {
    const { onDone, stored } = await setup()
    const confirm = vi.spyOn(window, 'confirm')
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(confirm).not.toHaveBeenCalled()
    expect(noDialogOpen()).toBe(true)
    expect(stored()).toBeUndefined()
  })

  it('offers Undo in a snackbar, which brings the entry back as it was', async () => {
    const { onDone, stored, entry } = await setup()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(await screen.findByText('Deleted Schnitzel plate')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(stored()).toEqual(entry))
  })

  it('reports a failed Undo on the snackbar', async () => {
    const { store, onDone } = await setup()
    vi.spyOn(store, 'restore').mockRejectedValue(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('offline')).toBeInTheDocument()
  })

  it('shows the error and stays on the entry when the delete fails', async () => {
    const { store, onDone } = await setup()
    vi.spyOn(store, 'softDelete').mockRejectedValue(new Error('boom'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('boom')
    expect(onDone).not.toHaveBeenCalled()
    expect(screen.queryByText('Deleted Schnitzel plate')).toBeNull()
  })

  it('sits more than 16px from Save', () => {
    expect(cssRule('.destructive-action')).toMatch(/margin-block-start:\s*(?:1[7-9]|[2-9]\d|\d{3,})px/)
  })

  it('places Delete at the end edge on wide windows, by the shared destructive-action rule', async () => {
    await setup()
    const wrapper = screen.getByRole('button', { name: 'Delete' }).parentElement
    expect(wrapper).toHaveClass('destructive-action')
    expect(matchesWideRule(wrapper as Element)).toBe(true)
  })
})

describe('LogEntryScreen leaving', () => {
  it('leaves at once when nothing changed', async () => {
    const { onDone } = await setup()
    const confirm = vi.spyOn(window, 'confirm')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(confirm).not.toHaveBeenCalled()
    expect(noDialogOpen()).toBe(true)
    expect(onDone).toHaveBeenCalled()
  })

  it("asks 'Discard changes?' before leaving with unsaved changes", async () => {
    const { onDone } = await setup()
    const confirm = vi.spyOn(window, 'confirm')
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    const dialog = discardDialog()
    expect(within(dialog).getByRole('button', { name: 'Keep editing' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Discard' })).toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('keeps the edits when the Member chooses Keep editing', async () => {
    const { onDone } = await setup()
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    chooseInDiscardDialog('Keep editing')
    expect(noDialogOpen()).toBe(true)
    expect(onDone).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Servings')).toHaveValue(2)
  })

  it('leaves when the Member chooses Discard', async () => {
    const { onDone } = await setup()
    const stateAtLeave = stateWhenCalled(onDone)
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    chooseInDiscardDialog('Discard')
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expectNotOnDialogEntry(stateAtLeave())
  })

  it.each([
    ['servings of 0', 'Servings', '0'],
    ['cleared servings', 'Servings', ''],
    ['a cleared eaten time', 'Eaten at', ''],
  ])('asks before leaving with %s', async (_name, label, value) => {
    const { onDone } = await setup()
    fireEvent.input(screen.getByLabelText(label), { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(discardDialog()).toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('warns on page unload only while there are unsaved changes', async () => {
    await setup()
    expect(closingTheTabIsWarned()).toBe(false)
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '2' } })
    await waitFor(() => expect(closingTheTabIsWarned()).toBe(true))
  })
})

describe('LogEntryScreen nutrition facts', () => {
  it('labels each of the four facts in the shared grid', async () => {
    await setup()
    const terms = [...document.querySelectorAll('.nutrition-grid dt')].map((dt) => dt.textContent)
    expect(terms).toEqual(['Calories', 'Protein', 'Carbs', 'Fat'])
  })
})
