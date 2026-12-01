import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { useEffect } from 'preact/hooks'
import type { OnRefused, Unsubscribe } from './refusals.ts'

/** Tells the Member, whichever screen they are on, that a write to `source` was refused and rolled back. */
export function useRefusalSnackbar(source: { watchRefusals(onRefused: OnRefused): Unsubscribe }, text: string) {
  useEffect(() => source.watchRefusals(() => showSnackbar({ text })), [source, text])
}
