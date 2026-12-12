import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { errorMessage } from './error-message.ts'

/**
 * The Undo action every snackbar offers: it calls `undo`. The snackbar outlives the screen that showed it,
 * so an undo failure is reported on a snackbar, not in screen state.
 */
export function undoAction(undo: () => Promise<void>): { label: string; onAction: () => void } {
  return {
    label: 'Undo',
    onAction: () => void undo().catch((err: unknown) => showSnackbar({ text: errorMessage(err, 'Could not undo.') })),
  }
}
