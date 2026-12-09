import { describe, expect, it, vi } from 'vitest'
import { nutrition } from 'data-platform'
import type { WaterEntry, WaterLog } from './water-log.ts'

const DAY_START = new Date('2026-03-10T00:00:00Z')
const DAY_END = new Date('2026-03-11T00:00:00Z')

function watchDay(log: WaterLog) {
  let latest: readonly WaterEntry[] | undefined
  const unsubscribe = log.watchDay(DAY_START, DAY_END, (entries) => {
    latest = entries
  })
  return {
    unsubscribe,
    async amounts(amounts: readonly number[]) {
      await vi.waitFor(() => expect(latest?.map((entry) => entry.amountMl)).toEqual(amounts))
    },
  }
}

const at = (iso: string, ml: number) => ({ drankAt: new Date(iso), amountMl: nutrition.milliliters(ml) })

/** The behaviour every `WaterLog` shares; `make` returns a log for a Member with no Water Entries. */
export function waterLogContract(name: string, make: () => Promise<WaterLog>) {
  describe(`${name} as a WaterLog`, () => {
    it('delivers an empty array for a Day with no water', async () => {
      const watcher = watchDay(await make())
      await watcher.amounts([])
      watcher.unsubscribe()
    })

    it('delivers the Day\'s entries oldest first, and only that Day\'s', async () => {
      const log = await make()
      await log.create(at('2026-03-10T15:00:00Z', 946))
      await log.create(at('2026-03-10T08:00:00Z', 200))
      await log.create(at('2026-03-11T08:00:00Z', 300))
      const watcher = watchDay(log)
      await watcher.amounts([200, 946])
      watcher.unsubscribe()
    })

    it('delivers a newly created entry live', async () => {
      const log = await make()
      const watcher = watchDay(log)
      await watcher.amounts([])
      await log.create(at('2026-03-10T08:00:00Z', 200))
      await watcher.amounts([200])
      watcher.unsubscribe()
    })

    it('drops a soft-deleted entry and brings it back on restore', async () => {
      const log = await make()
      const id = await log.create(at('2026-03-10T08:00:00Z', 200))
      const watcher = watchDay(log)
      await watcher.amounts([200])
      await log.softDelete(id)
      await watcher.amounts([])
      await log.restore(id)
      await watcher.amounts([200])
      watcher.unsubscribe()
    })
  })
}
