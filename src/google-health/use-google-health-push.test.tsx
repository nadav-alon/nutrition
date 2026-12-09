import { act, render, renderHook, screen, waitFor } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { nutrition } from 'data-platform'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { fakeLogStore } from '../log/fake-log-store.ts'
import type { LogStore, NewLogEntry } from '../log/log-store.ts'
import { entryOf } from '../log/log-store.contract.ts'
import { servings } from '../log/servings.ts'
import { fakeSettingsPort } from '../settings/fake-settings-port.ts'
import { fakeWaterLog } from '../water/fake-water-log.ts'
import { fakeGoogleHealth } from './fake-google-health.ts'
import { useGoogleHealthPush } from './use-google-health-push.ts'

const { grams, kcal } = nutrition

const toast: NewLogEntry = {
  name: 'Toast',
  source: { kind: 'quick' },
  nutrition: { kcal: kcal(100), proteinG: grams(3), carbsG: grams(20), fatG: grams(1) },
  servings: servings(1),
  mealType: 'breakfast',
  eatenAt: new Date(2026, 2, 10, 8),
}

function setup({ switchOn, connected }: { switchOn: boolean; connected: boolean }) {
  const log = fakeLogStore()
  const water = fakeWaterLog()
  const settings = fakeSettingsPort()
  const health = fakeGoogleHealth({ connected })
  const hook = renderHook(() => useGoogleHealthPush(log, water, settings, health))
  return { log, water, settings, health, hook, ready: switchOn ? settings.setGoogleHealthSync(true) : Promise.resolve() }
}

const saved = (hook: { result: { current: { log: LogStore } } }) => hook.result.current.log

describe('pushing on save', () => {
  it('logging, editing and deleting push once the switch is on and the token is live', async () => {
    const { health, hook, ready } = setup({ switchOn: true, connected: true })
    await ready
    const id = await saved(hook).create(toast)
    await waitFor(() => expect(health.created.map((point) => point.entry.name)).toEqual(['Toast']))
    await saved(hook).update(await entryOf(hook.result.current.log, id), { mealType: 'snack' })
    await waitFor(() => expect(health.created.map((point) => point.entry.mealType)).toEqual(['snack']))
    await saved(hook).softDelete(id)
    await waitFor(() => expect(health.created).toEqual([]))
  })

  it('restoring a deleted entry whose removal already synced creates it in Google Health again', async () => {
    const { health, hook, ready } = setup({ switchOn: true, connected: true })
    await ready
    const id = await saved(hook).create(toast)
    await waitFor(() => expect(health.created.map((point) => point.entry.name)).toEqual(['Toast']))
    await saved(hook).softDelete(id)
    await waitFor(() => expect(health.created).toEqual([]))
    await saved(hook).restore(id)
    await waitFor(() => expect(health.created.map((point) => point.entry.name)).toEqual(['Toast']))
  })

  it('with the switch off saves and never touches Google Health', async () => {
    const { log, health, hook } = setup({ switchOn: false, connected: true })
    await saved(hook).create(toast)
    await Promise.resolve()
    expect(health.created).toEqual([])
    expect(await log.unsynced()).toHaveLength(1)
  })
})

describe('connecting from the chip', () => {
  it('a refused connect shows a plain message, not the library text', async () => {
    const { health, hook, ready } = setup({ switchOn: true, connected: false })
    await ready
    await saved(hook).create(toast)
    await waitFor(() => expect(hook.result.current.chip).not.toBeNull())
    render(<SnackbarHost />)
    health.refuseConsent('popup_closed_by_user')
    act(() => hook.result.current.chip?.connect())
    expect(await screen.findByText("Couldn't connect to Google Health. Try again.")).toBeInTheDocument()
    expect(screen.queryByText('popup_closed_by_user')).not.toBeInTheDocument()
  })
})

describe('pushing water', () => {
  const glass = { drankAt: new Date(2026, 2, 10, 9), amountMl: nutrition.milliliters(200) }

  it('logging water and deleting it push and then remove a hydration data point', async () => {
    const { health, hook, ready } = setup({ switchOn: true, connected: true })
    await ready
    const id = await hook.result.current.water.create(glass)
    await waitFor(() => expect(health.hydrated.map((logged) => logged.point)).toEqual([glass]))
    await hook.result.current.water.softDelete(id)
    await waitFor(() => expect(health.hydrated).toEqual([]))
  })

  it('with the switch off saves and never touches Google Health', async () => {
    const { water, health, hook } = setup({ switchOn: false, connected: true })
    await hook.result.current.water.create(glass)
    await Promise.resolve()
    expect(health.hydrated).toEqual([])
    expect(await water.unsynced()).toHaveLength(1)
  })
})
