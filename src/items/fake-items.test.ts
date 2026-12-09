import { fakeItems } from './fake-items.ts'
import { itemsContract } from './items.contract.ts'

itemsContract('fakeItems', async () => {
  const items = fakeItems()
  return { items, seed: async (name, barcode, state) => items.seed(name, barcode, state) }
})
