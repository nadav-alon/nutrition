import { describe, expect, it } from 'vitest'
import { nutrition } from 'data-platform'
import { fakeSettingsPort } from './fake-settings-port.ts'
import { settingsPortContract, watchSizes } from './settings-port.contract.ts'

settingsPortContract('fakeSettingsPort', async () => fakeSettingsPort())

describe('fakeSettingsPort water sizes', () => {
  it('delivers the sizes a test sets, live', () => {
    const port = fakeSettingsPort()
    const watcher = watchSizes(port)
    void port.setWaterSizes({ glassMl: nutrition.milliliters(250), bottleMl: nutrition.milliliters(750) })
    watcher.stop()
    expect(watcher.seen).toEqual([
      { glassMl: 200, bottleMl: 946 },
      { glassMl: 250, bottleMl: 750 },
    ])
  })
})
