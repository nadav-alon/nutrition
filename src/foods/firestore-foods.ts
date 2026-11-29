import { collection, deleteField, doc, getDoc, getDocFromCache, onSnapshot, serverTimestamp, setDoc, updateDoc, type DocumentReference, type DocumentSnapshot, type Firestore } from 'firebase/firestore'
import { nutrition } from 'data-platform'
import { byName, type Foods, type SavedFood } from './foods.ts'

/**
 * `Foods` over the platform's `foods` collection, as the signed-in Member that `db` belongs to.
 * A stored document that does not parse as a Food is left out of the list rather than failing it.
 */
export function firestoreFoods(db: Firestore): Foods {
  const foods = collection(db, nutrition.FOODS_COLLECTION)
  return {
    watch(listener, onError) {
      return onSnapshot(foods, (snapshot) => {
        const live: SavedFood[] = []
        for (const snap of snapshot.docs) {
          const data = snap.data()
          if (data.deletedAt !== undefined) continue
          const parsed = nutrition.foodSchema.safeParse(data)
          if (!parsed.success) continue
          const { name, place, servingLabel, perServing, estimated } = parsed.data
          live.push({ id: nutrition.foodId(snap.id), name, place, servingLabel, perServing, estimated: estimated === true })
        }
        listener(live.sort(byName))
      }, (error) => onError?.(error))
    },
    async add({ name, place, servingLabel, perServing, estimated }) {
      const ref = doc(foods)
      settleInBackground(
        setDoc(ref, {
          name,
          ...(place === undefined ? {} : { place }),
          ...(servingLabel === undefined ? {} : { servingLabel }),
          perServing,
          ...(estimated ? { estimated: true } : {}),
        }),
      )
      return nutrition.foodId(ref.id)
    },
    async edit(id, { name, place, servingLabel, perServing, estimated }) {
      const cleared = (value: string | null) => (value === null ? deleteField() : value)
      const ref = doc(foods, id)
      await assertLive(ref)
      settleInBackground(
        updateDoc(ref, {
          ...(name === undefined ? {} : { name }),
          ...(place === undefined ? {} : { place: cleared(place) }),
          ...(servingLabel === undefined ? {} : { servingLabel: cleared(servingLabel) }),
          ...(perServing === undefined ? {} : { perServing }),
          ...(estimated === undefined ? {} : { estimated: estimated ? true : deleteField() }),
        }),
      )
    },
    async softDelete(id) {
      const ref = doc(foods, id)
      await assertLive(ref)
      settleInBackground(updateDoc(ref, { deletedAt: serverTimestamp() }))
    },
  }
}

/**
 * Rejects unless the Food is live. The local cache answers when it holds the document, so a Food just
 * written or listed is checked without the server; one it has never seen is read from the server.
 */
async function assertLive(ref: DocumentReference): Promise<void> {
  const snapshot = await getDocFromCache(ref).catch(() => getDoc(ref))
  if (!isLive(snapshot)) throw new Error(`No such Food: ${ref.id}`)
}

/**
 * Lets a write the local cache already holds finish on the server without anyone waiting for it. A
 * server rejection rolls the write back out of the cache, which the watch then shows.
 */
function settleInBackground(write: Promise<void>): void {
  write.catch((error: unknown) => console.error('A Food write was refused by the server', error))
}

/** Whether the document exists and has not been soft-deleted. */
function isLive(snapshot: DocumentSnapshot): boolean {
  return snapshot.exists() && snapshot.data().deletedAt === undefined
}
