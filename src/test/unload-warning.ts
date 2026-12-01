/** Whether closing or reloading the page now raises the browser's own warning. */
export function closingTheTabIsWarned() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}
