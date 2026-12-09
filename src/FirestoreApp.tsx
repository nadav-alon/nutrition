import { useContext, useMemo } from 'preact/hooks'
import type { Firestore } from 'firebase/firestore'
import { App } from './App.tsx'
import { MemberContext } from './gate/account.tsx'
import { browserGoogleHealth } from './google-health/browser-google-health.ts'
import { openFoodFacts } from './open-food-facts/open-food-facts.ts'
import { firestoreFoods } from './foods/firestore-foods.ts'
import { firestoreItems } from './items/firestore-items.ts'
import { firestoreLogStore } from './log/firestore-log-store.ts'
import { firestoreSettingsPort } from './settings/firestore-settings-port.ts'
import { firestoreWaterLog } from './water/firestore-water-log.ts'
import { firestoreTargetsPort } from './targets/firestore-targets-port.ts'

/** The app on the Firestore adapters of the Log, Foods, Items, Settings and Targets ports, for the signed-in Member. Renders nothing outside an AuthGate. */
export function FirestoreApp({ db }: { db: Firestore }) {
  const member = useContext(MemberContext)
  const uid = member?.uid
  const ports = useMemo(
    () =>
      uid === undefined
        ? null
        : { log: firestoreLogStore(db, uid), foods: firestoreFoods(db), items: firestoreItems(db), targets: firestoreTargetsPort(db, uid), settings: firestoreSettingsPort(db, uid), water: firestoreWaterLog(db, uid), googleHealth: browserGoogleHealth(), lookUpProduct: openFoodFacts() },
    [db, uid],
  )
  return ports === null ? null : <App {...ports} />
}
