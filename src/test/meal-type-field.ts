import { fireEvent, screen, within } from '@testing-library/preact'
import { expect } from 'vitest'

function mealTypeGroup(): HTMLElement {
  const group = screen.getByRole('group', { name: 'Meal type' })
  expect(group.classList.contains('ui-segmented')).toBe(true)
  return group
}

/** Picks a Meal Type in the kit segmented button, by its label. */
export function pickMealType(label: string): void {
  fireEvent.click(within(mealTypeGroup()).getByRole('button', { name: label }))
}

/** Asserts the segmented Meal type is offering all four options and has exactly `label` selected. */
export function expectMealType(label: string): void {
  const buttons = within(mealTypeGroup()).getAllByRole('button')
  expect(buttons).toHaveLength(4)
  expect(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent)).toEqual([label])
}
