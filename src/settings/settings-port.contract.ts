import { describe, expect, it } from 'vitest'
import { nutrition } from 'data-platform'
import { watchDeliveries } from '../test/watch-deliveries.ts'
import type { SettingsPort, WaterSizes } from './settings-port.ts'

export function watchSwitch(port: SettingsPort) {
  return watchDeliveries<boolean>((onChange, onError) => port.watchGoogleHealthSync(onChange, onError))
}

export function watchSizes(port: SettingsPort) {
  return watchDeliveries<WaterSizes>((onChange, onError) => port.watchWaterSizes(onChange, onError))
}

/** The behaviour every `SettingsPort` shares; `make` returns a port for a Member with no settings document. */
export function settingsPortContract(name: string, make: () => Promise<SettingsPort>) {
  describe(`${name} as a SettingsPort`, () => {
    it('reads a Member with no settings document as the switch off', async () => {
      const watcher = watchSwitch(await make())
      await watcher.until(1)
      watcher.stop()
      expect(watcher.seen).toEqual([false])
      expect(watcher.errors).toEqual([])
    })

    it('delivers the switch as it is turned on and off, live', async () => {
      const port = await make()
      const watcher = watchSwitch(port)
      await watcher.until(1)
      await port.setGoogleHealthSync(true)
      await watcher.until(2)
      await port.setGoogleHealthSync(false)
      await watcher.until(3)
      watcher.stop()
      expect(watcher.seen).toEqual([false, true, false])
    })

    it('reads a Member with no settings document as the default glass and bottle', async () => {
      const watcher = watchSizes(await make())
      await watcher.until(1)
      watcher.stop()
      expect(watcher.seen).toEqual([{ glassMl: 200, bottleMl: 946 }])
    })

    it('delivers the glass and bottle sizes as they are set, live', async () => {
      const port = await make()
      const watcher = watchSizes(port)
      await watcher.until(1)
      await port.setWaterSizes({ glassMl: nutrition.milliliters(250), bottleMl: nutrition.milliliters(750) })
      await watcher.until(2)
      watcher.stop()
      expect(watcher.seen).toEqual([
        { glassMl: 200, bottleMl: 946 },
        { glassMl: 250, bottleMl: 750 },
      ])
    })

    it('sets only the size given, leaving the other at its default', async () => {
      const port = await make()
      await port.setWaterSizes({ bottleMl: nutrition.milliliters(750) })
      const watcher = watchSizes(port)
      await watcher.until(1)
      watcher.stop()
      expect(watcher.seen).toEqual([{ glassMl: 200, bottleMl: 750 }])
    })

    it('keeps the sizes when the switch is turned on and off, and the switch when the sizes are set', async () => {
      const port = await make()
      const sizes = { glassMl: nutrition.milliliters(250), bottleMl: nutrition.milliliters(750) }
      await port.setWaterSizes(sizes)
      await port.setGoogleHealthSync(true)
      await port.setGoogleHealthSync(false)
      const kept = watchSizes(port)
      await kept.until(1)
      kept.stop()
      expect(kept.seen).toEqual([sizes])
      await port.setGoogleHealthSync(true)
      await port.setWaterSizes({ glassMl: nutrition.milliliters(300), bottleMl: nutrition.milliliters(750) })
      const on = watchSwitch(port)
      await on.until(1)
      on.stop()
      expect(on.seen).toEqual([true])
    })

    it('reads the switch a later watcher finds as it was last set', async () => {
      const port = await make()
      await port.setGoogleHealthSync(true)
      const on = watchSwitch(port)
      await on.until(1)
      on.stop()
      expect(on.seen).toEqual([true])
      await port.setGoogleHealthSync(false)
      const off = watchSwitch(port)
      await off.until(1)
      off.stop()
      expect(off.seen).toEqual([false])
    })

    it('delivers nothing new when the switch is set to the value it already has', async () => {
      const port = await make()
      const watcher = watchSwitch(port)
      await watcher.until(1)
      await port.setGoogleHealthSync(true)
      await watcher.until(2)
      await port.setGoogleHealthSync(true)
      await port.setGoogleHealthSync(false)
      await watcher.until(3)
      watcher.stop()
      expect(watcher.seen).toEqual([false, true, false])
    })
  })
}
