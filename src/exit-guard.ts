/**
 * The screen currently holding unsaved changes, if any, as seen by the app's router. A screen that
 * can ask "Discard changes?" registers `ask`; the router calls it for every exit that is not the
 * screen's own (navigation destinations, history Back), passing what to run if the Member agrees.
 */
export interface ExitGuard {
  ask: (proceed: () => void) => void
}

export const exitGuard: { current: ExitGuard | null } = { current: null }

/** Runs `exit` at once, or once the Member has agreed to discard when a screen is guarding. */
export function guardedExit(exit: () => void): void {
  if (exitGuard.current) exitGuard.current.ask(exit)
  else exit()
}
