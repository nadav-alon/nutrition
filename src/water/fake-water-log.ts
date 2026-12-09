import { fakeRefusals, type Unsubscribe } from '../refusals.ts'
import { unsyncedWaterEntry, type WaterEntry, type WaterLog } from './water-log.ts'

interface Watcher {
  readonly start: Date
  readonly end: Date
  readonly onEntries: (entries: readonly WaterEntry[]) => void
}

/** An in-memory `WaterLog` that can also be told the server refused a write. */
export interface FakeWaterLog extends WaterLog {
  /** Reports a refused write to every `watchRefusals` subscriber. */
  refuseWrite(error?: unknown): void
}

/** An in-memory `WaterLog`; the Firestore adapter must pass the same contract. */
export function fakeWaterLog(): FakeWaterLog {
  const refusals = fakeRefusals()
  const entries = new Map<string, WaterEntry>()
  const deleted = new Set<string>()
  const watchers = new Set<Watcher>()
  let counter = 0

  const inDay = ({ start, end }: Watcher) =>
    [...entries.values()]
      .filter((entry) => !deleted.has(entry.id) && entry.drankAt >= start && entry.drankAt < end)
      .sort((a, b) => a.drankAt.getTime() - b.drankAt.getTime())

  const notify = () => {
    for (const watcher of watchers) watcher.onEntries(inDay(watcher))
  }

  const existing = (id: string) => {
    const entry = entries.get(id)
    if (!entry) throw new Error(`No Water Entry ${id}`)
    return entry
  }

  return {
    refuseWrite: refusals.refuseWrite,
    watchRefusals: refusals.watch,
    watchDay(start, end, onEntries): Unsubscribe {
      const watcher = { start, end, onEntries }
      watchers.add(watcher)
      onEntries(inDay(watcher))
      return () => watchers.delete(watcher)
    },
    async create(entry) {
      const id = `water-${counter++}`
      entries.set(id, { ...entry, id })
      notify()
      return id
    },
    async softDelete(id) {
      deleted.add(id)
      notify()
    },
    async restore(id) {
      deleted.delete(id)
      notify()
    },
    async recordPushed(id, googleHealthId) {
      entries.set(id, { ...existing(id), googleHealthId })
      notify()
    },
    async recordRemoved(id) {
      const { googleHealthId: _id, ...neverPushed } = existing(id)
      entries.set(id, neverPushed)
      notify()
    },
    async unsynced() {
      return [...entries.values()]
        .sort((a, b) => a.drankAt.getTime() - b.drankAt.getTime())
        .flatMap((entry) => unsyncedWaterEntry(entry, deleted.has(entry.id)) ?? [])
    },
  }
}
