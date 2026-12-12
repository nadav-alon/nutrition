import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nutrition } from 'data-platform'
import { fakeTargetsPort } from './fake-targets-port.ts'
import type { Targets, TargetsPort } from './targets-port.ts'
import type { SettingsPort } from '../settings/settings-port.ts'
import { fakeSettingsPort } from '../settings/fake-settings-port.ts'
import { expectNoBack, renderInAppBar } from '../test/render-in-app-bar.tsx'
import { closingTheTabIsWarned } from '../test/unload-warning.ts'
import { cssRule } from '../test/css-rule.ts'
import { TargetsScreen } from './TargetsScreen.tsx'

/** Renders the screen; a port left out is a fresh fake. */
function renderScreen({
  port = fakeTargetsPort(),
  settings = fakeSettingsPort(),
}: { port?: TargetsPort; settings?: SettingsPort } = {}) {
  const view = renderInAppBar(<TargetsScreen targets={port} settings={settings} />, 'Targets')
  render(<SnackbarHost />)
  return view
}

beforeEach(resetSnackbar)

function type(label: string, value: string) {
  fireEvent.input(screen.getByLabelText(label), { target: { value } })
}

function save() {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
}

/** What the port currently holds. */
function stored(port: TargetsPort): Targets | null {
  let current: Targets | null = null
  port.subscribe((targets) => (current = targets), () => {})()
  return current
}

describe('TargetsScreen', () => {
  it('prefills each field from the current Targets and leaves an unset Target empty', async () => {
    const port = fakeTargetsPort()
    await port.write({ kcal: nutrition.kcal(2000), proteinG: nutrition.grams(150) })
    renderScreen({ port })
    expect(await screen.findByLabelText('Calories (kcal) (optional)')).toHaveValue(2000)
    expect(screen.getByLabelText('Protein (g) (optional)')).toHaveValue(150)
    expect(screen.getByLabelText('Carbs (g) (optional)')).toHaveValue(null)
    expect(screen.getByLabelText('Fat (g) (optional)')).toHaveValue(null)
  })

  it('prefills the hydration Target in ml, and leaves it empty when unset', async () => {
    const port = fakeTargetsPort()
    await port.write({ hydrationMl: nutrition.milliliters(2500) })
    const { unmount } = renderScreen({ port })
    expect(await screen.findByLabelText('Hydration (ml) (optional)')).toHaveValue(2500)
    unmount()
    renderScreen()
    expect(await screen.findByLabelText('Hydration (ml) (optional)')).toHaveValue(null)
  })

  it('saves the hydration Target with the other Targets, and clears it when emptied', async () => {
    const port = fakeTargetsPort()
    renderScreen({ port })
    await screen.findByLabelText('Hydration (ml) (optional)')
    type('Protein (g) (optional)', '150')
    type('Hydration (ml) (optional)', '2500')
    save()
    await waitFor(() => expect(stored(port)).toEqual({ proteinG: 150, hydrationMl: 2500 }))
    type('Hydration (ml) (optional)', '')
    save()
    await waitFor(() => expect(stored(port)).toEqual({ proteinG: 150 }))
  })

  it('saves with every Target empty, which stores no Targets', async () => {
    const port = fakeTargetsPort()
    renderScreen({ port })
    await screen.findByLabelText('Calories (kcal) (optional)')
    type('Calories (kcal) (optional)', '2000')
    save()
    await waitFor(() => expect(stored(port)).toEqual({ kcal: 2000 }))
    type('Calories (kcal) (optional)', '')
    save()
    await waitFor(() => expect(stored(port)).toEqual({}))
  })

  it('blocks saving a hydration Target of zero', async () => {
    const port = fakeTargetsPort()
    const write = vi.spyOn(port, 'write')
    renderScreen({ port })
    await screen.findByLabelText('Hydration (ml) (optional)')
    type('Hydration (ml) (optional)', '0')
    save()
    expect(screen.getByLabelText('Hydration (ml) (optional)')).toBeInvalid()
    expect(write).not.toHaveBeenCalled()
  })

  it('marks every Target optional and leaves the Water buttons sizes unmarked', async () => {
    renderScreen()
    for (const label of ['Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Hydration (ml)']) {
      expect(await screen.findByLabelText(`${label} (optional)`)).toBeInTheDocument()
    }
    expect(screen.getByLabelText('Glass (ml)')).toBeInTheDocument()
    expect(screen.getByLabelText('Bottle (ml)')).toBeInTheDocument()
  })

  describe('Glass and Bottle sizes', () => {
    it('sit under their own Water buttons heading, apart from the Targets, with a line saying what they set', async () => {
      renderScreen()
      const section = await screen.findByRole('region', { name: 'Water buttons' })
      expect(within(section).getByRole('heading', { name: 'Water buttons', level: 2 })).toBeInTheDocument()
      expect(within(section).getByLabelText('Glass (ml)')).toBeInTheDocument()
      expect(within(section).getByLabelText('Bottle (ml)')).toBeInTheDocument()
      expect(within(section).getByText(/Glass and Bottle buttons on the Day/)).toBeInTheDocument()
      expect(within(section).queryByLabelText('Hydration (ml) (optional)')).not.toBeInTheDocument()
      expect(section.closest('form')).not.toBeNull()
    })

    it('are prefilled in ml, defaulting when the Member has set none', async () => {
      const settings = fakeSettingsPort()
      await settings.setWaterSizes({ glassMl: nutrition.milliliters(250), bottleMl: nutrition.milliliters(750) })
      const { unmount } = renderScreen({ settings })
      expect(await screen.findByLabelText('Glass (ml)')).toHaveValue(250)
      expect(screen.getByLabelText('Bottle (ml)')).toHaveValue(750)
      unmount()
      renderScreen()
      expect(await screen.findByLabelText('Glass (ml)')).toHaveValue(200)
      expect(screen.getByLabelText('Bottle (ml)')).toHaveValue(946)
    })

    it('are saved with the Targets, so the Day buttons follow them', async () => {
      const port = fakeTargetsPort()
      const settings = fakeSettingsPort()
      renderScreen({ port, settings })
      await screen.findByLabelText('Glass (ml)')
      type('Glass (ml)', '300')
      type('Bottle (ml)', '1000')
      type('Protein (g) (optional)', '150')
      save()
      await waitFor(() => expect(stored(port)).toEqual({ proteinG: 150 }))
      const seen: unknown[] = []
      settings.watchWaterSizes((sizes) => seen.push(sizes), () => {})()
      expect(seen).toEqual([{ glassMl: 300, bottleMl: 1000 }])
    })

    it.each(['', '0', '-5'])('block saving %j, writing nothing', async (value) => {
      const port = fakeTargetsPort()
      const settings = fakeSettingsPort()
      const write = vi.spyOn(port, 'write')
      const setSizes = vi.spyOn(settings, 'setWaterSizes')
      renderScreen({ port, settings })
      await screen.findByLabelText('Glass (ml)')
      type('Glass (ml)', value)
      save()
      expect(screen.getByLabelText('Glass (ml)')).toBeInvalid()
      expect(write).not.toHaveBeenCalled()
      expect(setSizes).not.toHaveBeenCalled()
    })

    it('count as unsaved changes', async () => {
      renderScreen()
      await screen.findByLabelText('Bottle (ml)')
      expect(closingTheTabIsWarned()).toBe(false)
      type('Bottle (ml)', '1000')
      expect(closingTheTabIsWarned()).toBe(true)
    })

    it('are left unwritten when only a Target changed', async () => {
      const settings = fakeSettingsPort()
      const setSizes = vi.spyOn(settings, 'setWaterSizes')
      renderScreen({ settings })
      await screen.findByLabelText('Glass (ml)')
      type('Protein (g) (optional)', '150')
      save()
      await screen.findByText('Targets saved')
      expect(setSizes).not.toHaveBeenCalled()
    })

    it('write only the size the Member changed, so the other stays at its default', async () => {
      const settings = fakeSettingsPort()
      const setSizes = vi.spyOn(settings, 'setWaterSizes')
      renderScreen({ settings })
      await screen.findByLabelText('Glass (ml)')
      type('Bottle (ml)', '1000')
      save()
      await screen.findByText('Targets saved')
      expect(setSizes).toHaveBeenCalledWith({ bottleMl: 1000 })
    })

    it('failing to save leaves the Targets unwritten and the form dirty', async () => {
      const port = fakeTargetsPort()
      const settings = fakeSettingsPort()
      vi.spyOn(settings, 'setWaterSizes').mockRejectedValue(new Error('no sizes'))
      renderScreen({ port, settings })
      await screen.findByLabelText('Glass (ml)')
      type('Glass (ml)', '300')
      type('Protein (g) (optional)', '150')
      save()
      expect(await screen.findByRole('alert')).toHaveTextContent('no sizes')
      expect(stored(port)).toBeNull()
      expect(closingTheTabIsWarned()).toBe(true)
    })

    it('saved before the Targets failed to write are not written again on retry', async () => {
      const port = fakeTargetsPort()
      const settings = fakeSettingsPort()
      const write = vi.spyOn(port, 'write').mockRejectedValueOnce(new Error('no targets'))
      const setSizes = vi.spyOn(settings, 'setWaterSizes')
      renderScreen({ port, settings })
      await screen.findByLabelText('Glass (ml)')
      type('Glass (ml)', '300')
      type('Protein (g) (optional)', '150')
      save()
      expect(await screen.findByRole('alert')).toHaveTextContent('no targets')
      save()
      await screen.findByText('Targets saved')
      expect(write).toHaveBeenCalledTimes(2)
      expect(setSizes).toHaveBeenCalledTimes(1)
      expect(stored(port)).toEqual({ proteinG: 150 })
    })

    it('keep an edit while another device changes the other size, and save against the new value', async () => {
      const settings = fakeSettingsPort()
      renderScreen({ settings })
      await screen.findByLabelText('Glass (ml)')
      type('Glass (ml)', '300')
      await settings.setWaterSizes({ bottleMl: nutrition.milliliters(800) })
      await waitFor(() => expect(screen.getByLabelText('Bottle (ml)')).toHaveValue(800))
      expect(screen.getByLabelText('Glass (ml)')).toHaveValue(300)
      const setSizes = vi.spyOn(settings, 'setWaterSizes')
      save()
      await screen.findByText('Targets saved')
      expect(setSizes).toHaveBeenCalledWith({ glassMl: 300 })
    })

    it('hold the whole form on Loading… until they have been reported', () => {
      const settings: SettingsPort = { ...fakeSettingsPort(), watchWaterSizes: () => () => {} }
      renderScreen({ settings })
      expect(screen.getByText('Loading…')).toBeInTheDocument()
      expect(screen.queryByLabelText('Calories (kcal) (optional)')).not.toBeInTheDocument()
    })

    it('show an error when they cannot be read, instead of a form that would skip them', async () => {
      const settings: SettingsPort = { ...fakeSettingsPort(), watchWaterSizes: (_, onError) => (onError(new Error('settings down')), () => {}) }
      renderScreen({ settings })
      expect(await screen.findByRole('alert')).toHaveTextContent('settings down')
      expect(screen.queryByLabelText('Calories (kcal) (optional)')).not.toBeInTheDocument()
    })
  })

  it('shows Loading… until the Targets arrive, with no Back', async () => {
    const never: TargetsPort = { ...fakeTargetsPort(), subscribe: () => () => {} }
    renderScreen({ port: never })
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expectNoBack()
  })

  it('shows empty fields when no Targets are set', async () => {
    renderScreen()
    expect(await screen.findByLabelText('Calories (kcal) (optional)')).toHaveValue(null)
  })

  it.each(['0', '-5'])('blocks saving %s with a message on that field', async (value) => {
    const port = fakeTargetsPort()
    const write = vi.spyOn(port, 'write')
    renderScreen({ port })
    await screen.findByLabelText('Protein (g) (optional)')
    type('Protein (g) (optional)', value)
    save()
    expect(screen.getByRole('alert')).toHaveTextContent(/above zero/)
    expect(screen.getByLabelText('Protein (g) (optional)')).toBeInvalid()
    expect(write).not.toHaveBeenCalled()
  })

  it('blocks saving text the number field cannot parse, and counts it as an unsaved change', async () => {
    const port = fakeTargetsPort()
    await port.write({ proteinG: nutrition.grams(150) })
    const write = vi.spyOn(port, 'write')
    renderScreen({ port })
    const field = await screen.findByLabelText('Protein (g) (optional)')
    Object.defineProperty(field, 'validity', { value: { badInput: true }, configurable: true })
    type('Protein (g) (optional)', '')
    save()
    expect(screen.getByRole('alert')).toHaveTextContent(/Enter a number/)
    expect(field).toBeInvalid()
    expect(write).not.toHaveBeenCalled()
    expect(closingTheTabIsWarned()).toBe(true)
  })

  it('reports every invalid field at once', async () => {
    const port = fakeTargetsPort()
    const write = vi.spyOn(port, 'write')
    renderScreen({ port })
    await screen.findByLabelText('Protein (g) (optional)')
    type('Protein (g) (optional)', '0')
    type('Fat (g) (optional)', '-1')
    save()
    expect(screen.getByLabelText('Protein (g) (optional)')).toBeInvalid()
    expect(screen.getByLabelText('Fat (g) (optional)')).toBeInvalid()
    expect(write).not.toHaveBeenCalled()
  })

  it('follows Targets changed elsewhere while there are no unsaved edits', async () => {
    const port = fakeTargetsPort()
    renderScreen({ port })
    await screen.findByLabelText('Protein (g) (optional)')
    await port.write({ proteinG: nutrition.grams(180) })
    await waitFor(() => expect(screen.getByLabelText('Protein (g) (optional)')).toHaveValue(180))
  })

  it('keeps unsaved edits when the Targets change elsewhere', async () => {
    const port = fakeTargetsPort()
    renderScreen({ port })
    await screen.findByLabelText('Protein (g) (optional)')
    type('Protein (g) (optional)', '150')
    await port.write({ kcal: nutrition.kcal(2000) })
    await new Promise((resolve) => setTimeout(resolve))
    expect(screen.getByLabelText('Protein (g) (optional)')).toHaveValue(150)
  })

  it("keeps the form and the Member's edits when the port errors after loading", async () => {
    let fail: (error: Error) => void = () => {}
    const port: TargetsPort = {
      subscribe: (onChange, onError) => {
        onChange(null)
        fail = onError
        return () => {}
      },
      write: async () => {},
    }
    renderScreen({ port })
    await screen.findByLabelText('Protein (g) (optional)')
    type('Protein (g) (optional)', '150')
    fail(new Error('lost connection'))
    expect(await screen.findByRole('alert')).toHaveTextContent('lost connection')
    expect(screen.getByLabelText('Protein (g) (optional)')).toHaveValue(150)
    expectNoBack()
  })

  it('ignores a second Save while the write is in flight', async () => {
    const port = fakeTargetsPort()
    let release: () => void = () => {}
    const write = vi.spyOn(port, 'write').mockReturnValue(new Promise<void>((resolve) => (release = resolve)))
    renderScreen({ port })
    await screen.findByLabelText('Protein (g) (optional)')
    type('Protein (g) (optional)', '150')
    save()
    save()
    expect(write).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    release()
  })

  it('writes the filled fields through the port and leaves an empty one unset', async () => {
    const port = fakeTargetsPort()
    await port.write({ kcal: nutrition.kcal(2000), fatG: nutrition.grams(60) })
    renderScreen({ port })
    await screen.findByLabelText('Protein (g) (optional)')
    type('Protein (g) (optional)', '150')
    type('Fat (g) (optional)', '')
    save()
    await waitFor(() => expect(stored(port)).toEqual({ kcal: 2000, proteinG: 150 }))
  })

  it('shows why a write failed', async () => {
    const port = fakeTargetsPort()
    vi.spyOn(port, 'write').mockRejectedValue(new Error('offline'))
    renderScreen({ port })
    await screen.findByLabelText('Protein (g) (optional)')
    type('Protein (g) (optional)', '150')
    save()
    expect(await screen.findByRole('alert')).toHaveTextContent('offline')
  })

  it('acknowledges a successful save with a Targets saved snackbar', async () => {
    renderScreen()
    await screen.findByLabelText('Fat (g) (optional)')
    type('Fat (g) (optional)', '75')
    save()
    expect(await screen.findByText('Targets saved')).toBeInTheDocument()
  })

  it('disables Save until a field changes, and again once the change is saved', async () => {
    renderScreen()
    await screen.findByLabelText('Fat (g) (optional)')
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button).toBeDisabled()
    type('Fat (g) (optional)', '75')
    expect(button).toBeEnabled()
    save()
    await screen.findByText('Targets saved')
    expect(button).toBeDisabled()
  })

  it('disables Save again when an edited field is put back to the loaded value', async () => {
    const port = fakeTargetsPort()
    await port.write({ fatG: nutrition.grams(60) })
    renderScreen({ port })
    await screen.findByLabelText('Fat (g) (optional)')
    const button = screen.getByRole('button', { name: 'Save' })
    type('Fat (g) (optional)', '75')
    expect(button).toBeEnabled()
    type('Fat (g) (optional)', '60')
    expect(button).toBeDisabled()
  })

  it('on a failed save keeps the edits, leaves Save enabled and shows no snackbar', async () => {
    const port = fakeTargetsPort()
    vi.spyOn(port, 'write').mockRejectedValue(new Error('offline'))
    renderScreen({ port })
    await screen.findByLabelText('Fat (g) (optional)')
    type('Fat (g) (optional)', '75')
    save()
    await screen.findByRole('alert')
    expect(screen.getByLabelText('Fat (g) (optional)')).toHaveValue(75)
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    expect(screen.queryByText('Targets saved')).not.toBeInTheDocument()
  })

  describe('closing the page', () => {
    it('is left alone when nothing has changed', async () => {
      renderScreen()
      await screen.findByLabelText('Protein (g) (optional)')
      expect(closingTheTabIsWarned()).toBe(false)
    })

    it('is warned about with unsaved changes', async () => {
      renderScreen()
      await screen.findByLabelText('Protein (g) (optional)')
      type('Protein (g) (optional)', '150')
      expect(closingTheTabIsWarned()).toBe(true)
    })

    it('is left alone after a save', async () => {
      const port = fakeTargetsPort()
      renderScreen({ port })
      await screen.findByLabelText('Protein (g) (optional)')
      type('Protein (g) (optional)', '150')
      save()
      await waitFor(() => expect(stored(port)).toEqual({ proteinG: 150 }))
      await waitFor(() => expect(closingTheTabIsWarned()).toBe(false))
    })
  })

  describe('Push to Google Health switch', () => {
    it('is not shown until the settings port has reported, so a tap cannot act on a guessed state', async () => {
      const settings: SettingsPort = { ...fakeSettingsPort(), watchGoogleHealthSync: () => () => {} }
      renderScreen({ settings })
      await screen.findByLabelText('Calories (kcal) (optional)')
      expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    })

    it('is off by default, with a note that pushing needs a linked Google account', async () => {
      renderScreen()
      const toggle = await screen.findByRole('switch', { name: 'Push to Google Health' })
      expect(toggle).not.toBeChecked()
      expect(screen.getByText(/Google account linked in the Google Health app/)).toBeInTheDocument()
      expect(toggle).toHaveAccessibleDescription(/Google account linked in the Google Health app/)
    })

    it('sits in its own Google Health section, set off from the Targets form by a divider', async () => {
      renderScreen()
      const toggle = await screen.findByRole('switch', { name: 'Push to Google Health' })
      const section = screen.getByRole('region', { name: 'Google Health' })
      expect(within(section).getByRole('heading', { name: 'Google Health', level: 2 })).toBeInTheDocument()
      expect(section).toContainElement(toggle)
      expect(document.querySelector('form')).not.toContainElement(toggle)
      expect(within(section).getByRole('separator')).toBeInTheDocument()
    })

    it('shows the note directly under the switch label as body-medium on-surface-variant supporting text', async () => {
      renderScreen()
      const toggle = await screen.findByRole('switch', { name: 'Push to Google Health' })
      const note = screen.getByText(/Google account linked in the Google Health app/)
      expect(toggle.closest('label')?.nextElementSibling).toBe(note)
      expect(toggle).toHaveAccessibleDescription(note.textContent!)
      const rule = cssRule('.switch-note')
      expect(rule).toContain('color: var(--md-sys-color-on-surface-variant)')
      for (const property of ['size', 'line-height', 'weight', 'tracking']) {
        expect(rule).toContain(`var(--md-sys-typescale-body-medium-${property})`)
      }
    })

    it("points to the Day's Sync button once the switch is on, and not while it is off", async () => {
      const settings = fakeSettingsPort()
      renderScreen({ settings })
      await screen.findByRole('switch', { name: 'Push to Google Health' })
      expect(screen.queryByText(/under a Sync button/)).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('switch'))
      expect(await screen.findByText(/Log Entries are pushed after each save\. Any that could not be pushed wait on the Day, under a Sync button/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('switch'))
      await waitFor(() => expect(screen.queryByText(/under a Sync button/)).not.toBeInTheDocument())
    })

    it('is drawn as the kit switch, with a track around its input', async () => {
      renderScreen()
      const toggle = await screen.findByRole('switch', { name: 'Push to Google Health' })
      expect(toggle.closest('.ui-switch')?.querySelector('.ui-switch__track')).not.toBeNull()
    })

    it('writes the switch to the settings port and shows it on again after a reload', async () => {
      const settings = fakeSettingsPort()
      const view = renderScreen({ settings })
      fireEvent.click(await screen.findByRole('switch', { name: 'Push to Google Health' }))
      await waitFor(() => expect(screen.getByRole('switch')).toBeChecked())
      view.unmount()
      renderScreen({ settings })
      expect(await screen.findByRole('switch', { name: 'Push to Google Health' })).toBeChecked()
    })

    it('turns off again, and does not count as an unsaved change', async () => {
      const settings = fakeSettingsPort()
      await settings.setGoogleHealthSync(true)
      renderScreen({ settings })
      fireEvent.click(await screen.findByRole('switch', { name: 'Push to Google Health' }))
      await waitFor(() => expect(screen.getByRole('switch')).not.toBeChecked())
      expect(closingTheTabIsWarned()).toBe(false)
    })

    it('shows a message when the switch cannot be saved', async () => {
      const settings = fakeSettingsPort()
      vi.spyOn(settings, 'setGoogleHealthSync').mockRejectedValue(new Error('offline'))
      renderScreen({ settings })
      fireEvent.click(await screen.findByRole('switch', { name: 'Push to Google Health' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('offline')
      expect(screen.getByRole('switch')).not.toBeChecked()
    })
  })
})
