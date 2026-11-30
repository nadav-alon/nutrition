import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** The body of the first `@media (min-width: 600px)` block in screens.css that mentions `selector`. */
function wideRule(selector: string): string {
  const css = readFileSync('src/screens.css', 'utf8')
  const blocks = [...css.matchAll(/@media \(min-width: 600px\) \{([\s\S]*?\n)\}/g)].map((match) => match[1])
  const block = blocks.find((candidate) => candidate.includes(selector))
  if (block === undefined) throw new Error(`No 600px rule for ${selector}`)
  return block
}

describe('form buttons on wide windows', () => {
  it('hug their label and align to the end from 600px, in screens and in stacks', () => {
    const rule = wideRule('.stack > .ui-button')
    expect(rule).toContain('.screen > .ui-button')
    expect(rule).toContain('align-self: flex-end')
  })
})
