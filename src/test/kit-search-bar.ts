import { expect } from 'vitest'

/** Asserts the input is household-ui's SearchBar; the only place that knows its class name. */
export function expectKitSearchBar(input: HTMLElement): void {
  expect(input.closest('.ui-search-bar')).not.toBeNull()
}
