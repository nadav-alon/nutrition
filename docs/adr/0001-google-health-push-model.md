# Push Log Entries to Google Health from the browser, write-only, through a retryable queue

## Status

Accepted

## Context

Every Log Entry is meant to reach Google Health (see `CONTEXT.md`). The app is a PWA with no server of
its own, Google Health issues tokens through Google Identity Services' consent popup, and a Member
may edit or delete a Log Entry after it was pushed.

## Decision

- **The browser pushes directly.** The `GoogleHealth` port is defined in `src/google-health/google-health.ts`
  and implemented in `google-health-adapter.ts` over Google Identity Services and `fetch`
  (`browser-google-health.ts` wires it to the browser); there is no backend.
- **Write-only.** The only scope requested is
  `https://www.googleapis.com/auth/googlehealth.nutrition.writeonly`. Nothing is read back from Google
  Health, so Targets stay independent of Google Health's own goals.
- **The token is short-lived and has no refresh token.** It lasts about an hour. `connect()` must be
  called inside a user gesture (the Sync chip's tap); when the token is gone, entries wait.
- **Each Log Entry keeps the name of its data point** (`googleHealthId`), plus a `googleHealthStale`
  flag when it was edited after being pushed. That, with the soft delete, decides the outstanding work
  (`src/log/unsynced-entry.ts`): `create` (no id yet), `replace` (id and stale: delete the old data
  point, create a new one) or `remove` (soft-deleted with an id).
- **Pushing is a queue the Log store reports** (`LogStore.unsynced()`), worked in order by
  `syncToGoogleHealth`, which stops at the first failure and leaves the rest queued. A removal is
  recorded as soon as it succeeds, so a failed create never leaves a stale id and the retry is a plain
  create.
- **Saving never waits on Google Health.** A sync runs after each save, and runs are chained so an
  entry is never pushed twice at once.
- **Pushing is a private, per-Member opt-in, off by default.** It is the "Push to Google Health" switch;
  with it off Google Health is never touched. Turning it off leaves already-pushed data points in Google
  Health: nothing is retracted.
- **Hydration rides the same queue.** A Water Entry is pushed as a `hydration-log` data point, and a Drink Log
  Entry as a nutrition data point plus a hydration one of its ml (volume times Servings). Each data point keeps
  its own name and stale flag (`googleHealthId`, `hydrationGoogleHealthId`), so editing or deleting a Drink
  updates or removes both. The same scope covers both; `syncToGoogleHealth` works the nutrition queue, then
  the hydration queue, then the Water log's.
- **The hydration body is assumed, not yet verified live.** The adapter sends
  `{ hydrationLog: { amountConsumed: { milliliters }, interval } }`, with `interval` shaped like the nutrition
  log's (`startTime`, `startUtcOffset`, `endTime`, `endUtcOffset`, one minute long). Google's reference page does
  not define the interval type, so this is inferred and has not been run against the live API. A rejected shape
  fails every hydration push with a `HealthRequestError`, which blocks the work queued behind it; confirm it
  against the real endpoint.
- **Estimated is not sent.** A data point carries the name as logged, the Meal Type, the Nutrition
  totals and a one-minute interval starting at the eaten time, with the Member's local UTC offset.

## Considered alternatives

- **A server-side push** would need a backend and somewhere to keep a refresh token; the app has
  neither.
- **Reading back from Google Health** (to detect deletions or sync goals) would need a read scope and
  tie Targets to Google Health; it was rejected in favour of write-only.

## Consequences

- Entries logged while offline, disconnected or with the switch off are pushed later, once a sync runs
  with a live token.
- A Member who is never prompted to connect again keeps a queue that only grows; the chip is the
  only prompt.
- Because only writes are possible, a data point deleted in the Google Health app is not noticed.
