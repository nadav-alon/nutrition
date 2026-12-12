import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { undoAction } from './undo-action.ts'

/**
 * Tells the user `name` was deleted, with an Undo that calls `restore`. The snackbar outlives the screen
 * that deleted, so an undo failure is reported on the snackbar, not in screen state.
 */
export function showDeletedWithUndo(name: string, restore: () => Promise<void>): void {
  showSnackbar({
    text: `Deleted ${name}`,
    action: undoAction(restore),
  })
}
