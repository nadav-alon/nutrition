import { expect } from 'vitest'

/** Asserts the input is household-ui's Checkbox; the only place that knows its class name. */
export function expectKitCheckbox(input: HTMLElement): void {
  expect(input.closest('.ui-checkbox')).not.toBeNull()
}
