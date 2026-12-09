import { describe, expect, it, vi } from 'vitest'
import { core } from 'data-platform'
import { openFoodFacts } from './open-food-facts.ts'

const BARCODE = core.barcode('7290000000001')

function answering(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }))
}

describe('openFoodFacts', () => {
  it("asks for the barcode's product and nothing else about the Member", async () => {
    const fetchJson = answering(200, { status: 0 })
    await openFoodFacts(fetchJson)(BARCODE)
    expect(fetchJson).toHaveBeenCalledOnce()
    const url = new URL((fetchJson.mock.calls[0] as unknown as [string])[0])
    expect(url.origin + url.pathname).toBe('https://world.openfoodfacts.org/api/v2/product/7290000000001.json')
  })

  it("reads a product's per-serving values and serving size when it has them", async () => {
    const fetchJson = answering(200, {
      status: 1,
      product: {
        product_name: ' Protein drink ',
        serving_size: '250 ml',
        quantity: '1 l',
        nutriments: { 'energy-kcal_serving': 120, proteins_serving: 25, carbohydrates_serving: 3.04, fat_serving: 1.5, 'energy-kcal_100g': 1 },
      },
    })
    expect(await openFoodFacts(fetchJson)(BARCODE)).toEqual({
      name: 'Protein drink',
      servingLabel: '250 ml',
      perServing: { kcal: '120', proteinG: '25', carbsG: '3', fatG: '1.5' },
    })
  })

  it("scales its per-100 g values to the package's quantity when it has no per-serving ones", async () => {
    const fetchJson = answering(200, {
      status: 1,
      product: {
        product_name: 'Hummus',
        quantity: '400 g',
        nutriments: { 'energy-kcal_100g': 300, proteins_100g: 8, carbohydrates_100g: 10, fat_100g: 25 },
      },
    })
    expect(await openFoodFacts(fetchJson)(BARCODE)).toEqual({
      name: 'Hummus',
      servingLabel: '400 g',
      perServing: { kcal: '1200', proteinG: '32', carbsG: '40', fatG: '100' },
    })
  })

  it.each([
    ['a barcode it does not know', 404, { status: 0, status_verbose: 'product not found' }],
    ['a known barcode flagged as not found', 200, { status: 0 }],
    ['a product with no name', 200, { status: 1, product: { nutriments: { 'energy-kcal_serving': 1, proteins_serving: 1, carbohydrates_serving: 1, fat_serving: 1 } } }],
    ['a product with no Nutrition', 200, { status: 1, product: { product_name: 'Mystery', nutriments: {} } }],
    ['per-100 g values with no quantity to scale by', 200, { status: 1, product: { product_name: 'Mystery', nutriments: { 'energy-kcal_100g': 1, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 } } }],
  ])('resolves to nothing for %s', async (_case, status, body) => {
    expect(await openFoodFacts(answering(status, body))(BARCODE)).toBeUndefined()
  })

  it('rejects when Open Food Facts answers with a failure or cannot be reached', async () => {
    await expect(openFoodFacts(answering(503, {}))(BARCODE)).rejects.toThrow('503')
    await expect(openFoodFacts(vi.fn(async () => Promise.reject(new TypeError('offline'))))(BARCODE)).rejects.toThrow('offline')
  })
})
