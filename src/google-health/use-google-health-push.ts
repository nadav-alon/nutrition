import { useEffect, useMemo, useRef } from 'preact/hooks'
import type { LogStore } from '../log/log-store.ts'
import type { SettingsPort } from '../settings/settings-port.ts'
import type { GoogleHealth } from './google-health.ts'
import { syncToGoogleHealth } from './sync-to-google-health.ts'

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
 * the returned store, and when the switch is found on. With the switch off Google Health is never touched.
 */
export function useGoogleHealthPush(log: LogStore, settings: SettingsPort, googleHealth: GoogleHealth): LogStore {
  const on = useRef(false)
  // Runs are chained, so two saves in quick succession never push the same entry twice.
  const running = useRef<Promise<unknown>>(Promise.resolve())
  const sync = useMemo(
    () => () => {
      if (!on.current) return
      running.current = running.current.then(() => syncToGoogleHealth(log, googleHealth)).catch(() => undefined)
    },
    [log, googleHealth],
  )
  useEffect(
    () =>
      settings.watchGoogleHealthSync(
        (next) => {
          on.current = next
          sync()
        },
        () => {},
      ),
    [settings, sync],
  )
  return useMemo(() => savingThen(log, sync), [log, sync])
}
