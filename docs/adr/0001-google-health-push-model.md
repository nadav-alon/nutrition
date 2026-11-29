# Push Log Entries to Google Health from the browser, write-only, through a retryable queue

## Status

Accepted

## Context

Every Log Entry is meant to reach Google Health (see `CONTEXT.md`). The app is a PWA with no server of
its own, Google Health issues tokens through Google Identity Services' consent popup, and a Member
may edit or delete a Log Entry after it was pushed.

## Decision

- **The browser pushes directly.** The `GoogleHealth` port (`src/google-health/google-health.ts`) is
  implemented over Google Identity Services and `fetch`; there is no backend.
- **Write-only.** The only scope requested is `googlehealth.nutrition.writeonly`. Nothing is read back
  from Google Health, so Targets stay independent of Google Health's own goals.
- **The token is short-lived and has no refresh token.** It lasts about an hour. `connect()` must be
  called inside a user gesture (the Sync chip's tap); when the token is gone, entries wait.
- **Each Log Entry keeps the name of its data point** (`googleHealthId`), plus a `googleHealthStale`
  flag when it was edited after being pushed. That, with the soft delete, decides the outstanding work
  (`src/log/unsynced-entry.ts`): `create` (no id yet), `replace` (id and stale: delete the old data
  point, create a new one) or `remove` (soft-deleted with an id).
- **Pushing is a queue the Log store reports** (`LogStore.unsynced()`), worked in order by
  `syncToGoogleHealth`. It stops at the first failure and leaves the rest queued; a removal is
  recorded as soon as it succeeds, so a failed create never leaves a stale id and the retry is a plain
  create.
- **Saving never waits on Google Health.** A sync runs after each save and when the Member's
  "Push to Google Health" switch is found on, runs are chained so an entry is never pushed twice at
  once, and with the switch off Google Health is never touched.
- **The Sync chip shows only while entries wait** and the last attempt did not clear them; a missing
  token matters only to entries that need it. An account not linked to Google Health is reported to
  the Member as such.
- **Estimated is not sent.** A data point carries the name as logged, the Meal Type, the Nutrition
  totals and a one-minute interval starting at the eaten time.

## Consequences

- Entries logged while offline, disconnected or with the switch off are pushed later, once a sync runs
  with a live token.
- A Member who is never prompted to connect again keeps a queue that only grows; the chip is the
  only prompt.
- Because only writes are possible, a data point deleted in the Google Health app is not noticed.
