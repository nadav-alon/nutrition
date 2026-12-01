# Checks before finishing

A fresh clone has no `node_modules`: run `npm ci` before any check.

Then run the `run:` steps of `.github/workflows/ci.yml`, in order. That workflow is the only list of steps; if this file and it disagree, it wins. At the time of writing they are `npm run typecheck`, `npm test`, `npm run build`.

## Prerequisites

- Node 22.18 or newer (`engines` in `package.json`).
- Java, JDK 21 or newer: `npm test` starts the Firestore emulator through `firebase emulators:exec`, and firebase-tools 15 (`devDependencies` in `package.json`) requires JDK 21 or newer for its emulators. The repo itself pins no Java version, and `ci.yml` has no `setup-java` step, so CI uses whatever JDK the runner image provides.

`npm run test:unit` skips the emulator tests and needs no Java, but it is not what CI runs.

## Emulator port

The Firestore emulator needs port 8090 free (`firebase.json`). A "port taken" error usually means an emulator from an earlier run is still alive: stop it before retrying.
