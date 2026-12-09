import type { nutrition } from 'data-platform'

/** Receives whether the Member's Google Health switch is on. */
export type GoogleHealthSyncListener = (on: boolean) => void

/** The Member's glass and bottle sizes, in ml. */
export interface WaterSizes {
  readonly glassMl: nutrition.Milliliters
  readonly bottleMl: nutrition.Milliliters
}

/** Receives the Member's glass and bottle sizes. */
export type WaterSizesListener = (sizes: WaterSizes) => void

/**
 * The signed-in Member's **Nutrition Settings**, read and written. Adapters are bound to one Member,
 * so no method takes a uid.
 */
export interface SettingsPort {
  /**
   * Calls `onChange` with the current state of the Member's Google Health switch, then again on every
   * change. The switch is off when the Member has no settings document or the document lacks the
   * field; that is not an error. Returns the function that stops listening.
   */
  watchGoogleHealthSync(onChange: GoogleHealthSyncListener, onError: (error: Error) => void): () => void
  /**
   * Calls `onChange` with the Member's glass and bottle sizes, then again on every change. A size
   * the Member has not set, or a Member with no settings document, reads as the platform's default
   * (200 ml glass, 946 ml bottle). Returns the function that stops listening.
   */
  watchWaterSizes(onChange: WaterSizesListener, onError: (error: Error) => void): () => void
  /** Turns the Member's Google Health switch on or off, leaving their water sizes as they were. */
  setGoogleHealthSync(on: boolean): Promise<void>
  /**
   * Sets the glass and bottle sizes given, leaving a size left out as it was (so still the default
   * for a Member who never set it) and the Google Health switch as it was.
   */
  setWaterSizes(sizes: Partial<WaterSizes>): Promise<void>
}
