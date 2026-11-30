import type { OnRefused } from './log/log-store.ts'

/**
 * Lets a write the local cache already holds finish on the server without anyone waiting for it. A
 * server rejection rolls the write back out of the cache, which the watch then shows; it is logged,
 * and handed to `onRefused` when the caller reports it further.
 */
export function settleInBackground(noun: string, write: Promise<void>, onRefused?: OnRefused): void {
  write.catch((error: unknown) => {
    console.error(`A ${noun} write was refused by the server`, error)
    onRefused?.(error)
  })
}
