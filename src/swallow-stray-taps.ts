/** How long after a screen returns to the Day a second tap of the same double tap can still arrive. */
const STRAY_TAP_WINDOW_MS = 400

/**
 * Makes the document ignore clicks for a moment. A Save that leaves its screen at once lets a
 * double tap's second tap land on whatever the destination shows at the same spot; this stops that
 * tap activating it. Returns a function that ends the window early, for when its owner goes away.
 */
export function swallowStrayTaps(): () => void {
  const swallow = (event: Event) => {
    event.stopPropagation()
    event.preventDefault()
  }
  const stop = () => {
    clearTimeout(timer)
    document.removeEventListener('click', swallow, true)
  }
  document.addEventListener('click', swallow, true)
  const timer = setTimeout(stop, STRAY_TAP_WINDOW_MS)
  return stop
}
