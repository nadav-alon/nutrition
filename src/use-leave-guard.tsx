import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { ConfirmDialog } from 'household-ui/ui/ConfirmDialog.tsx'
import { afterPendingPop } from 'household-ui/ui/pendingPop.ts'

/**
 * Guards a screen with unsaved changes. While `dirty`, closing or reloading the page raises the
 * browser's own warning. `leave` is for in-app exits: it runs `onLeave` at once when nothing is
 * unsaved, otherwise opens `discardDialog` and runs it only if the Member chooses to discard.
 * The screen renders `discardDialog` once, anywhere in its tree.
 */
export function useLeaveGuard(dirty: boolean): { leave: (onLeave: () => void) => void; discardDialog: ComponentChildren } {
  const [pending, setPending] = useState<(() => void) | null>(null)
  const [discarded, setDiscarded] = useState<(() => void) | null>(null)
  // The dialog owns a history entry while open and pops it as it closes; the leave runs only once
  // that pop has landed, so it leaves the way Back does and not over a stale dialog entry.
  useEffect(() => {
    if (!discarded) return
    setDiscarded(null)
    afterPendingPop(discarded)
  }, [discarded])
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  return {
    leave: (onLeave) => (dirty ? setPending(() => onLeave) : onLeave()),
    discardDialog: pending && (
      <ConfirmDialog
        open
        title="Discard changes?"
        supportingText="Your unsaved changes will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          setPending(null)
          setDiscarded(() => pending)
        }}
        onCancel={() => setPending(null)}
      />
    ),
  }
}
