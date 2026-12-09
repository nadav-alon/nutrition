import { Timestamp, collection, getDocs, deleteField, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, type DocumentSnapshot, type Firestore } from 'firebase/firestore'
import { nutrition, type core } from 'data-platform'
import { refusalChannel } from '../refusals.ts'
import { settleInBackground } from '../settle-in-background.ts'
import { unsyncedWaterEntry, type WaterEntry, type WaterLog } from './water-log.ts'

/** The Firestore adapter for `WaterLog`: `waterLogs/{uid}/entries`, one document per Water Entry. */
export function firestoreWaterLog(db: Firestore, uid: core.Uid): WaterLog {
  const entries = collection(db, nutrition.WATER_LOGS_COLLECTION, uid, nutrition.WATER_ENTRIES_COLLECTION)
  const refusals = refusalChannel()
  return {
    watchRefusals: refusals.watch,
    watchDay(start, end, onEntries, onError) {
      const day = query(entries, where('drankAt', '>=', Timestamp.fromDate(start)), where('drankAt', '<', Timestamp.fromDate(end)), orderBy('drankAt'))
      return onSnapshot(
        day,
        (snapshot) => onEntries(snapshot.docs.filter((d) => d.get('deletedAt') === undefined).flatMap((d) => toWaterEntry(d) ?? [])),
        onError,
      )
    },
    async create(entry) {
      const ref = doc(entries)
      settleInBackground('Water Entry', setDoc(ref, { drankAt: Timestamp.fromDate(entry.drankAt), amountMl: entry.amountMl }), refusals.report)
      return ref.id
    },
    async softDelete(id) {
      settleInBackground('Water Entry', updateDoc(doc(entries, id), { deletedAt: serverTimestamp() }), refusals.report)
    },
    async restore(id) {
      settleInBackground('Water Entry', updateDoc(doc(entries, id), { deletedAt: deleteField() }), refusals.report)
    },
    async recordPushed(id, googleHealthId) {
      // Queued behind any write still pending for the entry, so it lands after a create that has not reached the server.
      await updateDoc(doc(entries, id), { googleHealthId })
    },
    async recordRemoved(id) {
      await updateDoc(doc(entries, id), { googleHealthId: deleteField() })
    },
    async unsynced() {
      // Firestore cannot query for an absent field, so every entry is read and the outstanding ones kept.
      const { docs } = await getDocs(query(entries, orderBy('drankAt')))
      return docs.flatMap((snapshot) => {
        const entry = toWaterEntry(snapshot)
        return (entry && unsyncedWaterEntry(entry, snapshot.get('deletedAt') !== undefined)) ?? []
      })
    },
  }
}

/** A malformed document is skipped with a console warning naming it, so it cannot fail the rest of the Day. */
function toWaterEntry(snapshot: DocumentSnapshot): WaterEntry | undefined {
  const parsed = nutrition.waterEntrySchema.safeParse(snapshot.data({ serverTimestamps: 'estimate' }))
  if (!parsed.success) {
    console.warn(`Skipping malformed Water Entry ${snapshot.ref.path}`, parsed.error)
    return undefined
  }
  const { drankAt, amountMl, googleHealthId } = parsed.data
  return {
    id: snapshot.id,
    amountMl,
    ...(googleHealthId === undefined ? {} : { googleHealthId }),
    drankAt: drankAt instanceof Date ? drankAt : new Timestamp(drankAt.seconds, drankAt.nanoseconds).toDate(),
  }
}
