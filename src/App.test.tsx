import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nutrition } from 'data-platform'
import { HealthRequestError, NotLinkedError } from './google-health/google-health.ts'
import type { NewLogEntry } from './log/log-store.ts'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { App, type AppPorts } from './App.tsx'
import { dayOf, previousDay } from './day.ts'
import { fakeFoods, type FakeFoods } from './foods/fake-foods.ts'
import { fakeItems } from './items/fake-items.ts'
import { fakeGoogleHealth, type FakeGoogleHealth } from './google-health/fake-google-health.ts'
import { fakeLogStore, type FakeLogStore } from './log/fake-log-store.ts'
import { servings } from './log/servings.ts'
import { fakeSettingsPort } from './settings/fake-settings-port.ts'
import { fakeWaterLog } from './water/fake-water-log.ts'
import { fakeTargetsPort } from './targets/fake-targets-port.ts'
import { chooseInDiscardDialog, discardDialog } from './test/discard-dialog.ts'
import { expectOneBackInAppBar } from './test/render-in-app-bar.tsx'
import { chooseInDiscardDialog, discardDialog, noDialogOpen } from './test/discard-dialog.ts'

const today = dayOf(new Date())

function ports(): AppPorts {
  return { log: fakeLogStore(), foods: fakeFoods(), items: fakeItems(), targets: fakeTargetsPort(), settings: fakeSettingsPort(), water: fakeWaterLog(), googleHealth: fakeGoogleHealth(), lookUpProduct: async () => undefined }
}

afterEach(() => {
  // A test that opened a Log URL with a returned Item must not leave it for the next.
  history.replaceState(null, '', '/')
})

beforeEach(() => {
  location.hash = ''
  resetSnackbar()
})

describe('App refused writes', () => {
  const rolledBack = 'A Log Entry could not be saved and was rolled back.'

  it('tells the Member on the Day when the server refuses a write', () => {
    const p = ports()
    const log = p.log as FakeLogStore
    render(<App {...p} />)
    act(() => log.refuseWrite())
    expect(screen.getByText(rolledBack)).toBeInTheDocument()
  })

  it('tells the Member on a screen other than the Day, where an offline write is refused later', () => {
    const p = ports()
    const log = p.log as FakeLogStore
    render(<App {...p} />)
    fireEvent.click(screen.getByRole('link', { name: 'Targets' }))
    act(() => log.refuseWrite())
    expect(screen.getByText(rolledBack)).toBeInTheDocument()
  })

  it('tells the Member when the server refuses a Food write', () => {
    const p = ports()
    const foods = p.foods as FakeFoods
    render(<App {...p} />)
    fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
    act(() => foods.refuseWrite())
    expect(screen.getByText('A change to a Food was refused and rolled back.')).toBeInTheDocument()
  })

  it('stops listening once the app is gone', () => {
    const p = ports()
    const log = p.log as FakeLogStore
    const unsubscribe = vi.fn()
    const original = log.watchRefusals
    const watch = vi.spyOn(log, 'watchRefusals').mockImplementation((onRefused) => {
      const stop = original(onRefused)
      return () => {
        unsubscribe()
        stop()
      }
    })
    const { unmount } = render(<App {...p} />)
    expect(watch).toHaveBeenCalled()
    unmount()
    expect(unsubscribe).toHaveBeenCalledTimes(watch.mock.calls.length)
  })
})

describe('App routes', () => {
  it("opens on today's Day", () => {
    render(<App {...ports()} />)
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })

  it('puts Day, Foods and Targets in the navigation only, leaving Log the one action in the Day', () => {
    render(<App {...ports()} />)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    for (const name of ['Day', 'Foods', 'Targets']) {
      expect(within(nav).getByRole('link', { name })).toBeInTheDocument()
      expect(screen.getAllByRole('link', { name })).toHaveLength(1)
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    const day = screen.getByRole('heading', { name: 'Today' }).closest('section')!
    expect(within(day).getByRole('button', { name: 'Log' })).toBeInTheDocument()
  })

  it('keeps the navigation on every screen and marks the current one', async () => {
    render(<App {...ports()} />)
    const nav = () => screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav()).getByRole('link', { name: 'Day' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(within(nav()).getByRole('link', { name: 'Foods' }))
    await screen.findByRole('button', { name: 'Add food' })
    expect(within(nav()).getByRole('link', { name: 'Foods' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(within(nav()).getByRole('link', { name: 'Targets' }))
    expect(location.hash).toBe('#/targets')
    expect(within(nav()).getByRole('link', { name: 'Targets' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav()).getByRole('link', { name: 'Foods' })).not.toHaveAttribute('aria-current')
    fireEvent.click(within(nav()).getByRole('link', { name: 'Day' }))
    expect(location.hash).toBe('#/')
    expect(within(nav()).getByRole('link', { name: 'Day' })).toHaveAttribute('aria-current', 'page')
  })

  it('keeps the top app bar to the account action on every screen', () => {
    render(<App {...ports()} />)
    for (const name of ['Foods', 'Targets', 'Day']) {
      fireEvent.click(screen.getByRole('link', { name }))
      const bar = document.querySelector<HTMLElement>('header.shell-top-bar')!
      expect(within(bar).queryByRole('link')).not.toBeInTheDocument()
      expect(within(bar).queryByRole('navigation')).not.toBeInTheDocument()
    }
  })

  it('keeps the viewed Day in the URL, so a refresh stays on it', () => {
    const first = render(<App {...ports()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(location.hash).toBe(`#/day/${previousDay(today)}`)
    first.unmount()
    render(<App {...ports()} />)
    expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeInTheDocument()
  })

  it('replaces the history entry when moving between Days, so back leaves the Day screen in one step', () => {
    render(<App {...ports()} />)
    const before = history.length
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(history.length).toBe(before)
  })

  it('leaves the Day screen in one back, however the Member moved between Days', async () => {
    location.hash = '#/foods'
    render(<App {...ports()} />)
    await screen.findByRole('button', { name: 'Add food' })
    history.pushState({ from: '#/foods' }, '', `#/day/${previousDay(today)}`)
    dispatchEvent(new PopStateEvent('popstate'))
    await screen.findByRole('button', { name: 'Previous day' })
    const before = history.length
    const heading = () => screen.getByRole('heading', { level: 2 })
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    const area = heading().closest('section')!
    fireEvent.touchStart(area, { changedTouches: [{ clientX: 250, clientY: 100 }] })
    fireEvent.touchEnd(area, { changedTouches: [{ clientX: 50, clientY: 100 }] })
    fireEvent.click(within(heading()).getByRole('button'))
    fireEvent.change(screen.getByLabelText('Pick a day'), { target: { value: previousDay(previousDay(today)) } })
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(history.length).toBe(before)
    history.back()
    await waitFor(() => expect(location.hash).toBe('#/foods'))
    await screen.findByRole('button', { name: 'Add food' })
  })

  it("leaves a route meaning today when the Member comes back to today's Day", () => {
    location.hash = `#/day/${today}/log`
    render(<App {...ports()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(location.hash).toBe('#/')
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })

  it('rewrites a dated hash that names today to the route meaning today', () => {
    location.hash = `#/day/${today}`
    render(<App {...ports()} />)
    expect(location.hash).toBe('#/')
  })

  it('leaves a route meaning today when Done returns through the real history from Log', async () => {
    location.hash = `#/day/${today}`
    render(<App {...ports()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Log' }))
    expect(location.hash).toBe(`#/day/${today}/log`)
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }))
    await waitFor(() => expect(location.hash).toBe('#/'))
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })

  it('returns to the Log list on system back from the Quick Entry step', async () => {
    render(<App {...ports()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Log' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Quick entry' }))
    history.back()
    expect(await screen.findByLabelText('Search foods')).toBeInTheDocument()
    expect(location.hash).toBe(`#/day/${today}/log`)
  })

  it('lands on the Day when a Quick Entry is saved from its own history entry', async () => {
    render(<App {...ports()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Log' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Quick entry' }))
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Apple' } })
    for (const label of ['Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)']) {
      fireEvent.input(screen.getByLabelText(label), { target: { value: '1' } })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(location.hash).toBe('')
  })

  describe('a double-tapped Save', () => {
    const toast: NewLogEntry = {
      name: 'Toast',
      source: { kind: 'quick' },
      nutrition: { kcal: nutrition.kcal(100), proteinG: nutrition.grams(1), carbsG: nutrition.grams(2), fatG: nutrition.grams(3) },
      servings: servings(1),
      mealType: 'breakfast',
      eatenAt: new Date(),
    }

    async function withProteinBar(p: AppPorts) {
      await p.foods.add({
        name: 'Protein bar',
        perServing: { kcal: nutrition.kcal(200), proteinG: nutrition.grams(20), carbsG: nutrition.grams(20), fatG: nutrition.grams(5) },
        estimated: false,
      })
    }

    it('ends on the Day from the Log confirm step, the stray second tap opening nothing', async () => {
      const p = ports()
      await withProteinBar(p)
      render(<App {...p} />)
      fireEvent.click(screen.getByRole('button', { name: 'Log' }))
      fireEvent.input(await screen.findByLabelText('Search foods'), { target: { value: 'pro' } })
      fireEvent.click(await screen.findByRole('button', { name: /Protein bar/ }))
      fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
      fireEvent.click(await screen.findByRole('button', { name: /Protein bar/ }))
      expect(location.hash).toBe('')
      expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    })

    it('ends on the Day from the Quick entry Save, the stray second tap opening nothing', async () => {
      render(<App {...ports()} />)
      fireEvent.click(screen.getByRole('button', { name: 'Log' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Quick entry' }))
      fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Apple' } })
      for (const label of ['Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)']) {
        fireEvent.input(screen.getByLabelText(label), { target: { value: '1' } })
      }
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      fireEvent.click(await screen.findByRole('button', { name: /Apple/ }))
      expect(location.hash).toBe('')
      expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    })

    it('ends on the Day from the Log Entry Save, the stray second tap opening nothing', async () => {
      const p = ports()
      await p.log.create(toast)
      render(<App {...p} />)
      fireEvent.click(await screen.findByText('Toast'))
      fireEvent.input(await screen.findByLabelText(/Servings/), { target: { value: '2' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      fireEvent.click(await screen.findByRole('button', { name: /Toast/ }))
      expect(location.hash).toBe('')
      expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    })

    it('lets taps through again once the window has ended', async () => {
      const p = ports()
      await p.log.create(toast)
      render(<App {...p} />)
      fireEvent.click(await screen.findByText('Toast'))
      fireEvent.input(await screen.findByLabelText(/Servings/), { target: { value: '2' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      await screen.findByRole('heading', { name: 'Today' })
      await waitFor(() => {
        fireEvent.click(screen.getByRole('button', { name: /Toast/ }))
        expect(location.hash).toMatch(/\/entry\//)
      })
    })

    it('does not swallow the tap after a back arrow', async () => {
      render(<App {...ports()} />)
      fireEvent.click(screen.getByRole('button', { name: 'Log' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Back' }))
      fireEvent.click(await screen.findByRole('link', { name: 'Foods' }))
      expect(location.hash).toBe('#/foods')
    })
  })

  it("leaves a route meaning today when stepping forward reaches today's Day", () => {
    location.hash = `#/day/${previousDay(today)}`
    render(<App {...ports()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
    expect(location.hash).toBe('#/')
  })

  it('moves to the new Today when left open past local midnight on Today', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    try {
      vi.setSystemTime(new Date(2026, 10, 26, 23, 59, 0))
      render(<App {...ports()} />)
      expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled()
      act(() => {
        vi.advanceTimersByTime(2 * 60 * 1000)
      })
      fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
      expect(location.hash).toBe('#/day/2026-11-26')
    } finally {
      vi.useRealTimers()
    }
  })

  it('goes to Foods and Targets, and the browser back returns to the Day', async () => {
    render(<App {...ports()} />)
    fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
    expect(location.hash).toBe('#/foods')
    await screen.findByRole('button', { name: 'Add food' })
    history.back()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('link', { name: 'Targets' }))
    expect(location.hash).toBe('#/targets')
    expect(screen.queryByRole('heading', { name: 'Today' })).toBeNull()
  })

  describe('leaving a Food form or a Log Entry by the navigation with unsaved input', () => {
    it('asks before leaving an edited Food, and leaves on Discard', async () => {
      const p = ports()
      const id = await p.foods.add({
        name: 'Apple',
        estimated: false,
        perServing: { kcal: nutrition.kcal(95), proteinG: nutrition.grams(0), carbsG: nutrition.grams(25), fatG: nutrition.grams(0) },
      })
      location.hash = `#/foods/${id}`
      render(<App {...p} />)
      fireEvent.input(await screen.findByDisplayValue('Apple'), { target: { value: 'Pear' } })
      fireEvent.click(screen.getByRole('link', { name: 'Targets' }))
      expect(discardDialog()).toBeInTheDocument()
      expect(location.hash).toBe(`#/foods/${id}`)
      chooseInDiscardDialog('Discard')
      await waitFor(() => expect(location.hash).toBe('#/targets'))
    })

    it('asks before leaving an edited Log Entry, and stays on Keep editing', async () => {
      const p = ports()
      const entry = await p.log.create({
        name: 'Toast',
        source: { kind: 'quick' },
        nutrition: { kcal: nutrition.kcal(100), proteinG: nutrition.grams(1), carbsG: nutrition.grams(2), fatG: nutrition.grams(3) },
        servings: servings(1),
        mealType: 'breakfast',
        eatenAt: new Date(),
      })
      render(<App {...p} />)
      fireEvent.click(await screen.findByText('Toast'))
      fireEvent.input(await screen.findByLabelText(/Servings/), { target: { value: '2' } })
      fireEvent.click(screen.getByRole('link', { name: 'Targets' }))
      expect(discardDialog()).toBeInTheDocument()
      chooseInDiscardDialog('Keep editing')
      expect(screen.getByLabelText(/Servings/)).toHaveValue(2)
      expect(location.hash).not.toBe('#/targets')
      void entry
    })
  })

  describe('leaving Quick Entry by the navigation with typed input', () => {
    async function typeName() {
      render(<App {...ports()} />)
      fireEvent.click(await screen.findByRole('button', { name: 'Log' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Quick entry' }))
      fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Apple' } })
    }

    it('asks before leaving, and keeps the entry on Keep editing', async () => {
      await typeName()
      fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
      expect(discardDialog()).toBeInTheDocument()
      chooseInDiscardDialog('Keep editing')
      expect(screen.getByLabelText('Name')).toHaveValue('Apple')
      expect(location.hash).not.toBe('#/foods')
    })

    it('leaves on Discard', async () => {
      await typeName()
      fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
      chooseInDiscardDialog('Discard')
      await waitFor(() => expect(location.hash).toBe('#/foods'))
    })
  })

  describe('leaving Targets by the navigation with unsaved input', () => {
    async function editProtein() {
      render(<App {...ports()} />)
      fireEvent.click(screen.getByRole('link', { name: 'Targets' }))
      fireEvent.input(await screen.findByLabelText(/Protein/), { target: { value: '150' } })
    }

    it('asks before leaving, and stays with the input on Keep editing', async () => {
      await editProtein()
      fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
      expect(discardDialog()).toBeInTheDocument()
      expect(location.hash).toBe('#/targets')
      chooseInDiscardDialog('Keep editing')
      expect(screen.getByLabelText(/Protein/)).toHaveValue(150)
      expect(location.hash).toBe('#/targets')
    })

    it('leaves on Discard', async () => {
      await editProtein()
      fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
      chooseInDiscardDialog('Discard')
      await waitFor(() => expect(location.hash).toBe('#/foods'))
    })

    it('leaves without asking when nothing is unsaved', async () => {
      render(<App {...ports()} />)
      fireEvent.click(screen.getByRole('link', { name: 'Targets' }))
      await screen.findByLabelText(/Protein/)
      fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
      expect(location.hash).toBe('#/foods')
    })
  })

  it.each(['Foods', 'Targets'])('goes back from %s to the Day that was being viewed, by the system back', async (name) => {
    location.hash = `#/day/${previousDay(today)}`
    render(<App {...ports()} />)
    const push = vi.spyOn(history, 'pushState')
    fireEvent.click(screen.getByRole('link', { name }))
    history.back()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeInTheDocument())
    expect(location.hash).toBe(`#/day/${previousDay(today)}`)
    expect(push).toHaveBeenCalledTimes(1)
    push.mockRestore()
  })

  it('goes Yesterday → Foods → Edit food, then Back and the system back return to Foods and then Yesterday', async () => {
    const p = ports()
    const id = await p.foods.add({
      name: 'Apple',
      estimated: false,
      perServing: { kcal: nutrition.kcal(95), proteinG: nutrition.grams(0), carbsG: nutrition.grams(25), fatG: nutrition.grams(0) },
    })
    location.hash = `#/day/${previousDay(today)}`
    render(<App {...p} />)
    fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
    fireEvent.click(await screen.findByRole('button', { name: /Apple/ }))
    expect(location.hash).toBe(`#/foods/${id}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }))
    await waitFor(() => expect(location.hash).toBe('#/foods'))
    history.back()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeInTheDocument())
    expect(location.hash).toBe(`#/day/${previousDay(today)}`)
  })

  describe('Log Entry states', () => {
    const entryHash = `#/day/${today}/entry/nope`

    it('has one Back in the app bar while loading', () => {
      const p = ports()
      p.log = { ...p.log, watchDay: () => () => {} }
      location.hash = entryHash
      render(<App {...p} />)
      expect(screen.getByText('Loading…')).toBeInTheDocument()
      expectOneBackInAppBar()
    })

    it('has one Back in the app bar when the Day fails to load', async () => {
      const p = ports()
      p.log = { ...p.log, watchDay: (_start, _end, _onEntries, onError) => (onError?.(new Error('boom')), () => {}) }
      location.hash = entryHash
      render(<App {...p} />)
      await screen.findByText('Could not load the entry.')
      expectOneBackInAppBar()
    })

    it('has one Back in the app bar when the entry is no longer there', async () => {
      location.hash = entryHash
      render(<App {...ports()} />)
      await screen.findByText('That entry is no longer there.')
      expectOneBackInAppBar()
    })
  })

  it.each([
    ['#/foods', 'Foods'],
    ['#/foods/new', 'Add food'],
    ['#/targets', 'Targets'],
    [`#/day/${today}/log`, 'Log'],
  ])('titles %s "%s" in the app bar', (hash, title) => {
    location.hash = hash
    render(<App {...ports()} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
  })

  it.each([
    [today, 'Log · Today'],
    [previousDay(today), 'Log · Yesterday'],
  ])('titles the Log screen for %s "%s"', (logDay, title) => {
    location.hash = `#/day/${logDay}/log`
    render(<App {...ports()} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
  })

  it('titles a Food being edited "Edit food", and a Log Entry "Log Entry"', async () => {
    const p = ports()
    const id = await p.foods.add({
      name: 'Apple',
      estimated: false,
      perServing: { kcal: nutrition.kcal(95), proteinG: nutrition.grams(0.5), carbsG: nutrition.grams(25), fatG: nutrition.grams(0.3) },
    })
    location.hash = `#/foods/${id}`
    const first = render(<App {...p} />)
    await screen.findByDisplayValue('Apple')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Edit food')
    first.unmount()
    location.hash = `#/day/${today}/entry/nope`
    render(<App {...p} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Log Entry')
  })

  it('opens the Log screen for the viewed Day', () => {
    render(<App {...ports()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    fireEvent.click(screen.getByRole('button', { name: 'Log' }))
    expect(location.hash).toBe(`#/day/${previousDay(today)}/log`)
    expect(screen.queryByRole('heading', { name: previousDay(today) })).toBeNull()
  })

  it("opens an estimate link on today's Quick Entry, filled in", () => {
    location.hash = '#/log?name=Soup&kcal=200&protein=10&carbs=20&fat=5&servings=2&est=1'
    render(<App {...ports()} />)
    expect(screen.getByRole('heading', { name: 'Quick entry' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Soup')
    expect(screen.getByLabelText('Servings')).toHaveValue(2)
    expect(screen.getByLabelText('Estimated')).toBeChecked()
  })

  it.each([
    ['the hash', (day: string) => history.replaceState(null, '', `/#/day/${day}/log?itemId=item-1`)],
    ['the page query the Catalogue appends to', (day: string) => history.replaceState(null, '', `/?itemId=item-1#/day/${day}/log`)],
  ])('starts a Food for the Item the Catalogue returns in %s', async (_where, open) => {
    const p = ports()
    ;(p.items as ReturnType<typeof fakeItems>).seed('Protein drink')
    open(today)
    render(<App {...p} />)
    expect(await screen.findByLabelText('Name')).toHaveValue('Protein drink')
    expect(screen.getByLabelText('Save as Food')).toBeChecked()
    expect(location.search).toBe('')
    expect(location.hash).toBe(`#/day/${today}/log`)
  })

  it('opens a Log Entry from the Day, and finds it again from its URL', async () => {
    const p = ports()
    await p.log.create({
      name: 'Toast',
      source: { kind: 'quick' },
      nutrition: { kcal: nutrition.kcal(100), proteinG: nutrition.grams(1), carbsG: nutrition.grams(2), fatG: nutrition.grams(3) },
      servings: servings(1),
      mealType: 'breakfast',
      eatenAt: new Date(),
    })
    const first = render(<App {...p} />)
    fireEvent.click(await screen.findByText('Toast'))
    expect(location.hash).toMatch(/^#\/day\/.+\/entry\//)
    expect(await screen.findByText('Toast')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Today' })).toBeNull()
    first.unmount()
    render(<App {...p} />)
    expect(await screen.findByText('Toast')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Today' })).toBeNull()
  })

  it('gives the Foods form its own route, so back returns to the list and a refresh keeps the form', async () => {
    const p = ports()
    const id = await p.foods.add({
      name: 'Apple',
      perServing: { kcal: nutrition.kcal(95), proteinG: nutrition.grams(0), carbsG: nutrition.grams(25), fatG: nutrition.grams(0) },
      estimated: false,
    })
    const first = render(<App {...p} />)
    fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    expect(location.hash).toBe('#/foods/new')
    history.back()
    expect(await screen.findByRole('button', { name: 'Add food' })).toBeInTheDocument()
    expect(location.hash).toBe('#/foods')
    first.unmount()
    location.hash = `#/foods/${id}`
    render(<App {...p} />)
    expect(await screen.findByDisplayValue('Apple')).toBeInTheDocument()
  })

  it('returns to the Day by going back when it is the entry just before, not by stacking another', async () => {
    render(<App {...ports()} />)
    const push = vi.spyOn(history, 'pushState')
    fireEvent.click(screen.getByRole('button', { name: 'Log' }))
    expect(push).toHaveBeenCalledTimes(1)
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument())
    expect(push).toHaveBeenCalledTimes(1)
    push.mockRestore()
  })
})

/** The failure message, which must float in the snackbar rather than sit in the Day screen, where it would move the summary card. */
async function findSnackbarOutsideDay(message: string): Promise<HTMLElement> {
  const text = await screen.findByText(message)
  const day = document.querySelector<HTMLElement>('.day-screen')
  expect(day).not.toBeNull()
  expect(day).not.toContainElement(text)
  return text
}

describe('Sync chip', () => {
  const toast: NewLogEntry = {
    name: 'Toast',
    source: { kind: 'quick' },
    nutrition: { kcal: nutrition.kcal(100), proteinG: nutrition.grams(3), carbsG: nutrition.grams(20), fatG: nutrition.grams(1) },
    servings: servings(1),
    mealType: 'breakfast',
    eatenAt: new Date(),
  }

  /** The app with the switch on, `count` entries logged, and a token that `connected` says is live. */
  async function appWithQueue({ connected = false, count = 2, prepare }: { connected?: boolean; count?: number; prepare?: (health: FakeGoogleHealth) => void } = {}) {
    const p = ports()
    const health = fakeGoogleHealth({ connected })
    prepare?.(health)
    for (let i = 0; i < count; i++) await p.log.create({ ...toast, name: `Toast ${i}` })
    await p.settings.setGoogleHealthSync(true)
    render(<App {...p} googleHealth={health} />)
    return { p, health }
  }

  it('shows no chip, and never touches Google Health, while the switch is off', async () => {
    const p = ports()
    const health = fakeGoogleHealth({ connected: true })
    await p.log.create(toast)
    render(<App {...p} googleHealth={health} />)
    await screen.findByText('Toast')
    expect(screen.queryByRole('button', { name: /Sync/ })).not.toBeInTheDocument()
    expect(health.created).toEqual([])
  })

  it('offers "Sync N to Google Health" when no token is live, and connects and syncs on the tap', async () => {
    const { health } = await appWithQueue()
    fireEvent.click(await screen.findByRole('button', { name: 'Sync 2 entries to Google Health' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /Sync/ })).not.toBeInTheDocument())
    expect(health.created).toHaveLength(2)
  })

  it('shows nothing extra when a live token syncs everything', async () => {
    const { health } = await appWithQueue({ connected: true })
    await waitFor(() => expect(health.created).toHaveLength(2))
    expect(screen.queryByRole('button', { name: /Sync/ })).not.toBeInTheDocument()
  })

  it('shows no chip when the switch is on, no token is live, and nothing waits', async () => {
    const { health } = await appWithQueue({ connected: false, count: 0 })
    await screen.findByText(/Log/)
    await waitFor(() => expect(screen.queryByRole('button', { name: /Sync/ })).not.toBeInTheDocument())
    expect(health.created).toEqual([])
  })

  it('keeps the chip and shows a snackbar when the sync fails', async () => {
    await appWithQueue({
      connected: true,
      count: 1,
      prepare: (health) => health.fail(new HealthRequestError(500, 'Google Health is down')),
    })
    expect(await screen.findByRole('button', { name: 'Sync 1 entry to Google Health' })).toBeInTheDocument()
    expect(await findSnackbarOutsideDay('Google Health is down')).toBeInTheDocument()
  })

  it('does not show a failure again when the Member leaves the Day and comes back without a new attempt', async () => {
    await appWithQueue({
      connected: true,
      count: 1,
      prepare: (health) => health.fail(new HealthRequestError(500, 'Google Health is down')),
    })
    await findSnackbarOutsideDay('Google Health is down')
    resetSnackbar()
    fireEvent.click(screen.getByRole('link', { name: 'Targets' }))
    fireEvent.click(screen.getByRole('link', { name: 'Day' }))
    await screen.findByRole('button', { name: 'Sync 1 entry to Google Health' })
    expect(screen.queryByText('Google Health is down')).not.toBeInTheDocument()
  })

  it('tells a Member whose account is not linked to link it in the Google Health app', async () => {
    await appWithQueue({ connected: true, count: 1, prepare: (health) => health.fail(new NotLinkedError()) })
    await screen.findByRole('button', { name: 'Sync 1 entry to Google Health' })
    expect(await findSnackbarOutsideDay('Link your Google account in the Google Health app')).toBeInTheDocument()
  })

  it('keeps the chip and shows a snackbar when consent is refused', async () => {
    const { health } = await appWithQueue({ count: 1 })
    health.refuseConsent('Popup closed')
    fireEvent.click(await screen.findByRole('button', { name: 'Sync 1 entry to Google Health' }))
    expect(await findSnackbarOutsideDay("Couldn't connect to Google Health. Try again.")).toBeInTheDocument()
    expect(screen.queryByText('Popup closed')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sync 1 entry to Google Health' })).toBeInTheDocument()
  })

  it('pushes every entry logged while the switch was off once it is on again, leaving those already pushed', async () => {
    const p = ports()
    const health = fakeGoogleHealth({ connected: true })
    await p.log.create({ ...toast, name: 'Before' })
    await p.settings.setGoogleHealthSync(true)
    render(<App {...p} googleHealth={health} />)
    await waitFor(() => expect(health.created).toHaveLength(1))
    await p.settings.setGoogleHealthSync(false)
    await p.log.create({ ...toast, name: 'While off' })
    await p.log.create({ ...toast, name: 'Also while off' })
    expect(health.created).toHaveLength(1)
    await p.settings.setGoogleHealthSync(true)
    await waitFor(() => expect(health.created.map((point) => point.entry.name)).toEqual(['Before', 'While off', 'Also while off']))
  })
})

describe('App unsaved-changes guard', () => {
  async function openDirtyEntry() {
    const p = ports()
    await p.log.create({
      name: 'Toast',
      source: { kind: 'quick' },
      nutrition: {
        kcal: nutrition.kcal(100),
        proteinG: nutrition.grams(3),
        carbsG: nutrition.grams(20),
        fatG: nutrition.grams(1),
      },
      servings: servings(1),
      mealType: 'breakfast',
      eatenAt: new Date(),
    })
    render(<App {...p} />)
    fireEvent.click(await screen.findByRole('button', { name: /Toast/ }))
    fireEvent.input(await screen.findByLabelText('Servings'), {
      target: { value: '2' },
    })
  }

  async function openDirtyNewFood() {
    render(<App {...ports()} />)
    fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add food' }))
    fireEvent.input(await screen.findByLabelText('Name'), { target: { value: 'Falafel' } })
  }

  it('asks before a navigation destination leaves a dirty Log Entry, and stays when told to keep editing', async () => {
    await openDirtyEntry()
    const entryHash = location.hash
    fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
    expect(discardDialog()).toBeInTheDocument()
    expect(location.hash).toBe(entryHash)
    chooseInDiscardDialog('Keep editing')
    expect(screen.getByLabelText('Servings')).toHaveValue(2)
    expect(location.hash).toBe(entryHash)
  })

  it('goes to the destination once the Member discards', async () => {
    await openDirtyEntry()
    fireEvent.click(screen.getByRole('link', { name: 'Targets' }))
    chooseInDiscardDialog('Discard')
    await waitFor(() => expect(location.hash).toBe('#/targets'))
  })

  it('does not ask when nothing is unsaved', async () => {
    const p = ports()
    render(<App {...p} />)
    fireEvent.click(screen.getByRole('link', { name: 'Foods' }))
    expect(location.hash).toBe('#/foods')
  })

  it('asks before a navigation destination leaves a dirty Food form, and goes once the Member discards', async () => {
    await openDirtyNewFood()
    const formHash = location.hash
    fireEvent.click(screen.getByRole('link', { name: 'Targets' }))
    expect(discardDialog()).toBeInTheDocument()
    expect(location.hash).toBe(formHash)
    chooseInDiscardDialog('Keep editing')
    expect(screen.getByLabelText('Name')).toHaveValue('Falafel')
    fireEvent.click(screen.getByRole('link', { name: 'Targets' }))
    chooseInDiscardDialog('Discard')
    await waitFor(() => expect(location.hash).toBe('#/targets'))
  })

  it('asks before system Back leaves a dirty Food form, and stays on it when told to keep editing', async () => {
    await openDirtyNewFood()
    const formHash = location.hash
    history.back()
    await screen.findByRole('dialog', { name: 'Discard changes?' })
    expect(location.hash).toBe(formHash)
    chooseInDiscardDialog('Keep editing')
    await waitFor(() => expect(noDialogOpen()).toBe(true))
    expect(screen.getByLabelText('Name')).toHaveValue('Falafel')
    expect(location.hash).toBe(formHash)
  })

  it('asks before system Back leaves a dirty Log Entry, and stays on it when told to keep editing', async () => {
    await openDirtyEntry()
    const entryHash = location.hash
    history.back()
    await screen.findByRole('dialog', { name: 'Discard changes?' })
    expect(location.hash).toBe(entryHash)
    chooseInDiscardDialog('Keep editing')
    await waitFor(() => expect(noDialogOpen()).toBe(true))
    expect(screen.getByLabelText('Servings')).toHaveValue(2)
    expect(location.hash).toBe(entryHash)
  })

  it('returns to the previous screen when the Member discards after system Back', async () => {
    await openDirtyEntry()
    history.back()
    await screen.findByRole('dialog', { name: 'Discard changes?' })
    chooseInDiscardDialog('Discard')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument())
    expect(location.hash).toBe('')
  })

  it('keeps guarding Back after the Member discards a Forward traversal', async () => {
    await openDirtyEntry()
    const entryHash = location.hash
    // History is [Today, entry, Targets]; the Member is back on the entry and edits it.
    history.pushState({ from: entryHash }, '', '#/targets')
    history.back()
    await waitFor(() => expect(screen.getByLabelText('Servings')).toBeInTheDocument())
    fireEvent.input(screen.getByLabelText('Servings'), { target: { value: '3' } })
    history.forward()
    await screen.findByRole('dialog', { name: 'Discard changes?' })
    chooseInDiscardDialog('Discard')
    await waitFor(() => expect(location.hash).toBe('#/targets'))
    history.back()
    await waitFor(() => expect(location.hash).toBe(entryHash))
    fireEvent.input(await screen.findByLabelText('Servings'), { target: { value: '4' } })
    history.back()
    await screen.findByRole('dialog', { name: 'Discard changes?' })
    expect(location.hash).toBe(entryHash)
  })
})
