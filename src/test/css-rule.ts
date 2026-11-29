import { readFileSync } from 'node:fs'

/** The declarations of the first rule in screens.css whose selector is exactly `selector`. */
export function cssRule(selector: string): string {
  const css = readFileSync('src/screens.css', 'utf8')
  const match = css.match(new RegExp(`(?:^|[}/])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))
  if (!match) throw new Error(`No rule for ${selector}`)
  return match[1]
}
