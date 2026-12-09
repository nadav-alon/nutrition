import { describe, expect, it } from 'vitest'
import { nutrition } from 'data-platform'
import { fakeSettingsPort } from './fake-settings-port.ts'
import { settingsPortContract, watchSizes } from './settings-port.contract.ts'

settingsPortContract('fakeSettingsPort', async () => fakeSettingsPort())

describe('fakeSettingsPort water sizes', () => {
  it('delivers a size a test sets, live, keeping the other', () => {
    const port = fakeSettingsPort()
    const watcher = watchSizes(port)
    port.setWaterSizes({ glassMl: nutrition.milliliters(250) })
    watcher.stop()
    expect(watcher.seen).toEqual([
      { glassMl: 200, bottleMl: 946 },
      { glassMl: 250, bottleMl: 946 },
    ])
  })
})
