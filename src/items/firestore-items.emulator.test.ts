// @vitest-environment node
import { toBarcodes } from './barcode-seed.ts'
import { afterAll } from 'vitest'
import { core } from 'data-platform'
import { memberEmulator } from '../test/emulator.ts'
import { firestoreItems } from './firestore-items.ts'
import { itemsContract } from './items.contract.ts'

const emulator = memberEmulator()

afterAll(() => emulator.close())

itemsContract('firestoreItems', async () => {
  const db = await emulator.freshClient()
  let counter = 0
  return {
    items: firestoreItems(db),
    async seed(name, barcode, state = 'enough') {
      const id = core.itemId(`item-${++counter}`)
      await emulator.seed(`items/${id}`, { name, state, ...(barcode !== undefined && { barcodes: toBarcodes(barcode) }) })
      return id
    },
  }
})
