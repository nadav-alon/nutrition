import type { nutrition } from 'data-platform'
import { servings, type Servings } from './servings.ts'

/** A Log Entry as the app reads it. `nutrition` is the totals for all `servings`, a snapshot taken when it was logged. */
export interface LogEntry {
  readonly id: nutrition.LogEntryId
  readonly name: string
  readonly source: nutrition.LogEntrySource
  readonly nutrition: nutrition.Nutrition
  readonly servings: Servings
  readonly mealType: nutrition.MealType
  readonly eatenAt: Date
  /** Set when the Nutrition is an estimate; only a Quick Entry carries it, a Food's entry leaves it to the Food. Absent means it is not. */
  readonly estimated?: true
  /** The Google Health data point this entry was pushed as. Absent means it has not been pushed. */
  readonly googleHealthId?: nutrition.GoogleHealthId
  /** Set when the pushed data point no longer matches the entry; only meaningful alongside `googleHealthId`. Absent means it matches. */
  readonly googleHealthStale?: true
}

/** What logging something needs: a Food's entry carries `source.foodId`, a Quick Entry's source is `{ kind: 'quick' }`. */
export type NewLogEntry = Omit<LogEntry, 'id' | 'googleHealthId' | 'googleHealthStale'>

/** The only fields of a Log Entry that change after logging. */
export type LogEntryEdit = Partial<Pick<LogEntry, 'servings' | 'mealType' | 'eatenAt'>>

/**
 * What a Log Entry still needs from Google Health: `create` a live entry never pushed, `replace`
 * a live one whose pushed data point is stale, `remove` a soft-deleted one still carrying its data point.
 */
export type PushWork = 'create' | 'replace' | 'remove'

/** A Log Entry with push work outstanding, tagged with that work. */
export interface UnsyncedEntry {
  readonly work: PushWork
  readonly entry: LogEntry
}

export type Unsubscribe = () => void

/** What hears of a write the server refused: the error it was refused with. */
export type OnRefused = (error: unknown) => void

/** The subscribers to refused writes, shared by both adapters: `watch` is `watchRefusals`, `report` fans a refusal out. */
export function refusalChannel(): { watch: (onRefused: OnRefused) => Unsubscribe; report: OnRefused } {
  const watchers = new Set<OnRefused>()
  return {
    watch(onRefused) {
      watchers.add(onRefused)
      return () => watchers.delete(onRefused)
    },
    report(error) {
      for (const watcher of watchers) watcher(error)
    },
  }
}

/**
 * The signed-in Member's Log Entries. Soft-deleted entries are never returned by any read except
 * `unsynced()`, which returns those still awaiting removal from Google Health.
 */
export interface LogStore {
  /**
   * Calls `onEntries` with the live entries eaten in `[start, end)`, oldest first, now and again
   * after every change. An empty Day is an empty array.
   */
  watchDay(
    start: Date,
    end: Date,
    onEntries: (entries: readonly LogEntry[]) => void,
    onError?: (error: Error) => void,
  ): Unsubscribe
  /**
   * Calls `onRefused` each time the server later refuses a `create`, `update` or `softDelete` that
   * had already resolved on the local write, which rolls the entry back out of the Day. Refusals
   * from before the subscription are not replayed.
   */
  watchRefusals(onRefused: OnRefused): Unsubscribe
  /** The most recent live entries across Days, newest first, at most `limit`; it feeds Recents. */
  recent(limit: number): Promise<readonly LogEntry[]>
  create(entry: NewLogEntry): Promise<nutrition.LogEntryId>
  /**
   * Changes servings, Meal Type and eaten time of `entry`, the Log Entry as the caller last read it,
   * and nothing else. Changing servings rescales the Nutrition totals from that snapshot, never from
   * the Food. Resolves once the write is in the local cache, without waiting on the server; it does
   * not check that the entry still exists or is live.
   */
  update(entry: LogEntry, edit: LogEntryEdit): Promise<void>
  /**
   * Soft deletes an entry; no read returns it again except `unsynced()`, while it awaits removal from
   * Google Health. Deleting one already deleted is a no-op.
   */
  softDelete(id: nutrition.LogEntryId): Promise<void>
  /**
   * Brings a soft-deleted entry back onto its Day exactly as it was, Google Health data point and
   * all, so it queues no push work beyond what it had before the delete: one still awaiting removal
   * from Google Health is left alone, and one whose data point was already removed is queued to be
   * created again. Restoring a live entry is a no-op.
   */
  restore(id: nutrition.LogEntryId): Promise<void>
  /**
   * Every entry with push work outstanding, across Days, oldest eaten first. Nothing outstanding is
   * an empty array.
   */
  unsynced(): Promise<readonly UnsyncedEntry[]>
  /**
   * Records that the entry is now Google Health data point `googleHealthId` and matches it: sets
   * the id and clears `googleHealthStale`. Works on a soft-deleted entry; rejects for one that does not exist.
   */
  recordPushed(id: nutrition.LogEntryId, googleHealthId: nutrition.GoogleHealthId): Promise<void>
  /**
   * Records that the entry's data point is gone from Google Health: clears `googleHealthId` and
   * `googleHealthStale`. Works on a soft-deleted entry; rejects for one that does not exist.
   */
  recordRemoved(id: nutrition.LogEntryId): Promise<void>
}

/** Throws unless `entry` is fit to be logged: positive servings and a name. Both adapters refuse the same entries. */
export function assertNewLogEntry(entry: NewLogEntry): void {
  servings(entry.servings)
  if (entry.name === '') throw new Error('A Log Entry needs a name')
}
