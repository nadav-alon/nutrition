import { nutrition } from 'data-platform'
import type { GoogleHealthSyncListener, SettingsPort, WaterSizes, WaterSizesListener } from './settings-port.ts'

/** An in-memory `SettingsPort`, starting with the switch off and the default water sizes. */
export function fakeSettingsPort(): SettingsPort {
  let on = false
  let sizes: WaterSizes = { glassMl: nutrition.DEFAULT_GLASS_ML, bottleMl: nutrition.DEFAULT_BOTTLE_ML }
  const listeners = new Set<GoogleHealthSyncListener>()
  const sizeListeners = new Set<WaterSizesListener>()
  return {
    watchGoogleHealthSync(onChange) {
      listeners.add(onChange)
      onChange(on)
      return () => listeners.delete(onChange)
    },
    watchWaterSizes(onChange) {
      sizeListeners.add(onChange)
      onChange(sizes)
      return () => sizeListeners.delete(onChange)
    },
    async setWaterSizes(next) {
      sizes = { ...sizes, ...next }
      for (const listener of sizeListeners) listener(sizes)
    },
    async setGoogleHealthSync(next) {
      if (next === on) return
      on = next
      for (const listener of listeners) listener(on)
    },
  }
}
