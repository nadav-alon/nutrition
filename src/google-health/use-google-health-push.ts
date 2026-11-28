import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { LogStore } from '../log/log-store.ts'
import type { SettingsPort } from '../settings/settings-port.ts'
import { NotLinkedError } from './google-health.ts'
import type { GoogleHealth } from './google-health.ts'
import { syncToGoogleHealth } from './sync-to-google-health.ts'

/** What the Sync chip shows: how many entries wait on Google Health, and why the last attempt did not clear them. */
export interface SyncChip {
  readonly queued: number
  readonly error?: string
  /** Connects to Google, then syncs. Call it straight from the tap: the consent popup needs the gesture. */
  readonly connect: () => void
}

/** What the Member sees for a failed attempt. */
function describeFailure(error: Error): string {
  return error instanceof NotLinkedError ? 'Link your Google account in the Google Health app' : error.message
}

/** `log` with every save followed by `afterSave`, which is not awaited: a save never waits on, or fails with, the sync. */
function savingThen(log: LogStore, afterSave: () => void): LogStore {
  return {
    watchDay: (start, end, onEntries, onError) => log.watchDay(start, end, onEntries, onError),
    recent: (limit) => log.recent(limit),
    unsynced: () => log.unsynced(),
    recordPushed: (id, googleHealthId) => log.recordPushed(id, googleHealthId),
    recordRemoved: (id) => log.recordRemoved(id),
    async create(entry) {
      const id = await log.create(entry)
      afterSave()
      return id
    },
    async update(id, edit) {
      await log.update(id, edit)
      afterSave()
    },
    async softDelete(id) {
      await log.softDelete(id)
      afterSave()
    },
  }
}

/**
 * Pushes the Member's Log Entries to Google Health while their switch is on: after each save through
 * the returned `log`, and when the switch is found on. With the switch off Google Health is never
 * touched and there is no chip. The chip shows while entries wait and the sync could not clear them.
 */
export function useGoogleHealthPush(
  store: LogStore,
  settings: SettingsPort,
  googleHealth: GoogleHealth,
): { log: LogStore; chip: SyncChip | null } {
  const on = useRef(false)
  // Runs are chained, so two saves in quick succession never push the same entry twice.
  const running = useRef<Promise<unknown>>(Promise.resolve())
  const [waiting, setWaiting] = useState<{ queued: number; error?: string } | null>(null)
  const queuedNow = useRef(0)
  queuedNow.current = waiting?.queued ?? 0

  const sync = useMemo(
    () => () => {
      if (!on.current) return
      running.current = running.current
        .then(() => syncToGoogleHealth(store, googleHealth))
        .then((result) => {
          if (!on.current) return
          queuedNow.current = result.queued
          setWaiting(
            result.status === 'synced'
              ? null
              : result.status === 'failed'
                ? { queued: result.queued, error: describeFailure(result.error) }
                : { queued: result.queued },
          )
        })
        .catch((error: unknown) => {
          setWaiting({ queued: queuedNow.current, error: error instanceof Error ? error.message : 'Sync failed' })
        })
    },
    [store, googleHealth],
  )

  useEffect(
    () =>
      settings.watchGoogleHealthSync(
        (next) => {
          on.current = next
          if (next) sync()
          else setWaiting(null)
        },
        () => {},
      ),
    [settings, sync],
  )

  const log = useMemo(() => savingThen(store, sync), [store, sync])
  const chip = useMemo<SyncChip | null>(
    () =>
      waiting === null
        ? null
        : {
            ...waiting,
            connect: () => {
              // Called before any await, so the popup opens inside the tap.
              googleHealth.connect().then(sync, (error: Error) => {
                setWaiting({ queued: queuedNow.current, error: describeFailure(error) })
              })
            },
          },
    [waiting, googleHealth, sync],
  )
  return { log, chip }
}
