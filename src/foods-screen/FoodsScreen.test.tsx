import { useState } from 'preact/hooks'
import { nutrition } from 'data-platform'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Foods as FoodsPort } from '../foods/foods.ts'
import { fakeFoods } from '../foods/fake-foods.ts'
import { apple, listed, schnitzel } from '../foods/foods.contract.ts'
import { chooseInDiscardDialog, discardDialog, expectNotOnDialogEntry, noDialogOpen } from '../test/discard-dialog.ts'
import { expectNoBack, expectOneBackInAppBar, renderInAppBar } from '../test/render-in-app-bar.tsx'
import { closingTheTabIsWarned } from '../test/unload-warning.ts'
import { cssRule, matchesWideRule } from '../test/css-rule.ts'
import { expectKitCheckbox } from '../test/kit-checkbox.ts'
import { clearKitSearchBar, expectKitSearchBar } from '../test/kit-search-bar.ts'
import { FoodsScreen } from './FoodsScreen.tsx'

/** The FoodsScreen with the open form kept in state, as the router keeps it in the URL. */
function Foods({ foods: port }: { foods: FoodsPort }) {
  const [form, setForm] = useState<'new' | nutrition.FoodId | undefined>()
  return <FoodsScreen foods={port} form={form} onOpenForm={setForm} onCloseForm={() => setForm(undefined)} />
}

describe('FoodsScreen list', () => {
  it('lists live Foods by name with place and per-Serving kcal and protein, and marks Estimated ones', async () => {
    const foods = fakeFoods()
    await foods.add(schnitzel)
    await foods.add(apple)
    renderInAppBar(<Foods foods={foods} />)
    const items = await screen.findAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Apple')
    expect(items[0]).toHaveTextContent('95 kcal · 0.5 g protein')
    expect(items[0]).not.toHaveTextContent('Estimated')
    expect(items[1]).toHaveTextContent('Canteen schnitzel')
    expect(items[1]).toHaveTextContent('Work canteen · 620 kcal · 34 g protein')
    expect(items[1]).toHaveTextContent('Estimated')
    expect(within(items[1]).getByText('Estimated')).toHaveClass('estimated-mark')
    const rule = cssRule('.estimated-mark')
    expect(rule).toContain('color: var(--md-sys-color-on-surface-variant)')
    expect(rule).toContain('var(--md-sys-typescale-label-small-size)')
    expect(rule).toContain('var(--md-sys-typescale-label-small-line-height)')
    expect(rule).toContain('var(--md-sys-typescale-label-small-weight)')
    expect(rule).toContain('var(--md-sys-typescale-label-small-tracking)')
  })

  it('rounds the kcal and protein of a row to one decimal', async () => {
    const foods = fakeFoods()
    await foods.add({ ...apple, perServing: { ...apple.perServing, kcal: nutrition.kcal(95.04), proteinG: nutrition.grams(12.34) } })
    renderInAppBar(<Foods foods={foods} />)
    expect(await screen.findByText('95 kcal · 12.3 g protein')).toBeInTheDocument()
  })

  it('says so when there are no Foods', async () => {
    renderInAppBar(<Foods foods={fakeFoods()} />)
    expect(await screen.findByText('No Foods yet.')).toBeInTheDocument()
  })

  it('shows a listing failure', async () => {
    const foods: FoodsPort = {
      ...fakeFoods(),
      watch(_listener, onError) {
        onError?.(new Error('boom'))
        return () => {}
      },
    }
    renderInAppBar(<Foods foods={foods} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('boom')
  })
})

describe('FoodsScreen search', () => {
  async function searched(query: string) {
    const foods = fakeFoods()
    await foods.add(schnitzel)
    await foods.add(apple)
    renderInAppBar(<Foods foods={foods} />)
    await screen.findAllByRole('listitem')
    fireEvent.input(screen.getByLabelText('Search foods'), { target: { value: query } })
  }

  it('searches through the kit search bar, and clearing it restores the list', async () => {
    await searched('APP')
    expectKitSearchBar(screen.getByLabelText('Search foods'))
    expect(screen.getByLabelText('Search foods')).toHaveAttribute('placeholder', 'Search foods')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    clearKitSearchBar()
    expect(screen.getByLabelText('Search foods')).toHaveValue('')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('filters by name, ignoring case', async () => {
    await searched('APP')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('listitem')).toHaveTextContent('Apple')
  })

  it('filters by place', async () => {
    await searched('canteen')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('listitem')).toHaveTextContent('Canteen schnitzel')
  })

  it('says so when nothing matches', async () => {
    await searched('pizza')
    expect(screen.queryByRole('listitem')).toBeNull()
    expect(screen.getByText('No Foods match.')).toBeInTheDocument()
  })
})

function fill(label: string, value: string) {
  fireEvent.input(screen.getByLabelText(label), { target: { value } })
}

/** The Per serving subheading is followed directly by Calories, Protein, Carbs and Fat, in that order. */
function expectPerServingSubheading() {
  let next = screen.getByRole('heading', { name: 'Per serving' }).nextElementSibling
  for (const label of ['Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)']) {
    expect(next?.contains(screen.getByLabelText(label))).toBe(true)
    next = next?.nextElementSibling ?? null
  }
}

function fillNutrition(kcal: string, protein: string, carbs: string, fat: string) {
  fill('Calories (kcal)', kcal)
  fill('Protein (g)', protein)
  fill('Carbs (g)', carbs)
  fill('Fat (g)', fat)
}

describe('FoodsScreen add', () => {
  it('shows Add food as an extended FAB, a direct child of the screen', async () => {
    const foods = fakeFoods()
    await foods.add(apple)
    renderInAppBar(<Foods foods={foods} />)
    const add = await screen.findByRole('button', { name: 'Add food' })
    expect(add).toHaveClass('ui-fab', 'ui-fab--extended')
    expect(add.parentElement).toHaveClass('foods')
  })

  it('puts a Per serving subheading directly above the four nutrition fields', async () => {
    renderInAppBar(<Foods foods={fakeFoods()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    expectPerServingSubheading()
  })

  it('aligns Save to the end on wide windows', async () => {
    renderInAppBar(<Foods foods={fakeFoods()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    expect(matchesWideRule(screen.getByRole('button', { name: 'Save' }))).toBe(true)
  })

  it('saves a new Food from the form and returns to the list showing it', async () => {
    const foods = fakeFoods()
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    fill('Name', ' Falafel ')
    fill('Place (optional)', 'Corner stall')
    fill('Serving label (optional)', '1 pita')
    fillNutrition('450', '15', '55', '18')
    fireEvent.click(screen.getByLabelText('Estimated'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const row = await screen.findByRole('listitem')
    expect(row).toHaveTextContent('Falafel')
    expect(row).toHaveTextContent('Corner stall · 450 kcal · 15 g protein')
    expect(row).toHaveTextContent('Estimated')
    expect(await listed(foods)).toEqual([
      expect.objectContaining({
        name: 'Falafel',
        place: 'Corner stall',
        servingLabel: '1 pita',
        perServing: { kcal: 450, proteinG: 15, carbsG: 55, fatG: 18 },
        estimated: true,
      }),
    ])
  })

  it('saves a Drink with its ml per Serving, and leaves the field off a Food that is not one', async () => {
    const foods = fakeFoods()
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    fill('Name', 'Cola')
    fillNutrition('139', '0', '35', '0')
    fill('ml per Serving (optional)', '330')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('listitem')
    expect(await listed(foods)).toEqual([expect.objectContaining({ name: 'Cola', mlPerServing: 330 })])
  })

  it('shows every message when Save is tapped on an empty form', async () => {
    const foods = fakeFoods()
    const add = vi.spyOn(foods, 'add')
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Enter a name.')).toBeInTheDocument()
    expect(screen.getAllByText('Enter a number, zero or more.')).toHaveLength(4)
    expect(add).not.toHaveBeenCalled()
  })

  it('blocks saving an ml per Serving that is not above zero', async () => {
    const foods = fakeFoods()
    const add = vi.spyOn(foods, 'add')
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    fill('Name', 'Cola')
    fillNutrition('139', '0', '35', '0')
    fill('ml per Serving (optional)', '0')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByLabelText('ml per Serving (optional)')).toBeInvalid()
    expect(add).not.toHaveBeenCalled()
  })

  it('leaves out an empty place and serving label', async () => {
    const foods = fakeFoods()
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    fill('Name', 'Apple')
    fillNutrition('95', '0', '25', '0')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('listitem')
    const [food] = await listed(foods)
    expect(food).not.toHaveProperty('place')
    expect(food).not.toHaveProperty('servingLabel')
    expect(food?.estimated).toBe(false)
  })

  it.each([
    ['a missing name', () => fill('Name', ' '), 'Name'],
    ['a missing Nutrition value', () => fill('Fat (g)', ''), 'Fat (g)'],
    ['a negative Nutrition value', () => fill('Protein (g)', '-1'), 'Protein (g)'],
  ])('blocks saving with %s, with a message on that field', async (_name, spoil, label) => {
    const foods = fakeFoods()
    const add = vi.spyOn(foods, 'add')
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    fill('Name', 'Apple')
    fillNutrition('95', '0', '25', '0')
    spoil()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByLabelText(label)).toBeInvalid()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(add).not.toHaveBeenCalled()
  })

  it('keeps the form and says so when saving fails', async () => {
    const foods = fakeFoods()
    vi.spyOn(foods, 'add').mockRejectedValue(new Error('offline'))
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    fill('Name', 'Apple')
    fillNutrition('95', '0', '25', '0')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('offline'))
    expect(screen.getByLabelText('Name')).toHaveValue('Apple')
  })
})

describe('FoodsScreen Estimated control', () => {
  it('is the kit Checkbox', async () => {
    renderInAppBar(<Foods foods={fakeFoods()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    expectKitCheckbox(screen.getByLabelText('Estimated'))
  })
})

describe('FoodsScreen edit', () => {
  async function opened() {
    const foods = fakeFoods()
    await foods.add(schnitzel)
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: /Canteen schnitzel/ }))
    return foods
  }

  it('puts a Per serving subheading directly above the four nutrition fields', async () => {
    await opened()
    expectPerServingSubheading()
  })

  it('opens the same form prefilled with the Food', async () => {
    await opened()
    expect(screen.getByLabelText('Name')).toHaveValue('Canteen schnitzel')
    expect(screen.getByLabelText('Place (optional)')).toHaveValue('Work canteen')
    expect(screen.getByLabelText('Serving label (optional)')).toHaveValue('1 plate')
    expect(screen.getByLabelText('Calories (kcal)')).toHaveValue(620)
    expect(screen.getByLabelText('Protein (g)')).toHaveValue(34)
    expect(screen.getByLabelText('Carbs (g)')).toHaveValue(41)
    expect(screen.getByLabelText('Fat (g)')).toHaveValue(33)
    expect(screen.getByLabelText('Estimated')).toBeChecked()
  })

  it('saves the changes to that Food and returns to the list', async () => {
    const foods = await opened()
    fill('Name', 'School schnitzel')
    fill('Calories (kcal)', '580')
    fireEvent.click(screen.getByLabelText('Estimated'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const row = await screen.findByRole('listitem')
    expect(row).toHaveTextContent('School schnitzel')
    expect(row).toHaveTextContent('580 kcal')
    expect(row).not.toHaveTextContent('Estimated')
    expect(await listed(foods)).toHaveLength(1)
  })

  it('shows, changes and clears the ml per Serving of a Drink', async () => {
    const foods = fakeFoods()
    await foods.add({ ...apple, name: 'Cola', mlPerServing: nutrition.milliliters(330) })
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: /Cola/ }))
    expect(screen.getByLabelText('ml per Serving (optional)')).toHaveValue(330)
    fill('ml per Serving (optional)', '500')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('listitem')
    expect((await listed(foods))[0]?.mlPerServing).toBe(500)
    fireEvent.click(screen.getByRole('button', { name: /Cola/ }))
    fill('ml per Serving (optional)', '')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('listitem')
    expect((await listed(foods))[0]?.mlPerServing).toBeUndefined()
  })

  it('clears the place and serving label when they are emptied', async () => {
    const foods = await opened()
    fill('Place (optional)', '')
    fill('Serving label (optional)', '')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('listitem')
    const [food] = await listed(foods)
    expect(food?.place).toBeUndefined()
    expect(food?.servingLabel).toBeUndefined()
  })

  it('blocks saving invalid input as when adding', async () => {
    const foods = await opened()
    const edit = vi.spyOn(foods, 'edit')
    fill('Name', '')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByLabelText('Name')).toBeInvalid()
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name.')
    expect(edit).not.toHaveBeenCalled()
  })
})

describe('FoodsScreen delete', () => {
  beforeEach(resetSnackbar)

  async function opened() {
    const foods = fakeFoods()
    await foods.add(schnitzel)
    await foods.add(apple)
    renderInAppBar(<Foods foods={foods} />)
    render(<SnackbarHost />)
    fireEvent.click(await screen.findByRole('button', { name: /Canteen schnitzel/ }))
    return foods
  }

  it('places Delete by the shared rule that keeps it more than 16px from Save, at the end edge on wide windows', async () => {
    await opened()
    const wrapper = screen.getByRole('button', { name: 'Delete' }).parentElement
    expect(wrapper).toHaveClass('destructive-action')
    expect(wrapper?.parentElement).toHaveClass('food-form')
    expect(matchesWideRule(wrapper as Element)).toBe(true)
    expect(cssRule('.destructive-action')).toMatch(/margin-block-start:\s*(?:1[7-9]|[2-9]\d|\d{3,})px/)
  })

  it('offers no delete when adding', async () => {
    renderInAppBar(<Foods foods={fakeFoods()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })

  it('soft deletes the Food at once, with no confirm, and returns to the list without it', async () => {
    const foods = await opened()
    const confirm = vi.spyOn(window, 'confirm')
    const softDelete = vi.spyOn(foods, 'softDelete')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1))
    expect(screen.getByRole('listitem')).toHaveTextContent('Apple')
    expect(softDelete).toHaveBeenCalledOnce()
    expect(confirm).not.toHaveBeenCalled()
    expect(noDialogOpen()).toBe(true)
  })

  it('offers Undo in a snackbar, which brings the Food back', async () => {
    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Deleted Canteen schnitzel')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2))
    expect(screen.getByText('Canteen schnitzel')).toBeInTheDocument()
  })

  it('reports a failed Undo on the snackbar', async () => {
    const foods = await opened()
    vi.spyOn(foods, 'restore').mockRejectedValue(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('offline')).toBeInTheDocument()
  })

  it('ignores a second Delete while the first is in flight, and disables Save', async () => {
    const foods = await opened()
    let release: () => void = () => {}
    const softDelete = vi.spyOn(foods, 'softDelete').mockReturnValue(new Promise<void>((resolve) => (release = resolve)))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(softDelete).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    release()
  })

  it('keeps the form and says so when deleting fails', async () => {
    const foods = await opened()
    vi.spyOn(foods, 'softDelete').mockRejectedValue(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('offline'))
  })
})

describe('FoodsScreen back arrow', () => {
  it('has no Back in the list, and one in the form', async () => {
    const foods = fakeFoods()
    await foods.add(schnitzel)
    renderInAppBar(<Foods foods={foods} />)
    await screen.findByRole('listitem')
    expectNoBack()
    fireEvent.click(screen.getByRole('button', { name: 'Add food' }))
    expectOneBackInAppBar()
  })

  it('has one Back in the Edit food form', async () => {
    const foods = fakeFoods()
    await foods.add(schnitzel)
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: /Canteen schnitzel/ }))
    await screen.findByLabelText('Place (optional)')
    expectOneBackInAppBar()
  })

  it('has no Back when the list fails to load', async () => {
    const foods: FoodsPort = {
      ...fakeFoods(),
      watch(_listener, onError) {
        onError?.(new Error('boom'))
        return () => {}
      },
    }
    renderInAppBar(<Foods foods={foods} />)
    await screen.findByRole('alert')
    expectNoBack()
  })

  it('has no Back while the list loads', () => {
    renderInAppBar(<Foods foods={{ ...fakeFoods(), watch: () => () => {} }} />)
    expectNoBack()
  })

  it('has one Back on the Food form while the list loads', () => {
    renderInAppBar(<FoodsScreen foods={{ ...fakeFoods(), watch: () => () => {} }} form="new" onOpenForm={() => {}} onCloseForm={() => {}} />)
    expectOneBackInAppBar()
  })

  it('has one Back on the Food form when the list fails to load', async () => {
    const foods: FoodsPort = {
      ...fakeFoods(),
      watch(_listener, onError) {
        onError?.(new Error('boom'))
        return () => {}
      },
    }
    renderInAppBar(<FoodsScreen foods={foods} form="new" onOpenForm={() => {}} onCloseForm={() => {}} />)
    await screen.findByRole('alert')
    expectOneBackInAppBar()
  })

  it('has one Back when the Food is no longer there', async () => {
    renderInAppBar(<FoodsScreen foods={fakeFoods()} form={'gone' as nutrition.FoodId} onOpenForm={() => {}} onCloseForm={() => {}} />)
    await screen.findByText('That Food is no longer there.')
    expectOneBackInAppBar()
  })
})

describe('FoodsScreen leaving the form', () => {
  async function opened() {
    const foods = fakeFoods()
    await foods.add(schnitzel)
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: /Canteen schnitzel/ }))
  }

  it('goes back to the list without asking when nothing changed', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(confirm).not.toHaveBeenCalled()
    expect(noDialogOpen()).toBe(true)
    expect(await screen.findByRole('listitem')).toBeInTheDocument()
  })

  it("asks 'Discard changes?' before leaving with unsaved changes, and keeps the edits on Keep editing", async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await opened()
    fill('Place (optional)', 'Home')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    const dialog = discardDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
    expect(noDialogOpen()).toBe(true)
    expect(screen.getByLabelText('Place (optional)')).toHaveValue('Home')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('discards the changes when the Member chooses Discard', async () => {
    await opened()
    fill('Place (optional)', 'Home')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    chooseInDiscardDialog('Discard')
    expect(await screen.findByRole('listitem')).toHaveTextContent('Work canteen')
    expectNotOnDialogEntry(history.state)
  })

  it('counts a half-filled new Food as unsaved', async () => {
    renderInAppBar(<Foods foods={fakeFoods()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    fill('Name', 'Apple')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(discardDialog()).toBeInTheDocument()
  })

  it('counts unparseable text in a number field as unsaved, and blocks saving it', async () => {
    const foods = fakeFoods()
    const add = vi.spyOn(foods, 'add')
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    const field = screen.getByLabelText('Protein (g)')
    Object.defineProperty(field, 'validity', { value: { badInput: true }, configurable: true })
    fill('Protein (g)', '')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(discardDialog()).toBeInTheDocument()
    chooseInDiscardDialog('Keep editing')
    fill('Name', 'Apple')
    fill('Calories (kcal)', '95')
    fill('Carbs (g)', '25')
    fill('Fat (g)', '0')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(field).toBeInvalid()
    expect(add).not.toHaveBeenCalled()
  })

  it('raises the browser warning on unload only while there are unsaved changes', async () => {
    await opened()
    expect(closingTheTabIsWarned()).toBe(false)
    fill('Place (optional)', 'Home')
    await waitFor(() => expect(closingTheTabIsWarned()).toBe(true))
  })
})

describe('FoodsScreen Item link', () => {
  async function withItems() {
    const foods = fakeFoods()
    const rice = foods.addItem('Rice')
    foods.addItem('Beans')
    const schnitzelId = await foods.add(schnitzel)
    return { foods, rice, schnitzelId }
  }
  const optionNames = () => within(screen.getByLabelText('Item')).getAllByRole('option').map((option) => option.textContent)

  it('offers the live Items no other Food has, and none', async () => {
    const { foods, rice } = await withItems()
    await foods.add({ ...apple, itemId: rice })
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: /Canteen schnitzel/ }))
    expect(optionNames()).toEqual(['None', 'Beans'])
  })

  it('offers a Food its own Item', async () => {
    const { foods, rice, schnitzelId } = await withItems()
    await foods.edit(schnitzelId, { itemId: rice })
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: /Canteen schnitzel/ }))
    expect(optionNames()).toEqual(['None', 'Beans', 'Rice'])
    expect(screen.getByLabelText('Item')).toHaveValue(rice)
  })

  it('links the Food on save, and the list shows the Item', async () => {
    const { foods, rice, schnitzelId } = await withItems()
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: /Canteen schnitzel/ }))
    fireEvent.change(screen.getByLabelText('Item'), { target: { value: rice } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('listitem')).toHaveTextContent('Work canteen · 620 kcal · 34 g protein · Rice')
    expect((await listed(foods))[0]).toMatchObject({ id: schnitzelId, itemId: rice })
  })

  it('links a new Food', async () => {
    const { foods, rice } = await withItems()
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    fill('Name', 'Rice bowl')
    for (const label of ['Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)']) fill(label, '1')
    fireEvent.change(screen.getByLabelText('Item'), { target: { value: rice } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findAllByRole('listitem')
    expect((await listed(foods)).find((food) => food.name === 'Rice bowl')?.itemId).toBe(rice)
  })

  it('clears the link when None is chosen', async () => {
    const { foods, rice, schnitzelId } = await withItems()
    await foods.edit(schnitzelId, { itemId: rice })
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: /Canteen schnitzel/ }))
    fireEvent.change(screen.getByLabelText('Item'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('listitem')).not.toHaveTextContent('Rice')
    expect((await listed(foods))[0]?.itemId).toBeUndefined()
  })

  it('counts a changed Item as unsaved', async () => {
    const { foods, rice } = await withItems()
    renderInAppBar(<Foods foods={foods} />)
    fireEvent.click(await screen.findByRole('button', { name: /Canteen schnitzel/ }))
    fireEvent.change(screen.getByLabelText('Item'), { target: { value: rice } })
    fireEvent.click(screen.getByRole('button', { name: /back/i }))
    expect(discardDialog()).toBeInTheDocument()
  })
})
