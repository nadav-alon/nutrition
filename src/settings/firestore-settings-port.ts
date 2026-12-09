import { deleteField, doc, onSnapshot, setDoc, type Firestore } from 'firebase/firestore'
import { nutrition, type core } from 'data-platform'
import type { SettingsPort } from './settings-port.ts'

/**
 * A `SettingsPort` over `nutritionSettings/{uid}`. The switch is stored as `googleHealthSync: true`
 * and off as the field's absence, which is also how a Member with no document reads.
 */
export function firestoreSettingsPort(db: Firestore, uid: core.Uid): SettingsPort {
  const ref = doc(db, nutrition.NUTRITION_SETTINGS_COLLECTION, uid)
  return {
    watchGoogleHealthSync(onChange, onError) {
      return onSnapshot(
        ref,
        (snapshot) => {
          if (!snapshot.exists()) return onChange(false)
          const parsed = nutrition.nutritionSettingsSchema.safeParse(snapshot.data())
          if (parsed.success) onChange(parsed.data.googleHealthSync === true)
          else onError(new Error(`Malformed Nutrition Settings document: ${parsed.error.message}`))
        },
        onError,
      )
    },
    watchWaterSizes(onChange, onError) {
      return onSnapshot(
        ref,
        (snapshot) => {
          const parsed = nutrition.nutritionSettingsSchema.safeParse(snapshot.exists() ? snapshot.data() : {})
          if (!parsed.success) return onError(new Error(`Malformed Nutrition Settings document: ${parsed.error.message}`))
          onChange({
            glassMl: parsed.data.glassMl ?? nutrition.DEFAULT_GLASS_ML,
            bottleMl: parsed.data.bottleMl ?? nutrition.DEFAULT_BOTTLE_ML,
          })
        },
        onError,
      )
    },
    async setGoogleHealthSync(on) {
      // The rules refuse `false` and a hard delete, so off is a document without the field. A merge,
      // so the water sizes beside it survive.
      await setDoc(ref, { googleHealthSync: on ? true : deleteField() }, { merge: true })
    },
    async setWaterSizes({ glassMl, bottleMl }) {
      await setDoc(ref, { ...(glassMl !== undefined && { glassMl }), ...(bottleMl !== undefined && { bottleMl }) }, { merge: true })
    },
  }
}
