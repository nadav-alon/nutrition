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

    describe('the Google Health queue', () => {
      const pushed = nutrition.googleHealthId('users/me/dataTypes/hydration-log/dataPoints/1')
      const queue = async (log: WaterLog) => (await log.unsynced()).map(({ work, entry }) => [work, entry.amountMl, entry.googleHealthId])

      it('holds every entry never pushed, across Days, oldest first, tagged create', async () => {
        const log = await make()
        await log.create(at('2026-03-11T08:00:00Z', 300))
        await log.create(at('2026-03-09T08:00:00Z', 200))
        expect(await queue(log)).toEqual([
          ['create', 200, undefined],
          ['create', 300, undefined],
        ])
      })

      it('leaves out an entry deleted before it was pushed, and one pushed', async () => {
        const log = await make()
        const gone = await log.create(at('2026-03-10T08:00:00Z', 200))
        const done = await log.create(at('2026-03-10T09:00:00Z', 300))
        await log.softDelete(gone)
        await log.recordPushed(done, pushed)
        expect(await queue(log)).toEqual([])
      })

      it('queues the removal of a pushed entry that is deleted, until the removal is recorded', async () => {
        const log = await make()
        const id = await log.create(at('2026-03-10T08:00:00Z', 200))
        await log.recordPushed(id, pushed)
        await log.softDelete(id)
        expect(await queue(log)).toEqual([['remove', 200, pushed]])
        await log.recordRemoved(id)
        expect(await queue(log)).toEqual([])
      })

      it('queues a restored entry whose data point was removed to be created again', async () => {
        const log = await make()
        const id = await log.create(at('2026-03-10T08:00:00Z', 200))
        await log.recordPushed(id, pushed)
        await log.softDelete(id)
        await log.recordRemoved(id)
        await log.restore(id)
        expect(await queue(log)).toEqual([['create', 200, undefined]])
      })

      it('leaves a restored entry still carrying its data point alone', async () => {
        const log = await make()
        const id = await log.create(at('2026-03-10T08:00:00Z', 200))
        await log.recordPushed(id, pushed)
        await log.softDelete(id)
        await log.restore(id)
        expect(await queue(log)).toEqual([])
      })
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
