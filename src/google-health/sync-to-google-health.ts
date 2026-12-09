import { nutrition } from 'data-platform'
import type { LogStore, UnsyncedEntry } from '../log/log-store.ts'
import type { UnsyncedWaterEntry, WaterLog } from '../water/water-log.ts'
import { HealthRequestError, NotConnectedError, NotLinkedError, dataPointName } from './google-health.ts'
import type { GoogleHealth } from './google-health.ts'

/** The failures the Google Health port promises; anything else is a bug and is thrown. */
export type GoogleHealthError = NotLinkedError | NotConnectedError | HealthRequestError

/**
 * What a run of `syncToGoogleHealth` did. `pushed` and `queued` count data-point pushes, not entries:
 * a Drink is two (nutrition and hydration). `queued` is how many pushes are still outstanding
 * afterwards, for the Sync chip.
 */
export type SyncResult =
  | { readonly status: 'not-connected'; readonly queued: number }
  | { readonly status: 'synced'; readonly pushed: number; readonly queued: number }
  | {
      readonly status: 'failed'
      readonly pushed: number
      readonly queued: number
      readonly error: GoogleHealthError
    }

/** The Member's two logs, which both feed Google Health. */
export interface SyncedStores {
  readonly log: LogStore
  readonly water: WaterLog
}

/** One piece of push work: a data point to create, replace or remove. */
type Task = () => Promise<void>

/** Removes the entry's nutrition data point and records the removal, so a later failure never leaves a stale id. */
async function remove({ entry }: UnsyncedEntry, logStore: LogStore, googleHealth: GoogleHealth): Promise<void> {
  if (entry.googleHealthId === undefined) throw new Error(`Log Entry ${entry.id} has no data point to remove`)
  await googleHealth.remove([dataPointName(entry.googleHealthId)])
  await logStore.recordRemoved(entry.id)
}

async function push(item: UnsyncedEntry, logStore: LogStore, googleHealth: GoogleHealth): Promise<void> {
  const { work, entry } = item
  switch (work) {
    case 'create':
      break
    case 'replace':
      // Recording the removal keeps a failed create from leaving a stale id behind, so the retry is
      // a plain create rather than a second delete of a data point that is already gone.
      await remove(item, logStore, googleHealth)
      break
    case 'remove':
      await remove(item, logStore, googleHealth)
      return
  }
  const name = await googleHealth.create(entry)
  await logStore.recordPushed(entry.id, nutrition.googleHealthId(name))
}

/** The drink's hydration data point, worked like the nutrition one. Its volume is rounded to whole ml, since Servings can be fractional. */
async function pushHydration({ work, entry }: UnsyncedEntry, logStore: LogStore, googleHealth: GoogleHealth): Promise<void> {
  if (work !== 'create') {
    if (entry.hydrationGoogleHealthId === undefined) throw new Error(`Log Entry ${entry.id} has no hydration data point to remove`)
    await googleHealth.removeHydration([dataPointName(entry.hydrationGoogleHealthId)])
    await logStore.recordHydrationRemoved(entry.id)
    if (work === 'remove') return
  }
  if (entry.mlPerServing === undefined) throw new Error(`Log Entry ${entry.id} is not a Drink`)
  const name = await googleHealth.createHydration({ amountMl: nutrition.milliliters(Math.round(entry.mlPerServing * entry.servings)), drankAt: entry.eatenAt })
  await logStore.recordHydrationPushed(entry.id, nutrition.googleHealthId(name))
}

async function pushWater({ work, entry }: UnsyncedWaterEntry, water: WaterLog, googleHealth: GoogleHealth): Promise<void> {
  if (work === 'remove') {
    if (entry.googleHealthId === undefined) throw new Error(`Water Entry ${entry.id} has no data point to remove`)
    await googleHealth.removeHydration([dataPointName(entry.googleHealthId)])
    await water.recordRemoved(entry.id)
    return
  }
  const name = await googleHealth.createHydration({ amountMl: entry.amountMl, drankAt: entry.drankAt })
  await water.recordPushed(entry.id, nutrition.googleHealthId(name))
}

const isGoogleHealthError = (error: unknown): error is GoogleHealthError =>
  error instanceof NotLinkedError || error instanceof NotConnectedError || error instanceof HealthRequestError

/**
 * Works through the Log store's nutrition queue, then its hydration queue, then the Water log's queue,
 * in order against Google Health. Does nothing when not connected. Stops at the first failure, leaving
 * that piece of work and the rest queued for the next run. Only the port's own errors are reported as a
 * failure; anything else is thrown.
 */
export async function syncToGoogleHealth({ log, water }: SyncedStores, googleHealth: GoogleHealth): Promise<SyncResult> {
  const tasks: Task[] = [
    ...(await log.unsynced()).map((item): Task => () => push(item, log, googleHealth)),
    ...(await log.unsyncedHydration()).map((item): Task => () => pushHydration(item, log, googleHealth)),
    ...(await water.unsynced()).map((item): Task => () => pushWater(item, water, googleHealth)),
  ]
  if (!googleHealth.isConnected()) return { status: 'not-connected', queued: tasks.length }
  let pushed = 0
  for (const task of tasks) {
    try {
      await task()
    } catch (error) {
      if (!isGoogleHealthError(error)) throw error
      return { status: 'failed', pushed, queued: tasks.length - pushed, error }
    }
    pushed++
  }
  return { status: 'synced', pushed, queued: 0 }
}
