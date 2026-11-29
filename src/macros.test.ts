import { describe, expect, it } from 'vitest'
import { MACROS } from './macros.ts'

describe('MACROS', () => {
  it('lists the four macros with the labels each screen shows', () => {
    expect(MACROS.map(({ key, label, fieldLabel }) => [key, label, fieldLabel])).toEqual([
      ['kcal', 'Calories', 'Calories (kcal)'],
      ['proteinG', 'Protein', 'Protein (g)'],
      ['carbsG', 'Carbs', 'Carbs (g)'],
      ['fatG', 'Fat', 'Fat (g)'],
    ])
  })
})
