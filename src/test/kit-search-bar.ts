import { fireEvent, screen } from '@testing-library/preact'
import { expect } from 'vitest'

/** Asserts the input is household-ui's SearchBar; the only place that knows its class name and clear-button name. */
export function expectKitSearchBar(input: HTMLElement): void {
  expect(input.closest('.ui-search-bar')).not.toBeNull()
}

/** Clicks the kit SearchBar's clear button. */
export function clearKitSearchBar(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
}
