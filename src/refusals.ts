/** What a port hands back from a subscription: call it to stop listening. */
export type Unsubscribe = () => void

/** What hears of a write the server refused: the error it was refused with. */
export type OnRefused = (error: unknown) => void

/** The subscribers to refused writes, shared by every refusable port's adapters: `watch` is `watchRefusals`, `report` fans a refusal out. */
export function refusalChannel(): { watch: (onRefused: OnRefused) => Unsubscribe; report: OnRefused } {
  const watchers = new Set<OnRefused>()
  return {
    watch(onRefused) {
      watchers.add(onRefused)
      return () => watchers.delete(onRefused)
    },
    report(error) {
      for (const watcher of watchers) watcher(error)
    },
  }
}

/** A `refusalChannel` for a fake port, which also lets a test say the server refused a write. */
export function fakeRefusals(): { watch: (onRefused: OnRefused) => Unsubscribe; refuseWrite: (error?: unknown) => void } {
  const { watch, report } = refusalChannel()
  return { watch, refuseWrite: (error = new Error('Refused by the server')) => report(error) }
}
