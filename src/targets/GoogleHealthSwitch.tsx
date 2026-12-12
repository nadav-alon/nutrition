import { useEffect, useId, useState } from 'preact/hooks'
import { SectionHeading } from 'household-ui/ui/SectionHeading.tsx'
import { Switch } from 'household-ui/ui/Switch.tsx'
import type { SettingsPort } from '../settings/settings-port.ts'

/**
 * The Member's Push to Google Health switch, read from and written to the settings port at once.
 * The section and its heading render at once; the switch and its notes wait until the port first reports,
 * so a tap never acts on a guessed state.
 */
export function GoogleHealthSwitch({ settings }: { settings: SettingsPort }) {
  const noteId = useId()
  const headingId = useId()
  const [pushOn, setPushOn] = useState<boolean | null>(null)
  const [pushError, setPushError] = useState<string | null>(null)

  useEffect(() => {
    return settings.watchGoogleHealthSync(
      (on) => {
        setPushError(null)
        setPushOn(on)
      },
      (error) => setPushError(error.message),
    )
  }, [settings])

  async function handleToggle(on: boolean) {
    setPushError(null)
    try {
      await settings.setGoogleHealthSync(on)
    } catch (error) {
      setPushError(error instanceof Error ? error.message : 'Could not save the Google Health switch.')
    }
  }

  return (
    <section class="stack" aria-labelledby={headingId}>
      <hr class="section-divider" />
      <SectionHeading level={2} id={headingId}>
        Google Health
      </SectionHeading>
      {/* switch-field: one block outside the section's stack gap, so the notes sit directly under the switch label. */}
      {pushOn !== null && (
        <div class="switch-field">
          <Switch
            label="Push to Google Health"
            checked={pushOn}
            aria-describedby={noteId}
            onChange={(event) => {
              // The switch follows the port, not the click, so a failed write leaves it as it was.
              event.currentTarget.checked = pushOn
              void handleToggle(!pushOn)
            }}
          />
          <p id={noteId} class="switch-note">Pushing needs a Google account linked in the Google Health app.</p>
          {pushOn && <p class="switch-note">Log Entries are pushed after each save. Any that could not be pushed wait on the Day, under a Sync button.</p>}
        </div>
      )}
      {pushError !== null && <p role="alert">{pushError}</p>}
    </section>
  )
}
