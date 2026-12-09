import { settleInBackground } from '../settle-in-background.ts'
import {
  Timestamp,
  collection,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
  type DocumentData,
  type DocumentSnapshot,
  type Firestore,
  type QueryDocumentSnapshot,
} from 'firebase/firestore'
import type { core } from 'data-platform'
import { nutrition } from 'data-platform'
import { applyEdit } from './apply-edit.ts'
import { servings } from './servings.ts'
import { unsyncedEntry, unsyncedHydrationEntry } from './unsynced-entry.ts'
import { assertNewLogEntry, type LogEntry, type LogStore, type NewLogEntry } from './log-store.ts'
import { refusalChannel } from '../refusals.ts'

/** The Firestore adapter for `LogStore`: `nutritionLogs/{uid}/entries`, one document per Log Entry. */
export function firestoreLogStore(db: Firestore, uid: core.Uid): LogStore {
  const entries = collection(db, nutrition.NUTRITION_LOGS_COLLECTION, uid, nutrition.LOG_ENTRIES_COLLECTION)

  const refusals = refusalChannel()

  return {
    watchRefusals: refusals.watch,
    watchDay(start, end, onEntries, onError) {
      const day = query(
        entries,
        where('eatenAt', '>=', Timestamp.fromDate(start)),
        where('eatenAt', '<', Timestamp.fromDate(end)),
        orderBy('eatenAt'),
      )
      return onSnapshot(
        day,
        (snapshot) => {
          onEntries(snapshot.docs.filter(isLive).map(toLogEntry).filter(isPresent))
        },
        onError,
      )
    },
    async recent(count) {
      const live: LogEntry[] = []
      let after: QueryDocumentSnapshot | undefined
      while (live.length < count) {
        const page = query(entries, orderBy('eatenAt', 'desc'), ...(after ? [startAfter(after)] : []), limit(count))
        const { docs } = await getDocs(page)
        live.push(...docs.filter(isLive).map(toLogEntry).filter(isPresent))
        if (docs.length < count) break
        after = docs[docs.length - 1]
      }
      return live.slice(0, count)
    },
    async create(entry: NewLogEntry) {
      assertNewLogEntry(entry)
      const ref = doc(entries)
      settleInBackground('Log Entry', setDoc(ref, toDocument(entry)), refusals.report)
      return nutrition.logEntryId(ref.id)
    },
    async update(entry, edit) {
      const edited = applyEdit(entry, edit)
      settleInBackground('Log Entry',
        updateDoc(doc(entries, entry.id), {
          servings: edited.servings,
          mealType: edited.mealType,
          eatenAt: Timestamp.fromDate(edited.eatenAt),
          nutrition: edited.nutrition,
          ...(edited.googleHealthStale && { googleHealthStale: true }),
          ...(edited.hydrationGoogleHealthStale && { hydrationGoogleHealthStale: true }),
        }),
        refusals.report,
      )
    },
    async softDelete(id) {
      settleInBackground('Log Entry', updateDoc(doc(entries, id), { deletedAt: serverTimestamp() }), refusals.report)
    },
    async restore(id) {
      settleInBackground('Log Entry', updateDoc(doc(entries, id), { deletedAt: deleteField() }), refusals.report)
    },
    async recordPushed(id, googleHealthId) {
      // Queued behind any write still pending for the entry, so it lands after a create that has not reached the server.
      await updateDoc(doc(entries, id), { googleHealthId, googleHealthStale: deleteField() })
    },
    async recordRemoved(id) {
      await updateDoc(doc(entries, id), { googleHealthId: deleteField(), googleHealthStale: deleteField() })
    },
    async recordHydrationPushed(id, hydrationGoogleHealthId) {
      await updateDoc(doc(entries, id), { hydrationGoogleHealthId, hydrationGoogleHealthStale: deleteField() })
    },
    async recordHydrationRemoved(id) {
      await updateDoc(doc(entries, id), { hydrationGoogleHealthId: deleteField(), hydrationGoogleHealthStale: deleteField() })
    },
    async unsynced() {
      return outstanding(unsyncedEntry)
    },
    async unsyncedHydration() {
      return outstanding(unsyncedHydrationEntry)
    },
  }

  async function outstanding(work: typeof unsyncedEntry) {
    // Firestore cannot query for an absent field, so every entry is read and the outstanding ones kept.
    const { docs } = await getDocs(query(entries, orderBy('eatenAt')))
    // A malformed document is skipped even when it is soft-deleted and carries a `googleHealthId`: its Google Health
    // record stays until the document is repaired, and the console warning is the only sign.
    return docs.flatMap((snapshot) => {
      const entry = toLogEntry(snapshot)
      return (entry && work(entry, !isLive(snapshot))) ?? []
    })
  }
}

/** Only the `NewLogEntry` fields are written, whatever else the argument carries. */
function toDocument(entry: NewLogEntry): DocumentData {
  return {
    name: entry.name,
    source: entry.source,
    nutrition: entry.nutrition,
    servings: entry.servings,
    mealType: entry.mealType,
    eatenAt: Timestamp.fromDate(entry.eatenAt),
    ...(entry.estimated && { estimated: true }),
    ...(entry.mlPerServing !== undefined && { mlPerServing: entry.mlPerServing }),
  }
}

/**
 * A write still waiting on the server holds its server timestamps as estimates, so a local read parses like a confirmed one.
 * A malformed document (the MCP server writes the same collection) is skipped with a console warning naming it, so it
 * cannot fail the rest of the log: the result is `undefined` for it.
 */
function toLogEntry(snapshot: DocumentSnapshot): LogEntry | undefined {
  const parsed = nutrition.logEntrySchema.safeParse(snapshot.data({ serverTimestamps: 'estimate' }))
  if (!parsed.success) {
    console.warn(`Skipping malformed Log Entry ${snapshot.ref.path}`, parsed.error)
    return undefined
  }
  const data = parsed.data
  const { eatenAt } = data
  return {
    id: nutrition.logEntryId(snapshot.id),
    name: data.name,
    source: data.source,
    nutrition: data.nutrition,
    servings: servings(data.servings),
    mealType: data.mealType,
    eatenAt: eatenAt instanceof Date ? eatenAt : new Timestamp(eatenAt.seconds, eatenAt.nanoseconds).toDate(),
    ...(data.estimated && { estimated: true as const }),
    ...(data.mlPerServing === undefined ? {} : { mlPerServing: data.mlPerServing }),
    ...(data.googleHealthId === undefined ? {} : { googleHealthId: data.googleHealthId }),
    ...(data.googleHealthStale === true ? { googleHealthStale: true as const } : {}),
    ...(data.hydrationGoogleHealthId === undefined ? {} : { hydrationGoogleHealthId: data.hydrationGoogleHealthId }),
    ...(data.hydrationGoogleHealthStale === true ? { hydrationGoogleHealthStale: true as const } : {}),
  }
}

function isPresent<T>(value: T | undefined): value is T {
  return value !== undefined
}

/** Whether a stored entry is live: it has no `deletedAt`. */
function isLive(snapshot: DocumentSnapshot): boolean {
  return snapshot.get('deletedAt') === undefined
}
