import type { nutrition } from 'data-platform'
import type { OnRefused, Unsubscribe } from '../refusals.ts'

/** A Water Entry as the app reads it. */
export interface WaterEntry {
  readonly id: string
  readonly amountMl: nutrition.Milliliters
  readonly drankAt: Date
}

/** What logging water needs. */
export type NewWaterEntry = Omit<WaterEntry, 'id'>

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
}
