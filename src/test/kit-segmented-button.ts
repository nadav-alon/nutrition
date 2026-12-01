import { expect } from 'vitest'

/** Asserts the group is household-ui's SegmentedButton; the only place that knows its class name. */
export function expectKitSegmentedButton(group: HTMLElement): void {
  expect(group.classList.contains('ui-segmented')).toBe(true)
}

/** Asserts the group opted into the kit's fill option, which spans the column below 600px; the only place that knows its class name. */
export function expectKitSegmentedButtonFill(group: HTMLElement): void {
  expect(group.classList.contains('ui-segmented--fill')).toBe(true)
}
