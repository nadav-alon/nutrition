import { expect } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/preact'

const title = 'Discard changes?'

/** The "Discard changes?" prompt; throws when it is not open. */
export function discardDialog(): HTMLElement {
  return screen.getByRole('dialog', { name: title })
}

/** Whether any dialog is open. */
export function noDialogOpen(): boolean {
  return screen.queryByRole('dialog') === null
}

export function chooseInDiscardDialog(choice: 'Discard' | 'Keep editing'): void {
  fireEvent.click(within(discardDialog()).getByRole('button', { name: choice }))
}

/**
 * Makes `leave` record `history.state` at the moment it is called. A leave that runs while the
 * dialog's own history entry is current (`ui-dialog`) pushes a route instead of popping, as Back would.
 */
export function stateWhenCalled(leave: { mockImplementation: (impl: () => void) => unknown }): () => unknown {
  let state: unknown
  leave.mockImplementation(() => {
    state = history.state
  })
  return () => state
}

export function expectNotOnDialogEntry(state: unknown): void {
  expect((state as Record<string, unknown> | null)?.['ui-dialog']).toBeUndefined()
}
