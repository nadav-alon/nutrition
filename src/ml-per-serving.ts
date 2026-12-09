import { nutrition } from 'data-platform'

/** The message shown for an ml per Serving that is neither empty nor a number above zero. */
export const ML_PER_SERVING_ERROR = 'Enter a number above zero, or leave empty.'

/**
 * What an ml per Serving field's text stands for: `undefined` for an empty field (not a Drink),
 * the volume for a number above zero, or an `error` for anything else, including text the number
 * input could not parse (`badInput`, which it reports as empty).
 */
export function parseMlPerServing(text: string, badInput = false): { error: string } | { ml: nutrition.Milliliters | undefined } {
  const trimmed = text.trim()
  if (badInput) return { error: ML_PER_SERVING_ERROR }
  if (trimmed === '') return { ml: undefined }
  const value = Number(trimmed)
  if (!(value > 0) || !Number.isFinite(value)) return { error: ML_PER_SERVING_ERROR }
  return { ml: nutrition.milliliters(value) }
}
