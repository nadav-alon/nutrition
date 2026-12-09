import { collection, deleteField, doc, getDoc, getDocFromCache, onSnapshot, serverTimestamp, setDoc, writeBatch, updateDoc, type DocumentData, type DocumentReference, type DocumentSnapshot, type Firestore, type UpdateData, type WriteBatch } from 'firebase/firestore'
import { core, nutrition } from 'data-platform'
import { watchItems } from 'data-platform/client'
import { settleInBackground } from '../settle-in-background.ts'
import { refusalChannel } from '../refusals.ts'
import { byItemName, byName, type Foods, type SavedFood } from './foods.ts'

/**
 * `Foods` over the platform's `foods` collection, as the signed-in Member that `db` belongs to.
 * A stored document that does not parse as a Food is left out of the list rather than failing it.
 */
export function firestoreFoods(db: Firestore): Foods {
  const foods = collection(db, nutrition.FOODS_COLLECTION)
  const refusals = refusalChannel()
  return {
    watchRefusals: refusals.watch,
    watch(listener, onError) {
      return onSnapshot(foods, (snapshot) => {
        const live: SavedFood[] = []
        for (const snap of snapshot.docs) {
          const data = snap.data()
          if (data.deletedAt !== undefined) continue
          const parsed = nutrition.foodSchema.safeParse(data)
          if (!parsed.success) continue
          const { name, place, servingLabel, perServing, mlPerServing, estimated, itemId } = parsed.data
          live.push({ id: nutrition.foodId(snap.id), name, place, servingLabel, perServing, ...(mlPerServing !== undefined && { mlPerServing }), estimated: estimated === true, ...(itemId !== undefined && { itemId: core.itemId(itemId) }) })
        }
        listener(live.sort(byName))
      }, (error) => onError?.(error))
    },
    watchItems(listener, onError) {
      return watchItems(
        db,
        (watched) => listener(watched.map(({ id, item }) => ({ id, name: item.name })).sort(byItemName)),
        { onError },
      )
    },
    async add({ name, place, servingLabel, perServing, mlPerServing, estimated, itemId }) {
      const ref = doc(foods)
      const data = {
        name,
        ...(place === undefined ? {} : { place }),
        ...(servingLabel === undefined ? {} : { servingLabel }),
        perServing,
        ...(mlPerServing === undefined ? {} : { mlPerServing }),
        ...(estimated ? { estimated: true } : {}),
        ...(itemId === undefined ? {} : { itemId }),
      }
      if (itemId === undefined) settleInBackground('Food', setDoc(ref, data), refusals.report)
      else {
        // The rules link a Food to an Item only in a batch that also writes the Item's claim on it.
        const batch = writeBatch(db)
        batch.set(ref, data)
        batch.set(doc(db, core.ITEM_FOODS_COLLECTION, itemId), { foodId: ref.id })
        settleInBackground('Food', batch.commit(), refusals.report)
      }
      return nutrition.foodId(ref.id)
    },
    async edit(id, { name, place, servingLabel, perServing, mlPerServing, estimated, itemId }) {
      const cleared = (value: string | null) => (value === null ? deleteField() : value)
      const ref = doc(foods, id)
      const snapshot = await assertLive(ref)
      const batch = writeBatch(db)
      batch.update(ref, {
        ...(name === undefined ? {} : { name }),
        ...(place === undefined ? {} : { place: cleared(place) }),
        ...(servingLabel === undefined ? {} : { servingLabel: cleared(servingLabel) }),
        ...(perServing === undefined ? {} : { perServing }),
        ...(mlPerServing === undefined ? {} : { mlPerServing: mlPerServing === null ? deleteField() : mlPerServing }),
        ...(estimated === undefined ? {} : { estimated: estimated ? true : deleteField() }),
        ...(itemId === undefined ? {} : { itemId: cleared(itemId) }),
      })
      if (itemId !== undefined) await linkInBatch(batch, ref, snapshot.data()?.itemId, itemId)
      settleInBackground('Food', batch.commit(), refusals.report)
    },
    async softDelete(id) {
      await updateLive(id, { deletedAt: serverTimestamp() })
    },
    async restore(id) {
      const ref = doc(foods, id)
      await assertExists(ref)
      settleInBackground('Food', updateDoc(ref, { deletedAt: deleteField() }), refusals.report)
    },
  }

  /**
   * Adds to `batch` the claim writes that move the Food at `ref` from the Item `previous` to `next` (`null` for none):
   * the platform refuses a link without the Item's claim, and a released claim is hard-deleted. The old claim is
   * only released when it is the Food's own; a Food linked before claims existed holds none.
   */
  async function linkInBatch(batch: WriteBatch, ref: DocumentReference, previous: string | undefined, next: core.ItemId | null): Promise<void> {
    if (previous === (next ?? undefined)) return
    if (previous !== undefined) {
      const claim = doc(db, core.ITEM_FOODS_COLLECTION, previous)
      // Unreadable (offline, never cached) leaves the claim: the platform lets the next Food take over one whose holder no longer links.
      const held = await readCacheFirst(claim).then((snap) => snap.data()?.foodId === ref.id, () => false)
      if (held) batch.delete(claim)
    }
    if (next !== null) batch.set(doc(db, core.ITEM_FOODS_COLLECTION, next), { foodId: ref.id })
  }

  /** Updates a Food the local cache holds live, resolving on the local write; see `assertLive` for what that trusts. */
  async function updateLive(id: string, data: UpdateData<DocumentData>): Promise<void> {
    const ref = doc(foods, id)
    await assertLive(ref)
    settleInBackground('Food', updateDoc(ref, data), refusals.report)
  }
}

/**
 * Rejects unless the Food is live. The local cache answers when it holds the document, so a Food just
 * written or listed is checked without the server; one it has never seen is read from the server,
 * so with the network off that rejects with Firestore's "client is offline" error rather than `No such Food`.
 * The cache can be stale: a Food another device soft-deleted still passes until the watch hears of it, so an
 * edit then lands on the soft-deleted document, a second soft delete rewrites `deletedAt`, and a Food removed
 * server-side is refused only in the log. This is accepted, as for Log Entries.
 */
async function assertLive(ref: DocumentReference): Promise<DocumentSnapshot> {
  const snapshot = await readCacheFirst(ref)
  if (!isLive(snapshot)) throw new Error(`No such Food: ${ref.id}`)
  return snapshot
}

/** Rejects unless the Food exists, live or soft-deleted. It reads as `assertLive` does, so the same cache-first and offline caveats apply. */
async function assertExists(ref: DocumentReference): Promise<void> {
  const snapshot = await readCacheFirst(ref)
  if (!snapshot.exists()) throw new Error(`No such Food: ${ref.id}`)
}

function readCacheFirst(ref: DocumentReference): Promise<DocumentSnapshot> {
  return getDocFromCache(ref).catch(() => getDoc(ref))
}

/** Whether the document exists and has not been soft-deleted. */
function isLive(snapshot: DocumentSnapshot): boolean {
  return snapshot.exists() && snapshot.data().deletedAt === undefined
}
