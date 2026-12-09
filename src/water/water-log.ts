import type { nutrition } from 'data-platform'
import type { OnRefused, Unsubscribe } from '../refusals.ts'

/** A Water Entry as the app reads it. */
export interface WaterEntry {
  readonly id: string
  readonly amountMl: nutrition.Milliliters
  readonly drankAt: Date
  /** The Google Health hydration data point this entry was pushed as. Absent means it has not been pushed. */
  readonly googleHealthId?: nutrition.GoogleHealthId
}

/** What logging water needs. */
export type NewWaterEntry = Omit<WaterEntry, 'id' | 'googleHealthId'>

/**
 * What a Water Entry still needs from Google Health: `create` a live entry never pushed, `remove` a
 * soft-deleted one still carrying its data point.
 */
export interface UnsyncedWaterEntry {
  readonly work: 'create' | 'remove'
  readonly entry: WaterEntry
}

/** `entry` with its push work tagged, or `undefined` when nothing is outstanding; both adapters build `unsynced()` from it. */
export function unsyncedWaterEntry(entry: WaterEntry, isDeleted: boolean): UnsyncedWaterEntry | undefined {
  if (isDeleted) return entry.googleHealthId === undefined ? undefined : { work: 'remove', entry }
  return entry.googleHealthId === undefined ? { work: 'create', entry } : undefined
}

/** The signed-in Member's Water Entries. A soft-deleted entry is never returned by a read. */
export interface WaterLog {
  /**
   * Calls `onEntries` with the live Water Entries drunk in `[start, end)`, oldest first, now and
   * again after every change. An empty Day is an empty array.
   */
  watchDay(
    start: Date,
    end: Date,
    onEntries: (entries: readonly WaterEntry[]) => void,
    onError?: (error: Error) => void,
  ): Unsubscribe
  /**
   * Calls `onRefused` each time the server later refuses a write that had already resolved on the
   * local write, which rolls the entry back out of the Day.
   */
  watchRefusals(onRefused: OnRefused): Unsubscribe
  /** Logs water; resolves once the write is in the local cache, with the new entry's id. */
  create(entry: NewWaterEntry): Promise<string>
  /** Soft deletes an entry. Deleting one already deleted is a no-op. */
  softDelete(id: string): Promise<void>
  /** Brings a soft-deleted entry back onto its Day. Restoring a live entry is a no-op. */
  restore(id: string): Promise<void>
  /**
   * Every entry with push work outstanding, across Days, oldest drunk first; soft-deleted entries
   * appear only while awaiting removal from Google Health. Nothing outstanding is an empty array.
   */
  unsynced(): Promise<readonly UnsyncedWaterEntry[]>
  /** Records that the entry is now Google Health data point `googleHealthId`. Works on a soft-deleted entry; rejects for one that does not exist. */
  recordPushed(id: string, googleHealthId: nutrition.GoogleHealthId): Promise<void>
  /** Records that the entry's data point is gone from Google Health. Works on a soft-deleted entry; rejects for one that does not exist. */
  recordRemoved(id: string): Promise<void>
}
