import { expect } from 'vitest'

/** Asserts the group is household-ui's SegmentedButton; the only place that knows its class name. */
export function expectKitSegmentedButton(group: HTMLElement): void {
  expect(group.classList.contains('ui-segmented')).toBe(true)
}
