import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('Log screen clearance for the relog snackbar', () => {
  it('pads the Log screen while the snackbar has a message, and only then', () => {
    const css = readFileSync('src/screens.css', 'utf8')
    expect(css).toMatch(/body:has\(\.ui-snackbar:not\(:empty\)\) \.log-screen \{[^}]*padding-block-end: calc\([^}]*--shell-bottom-clearance/)
    expect(css).not.toMatch(/(^|\n)\.log-screen \{[^}]*padding-block-end/)
  })
})
