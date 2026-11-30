/**
 * Lets a write the local cache already holds finish on the server without anyone waiting for it. A
 * server rejection rolls the write back out of the cache, which the watch then shows.
 */
export function settleInBackground(noun: string, write: Promise<void>): void {
  write.catch((error: unknown) => console.error(`A ${noun} write was refused by the server`, error))
}
