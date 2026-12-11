import { core } from 'data-platform'
import { describe, expect, it } from 'vitest'
import { addItemLink } from './catalogue-add-item-link.ts'
import { url } from './url.ts'

describe('addItemLink', () => {
  it("points at the Catalogue's items route with the barcode and where to return to", () => {
    const link = addItemLink(core.barcode('7290000000001'), url('https://home.example/nutrition/#/day/2026-03-10/log'))
    expect(link).toBe('/home-catalogue/#/items?barcode=7290000000001&return=https%3A%2F%2Fhome.example%2Fnutrition%2F%23%2Fday%2F2026-03-10%2Flog')
  })
})
