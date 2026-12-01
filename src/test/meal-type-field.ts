import { fireEvent, screen, within } from '@testing-library/preact'
import { nutrition } from 'data-platform'
import { expect } from 'vitest'
import { mealTypeLabel } from '../log/meal-type-label.ts'
import { expectKitSegmentedButton, expectKitSegmentedButtonFill } from './kit-segmented-button.ts'

function mealTypeGroup(): HTMLElement {
  const group = screen.getByRole('group', { name: 'Meal type' })
  expectKitSegmentedButton(group)
  return group
}

/** Asserts the Meal type segmented button fills the form column. */
export function expectMealTypeFills(): void {
  expectKitSegmentedButtonFill(mealTypeGroup())
}

/** Picks a Meal Type in the kit segmented button, by its label. */
export function pickMealType(label: string): void {
  fireEvent.click(within(mealTypeGroup()).getByRole('button', { name: label }))
}

/** Asserts the segmented Meal type offers the platform's Meal Types, in order, and has exactly `label` selected. */
export function expectMealType(label: string): void {
  const buttons = within(mealTypeGroup()).getAllByRole('button')
  expect(buttons.map((b) => b.textContent)).toEqual(nutrition.MEAL_TYPES.map(mealTypeLabel))
  expect(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent)).toEqual([label])
}
