import { useEffect, useRef } from 'preact/hooks'

/** How long after a screen returns to the Day a second tap of the same double tap can still arrive. */
const STRAY_TAP_WINDOW_MS = 400

/** The events one tap produces; each is swallowed, so the destination shows no pressed state or ripple either. */
const TAP_EVENTS = ['pointerdown', 'mousedown', 'touchstart', 'click'] as const

/**
 * Opens a window in which the document ignores taps. A Save that leaves its screen at once lets a
 * double tap's second tap land on whatever the destination shows at the same spot; this stops that
 * tap activating it. Returns a function that ends the window early.
 */
export function openStrayTapWindow(): () => void {
  const swallow = (event: Event) => {
    event.stopPropagation()
    event.preventDefault()
  }
  const stop = () => {
    clearTimeout(timer)
    for (const type of TAP_EVENTS) document.removeEventListener(type, swallow, true)
  }
  for (const type of TAP_EVENTS) document.addEventListener(type, swallow, { capture: true, passive: false })
  const timer = setTimeout(stop, STRAY_TAP_WINDOW_MS)
  return stop
}

/**
 * The stray-tap guard for one component: the returned `arm` opens a window (ending any still open),
 * and the window ends when the component unmounts.
 */
export function useStrayTapGuard(): () => void {
  const end = useRef(() => {})
  useEffect(() => () => end.current(), [])
  return () => {
    end.current()
    end.current = openStrayTapWindow()
  }
}
