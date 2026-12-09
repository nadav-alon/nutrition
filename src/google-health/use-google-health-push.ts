import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import type { LogStore } from '../log/log-store.ts'
import type { WaterLog } from '../water/water-log.ts'
import type { SettingsPort } from '../settings/settings-port.ts'
import { NotLinkedError } from './google-health.ts'
import type { GoogleHealth } from './google-health.ts'
import { syncToGoogleHealth } from './sync-to-google-health.ts'

/** What the Sync chip shows: how many entries wait on Google Health. */
export interface SyncChip {
  readonly queued: number
  /** Connects to Google, then syncs. Call it straight from the tap: the consent popup needs the gesture. */
  readonly connect: () => void
}

/** Connecting to Google failed, whatever the library said. */
class ConnectError extends Error {
  override readonly name = 'ConnectError'
}

/** What the Member sees for a failed attempt. */
function describeFailure(error: Error): string {
  if (error instanceof ConnectError) return "Couldn't connect to Google Health. Try again."
  return error instanceof NotLinkedError ? 'Link your Google account in the Google Health app' : error.message
}

/** `log` with every save followed by `afterSave`, which is not awaited: a save never waits on, or fails with, the sync. */
function savingThen(log: LogStore, afterSave: () => void): LogStore {
  return {
    ...log,
    async create(entry) {
      const id = await log.create(entry)
      afterSave()
      return id
    },
    async update(entry, edit) {
      await log.update(entry, edit)
      afterSave()
    },
    async softDelete(id) {
      await log.softDelete(id)
      afterSave()
    },
    async restore(id) {
      await log.restore(id)
      afterSave()
    },
  }
}

/** `water` with every save followed by `afterSave`, as `savingThen` does for the Log store. */
function waterSavingThen(water: WaterLog, afterSave: () => void): WaterLog {
  return {
    ...water,
    async create(entry) {
      const id = await water.create(entry)
      afterSave()
      return id
    },
    async softDelete(id) {
      await water.softDelete(id)
      afterSave()
    },
    async restore(id) {
      await water.restore(id)
      afterSave()
    },
  }
}

/**
 * Pushes the Member's Log Entries and Water Entries to Google Health while their switch is on: after each save through
 * the returned `log`, and when the switch is found on. With the switch off Google Health is never
 * touched and there is no chip. The chip shows while entries wait and the sync could not clear them.
 */
export function useGoogleHealthPush(
  store: LogStore,
  waterStore: WaterLog,
  settings: SettingsPort,
  googleHealth: GoogleHealth,
): { log: LogStore; water: WaterLog; chip: SyncChip | null } {
  const on = useRef(false)
  // Runs are chained, so two saves in quick succession never push the same entry twice.
  const running = useRef<Promise<unknown>>(Promise.resolve())
  const [waiting, setWaiting] = useState<{ queued: number } | null>(null)
  const queuedNow = useRef(0)
  queuedNow.current = waiting?.queued ?? 0

  /** Keeps the chip and tells the Member in a snackbar, once per failed attempt, unless they have since turned the switch off. */
  const failWith = useMemo(
    () => (error: unknown) => {
      if (!on.current) return
      setWaiting({ queued: queuedNow.current })
      showSnackbar({ text: error instanceof Error ? describeFailure(error) : 'Sync failed' })
    },
    [],
  )
  const connecting = useRef(false)

  const sync = useMemo(
    () => () => {
      if (!on.current) return
      running.current = running.current
        .then(() => syncToGoogleHealth({ log: store, water: waterStore }, googleHealth))
        .then((result) => {
          if (!on.current) return
          queuedNow.current = result.queued
          // Nothing waiting means no chip, whatever the status: a missing token matters only to entries that need it.
          setWaiting(result.queued === 0 ? null : { queued: result.queued })
          if (result.queued > 0 && result.status === 'failed') showSnackbar({ text: describeFailure(result.error) })
        })
        .catch(failWith)
    },
    [store, waterStore, googleHealth, failWith],
  )

  useEffect(
    () =>
      settings.watchGoogleHealthSync(
        (next) => {
          on.current = next
          if (next) sync()
          else setWaiting(null)
        },
        (error) => {
          setWaiting({ queued: queuedNow.current })
          showSnackbar({ text: `Could not read your Google Health setting: ${error.message}` })
        },
      ),
    [settings, sync],
  )

  const log = useMemo(() => savingThen(store, sync), [store, sync])
  const water = useMemo(() => waterSavingThen(waterStore, sync), [waterStore, sync])
  const chip = useMemo<SyncChip | null>(
    () =>
      waiting === null
        ? null
        : {
            ...waiting,
            connect: () => {
              // Called before any await, so the popup opens inside the tap.
              if (connecting.current) return
              connecting.current = true
              googleHealth
                .connect()
                .then(sync, () => failWith(new ConnectError()))
                .finally(() => {
                  connecting.current = false
                })
            },
          },
    [waiting, googleHealth, sync, failWith],
  )
  return { log, water, chip }
}
