import { NotConnectedError } from './google-health.ts'
import type { GoogleHealth } from './google-health.ts'
import { googleHealth } from './google-health-adapter.ts'
import type { GisOauth2 } from './gis.ts'

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GisOauth2 } }
  }
}

/** Google Identity Services as `index.html` loads it, looked up at each use: the script may still be on its way when the app starts. */
const gis: GisOauth2 = {
  initTokenClient(config) {
    const oauth2 = window.google?.accounts?.oauth2
    if (!oauth2) throw new NotConnectedError('Google sign-in has not loaded')
    return oauth2.initTokenClient(config)
  },
}

/** The `GoogleHealth` adapter on the browser's fetch, clock and Google Identity Services. */
export function browserGoogleHealth(): GoogleHealth {
  return googleHealth({ gis, fetch: (input, init) => fetch(input, init), now: () => new Date() })
}
