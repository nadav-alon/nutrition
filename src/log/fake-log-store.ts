import { nutrition } from 'data-platform'
import { applyEdit } from './apply-edit.ts'
import { unsyncedEntry, unsyncedHydrationEntry } from './unsynced-entry.ts'
import { assertNewLogEntry, type LogEntry, type LogStore, type NewLogEntry } from './log-store.ts'
import { fakeRefusals, type Unsubscribe } from '../refusals.ts'

interface Watcher {
  readonly start: Date
  readonly end: Date
  readonly onEntries: (entries: readonly LogEntry[]) => void
}

/** An in-memory `LogStore` that can also be told the server refused a write. */
export interface FakeLogStore extends LogStore {
  /** Reports a refused write to every `watchRefusals` subscriber. */
  refuseWrite(error?: unknown): void
}

/** An in-memory `LogStore`; the Firestore adapter must pass the same contract. */
export function fakeLogStore(): FakeLogStore {
  const refusals = fakeRefusals()
  const entries = new Map<nutrition.LogEntryId, LogEntry>()
  const deleted = new Set<nutrition.LogEntryId>()
  const watchers = new Set<Watcher>()
  let counter = 0

  const inDay = ({ start, end }: Watcher) =>
    [...entries.values()]
      .filter((entry) => !deleted.has(entry.id) && entry.eatenAt >= start && entry.eatenAt < end)
      .sort((a, b) => a.eatenAt.getTime() - b.eatenAt.getTime())

  const notify = () => {
    for (const watcher of watchers) watcher.onEntries(inDay(watcher))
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
    async recent(limit) {
      return [...entries.values()]
        .filter((entry) => !deleted.has(entry.id))
        .sort((a, b) => b.eatenAt.getTime() - a.eatenAt.getTime())
        .slice(0, limit)
    },
    async create(entry: NewLogEntry) {
      assertNewLogEntry(entry)
      const id = nutrition.logEntryId(`entry-${counter++}`)
      entries.set(id, { ...entry, id })
      notify()
      return id
    },
    async update(entry, edit) {
      if (!entries.has(entry.id)) return
      const edited = applyEdit(entry, edit)
      entries.set(entry.id, edited)
      notify()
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
      const entry = entries.get(id)
      if (!entry) throw new Error(`No Log Entry ${id}`)
      const { googleHealthStale: _stale, ...matching } = entry
      entries.set(id, { ...matching, googleHealthId })
      notify()
    },
    async recordRemoved(id) {
      const entry = entries.get(id)
      if (!entry) throw new Error(`No Log Entry ${id}`)
      const { googleHealthId: _id, googleHealthStale: _stale, ...neverPushed } = entry
      entries.set(id, neverPushed)
      notify()
    },
    async recordHydrationPushed(id, googleHealthId) {
      const entry = entries.get(id)
      if (!entry) throw new Error(`No Log Entry ${id}`)
      const { hydrationGoogleHealthStale: _stale, ...matching } = entry
      entries.set(id, { ...matching, hydrationGoogleHealthId: googleHealthId })
      notify()
    },
    async recordHydrationRemoved(id) {
      const entry = entries.get(id)
      if (!entry) throw new Error(`No Log Entry ${id}`)
      const { hydrationGoogleHealthId: _id, hydrationGoogleHealthStale: _stale, ...neverPushed } = entry
      entries.set(id, neverPushed)
      notify()
    },
    async unsyncedHydration() {
      return [...entries.values()]
        .sort((a, b) => a.eatenAt.getTime() - b.eatenAt.getTime())
        .flatMap((entry) => unsyncedHydrationEntry(entry, deleted.has(entry.id)) ?? [])
    },
    async unsynced() {
      return [...entries.values()]
        .sort((a, b) => a.eatenAt.getTime() - b.eatenAt.getTime())
        .flatMap((entry) => unsyncedEntry(entry, deleted.has(entry.id)) ?? [])
    },
  }
}
