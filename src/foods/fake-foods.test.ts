import { describe, expect, it } from 'vitest'
import { fakeFoods } from './fake-foods.ts'
import { foodsContract } from './foods.contract.ts'

foodsContract('fakeFoods', async () => fakeFoods())

describe('fakeFoods watchItems', () => {
  it('lists the Items added, by name, and tells a watcher about each', () => {
    const foods = fakeFoods()
    const seen: string[][] = []
    const stop = foods.watchItems((items) => seen.push(items.map((item) => item.name)))
    foods.addItem('Rice')
    foods.addItem('Beans')
    stop()
    foods.addItem('Lentils')
    expect(seen).toEqual([[], ['Rice'], ['Beans', 'Rice']])
  })
})
