/** The mark on a row or screen whose Nutrition is an estimate, or nothing when it is not; for a row's `trailing` or beside a screen headline. */
export function estimatedMark(estimated: boolean | undefined) {
  return estimated ? <span class="estimated-mark">Estimated</span> : undefined
}
