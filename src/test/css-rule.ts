import { readFileSync } from 'node:fs'

/** The declarations of the first rule in screens.css whose selector is exactly `selector`. */
export function cssRule(selector: string): string {
  const css = readFileSync('src/screens.css', 'utf8')
  const match = css.match(new RegExp(`(?:^|[}/])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))
  if (!match) throw new Error(`No rule for ${selector}`)
  return match[1]
}

/** Whether the element is matched by a rule inside an `@media (min-width: 600px)` block of screens.css. */
export function matchesWideRule(element: Element): boolean {
  const css = readFileSync('src/screens.css', 'utf8')
  const blocks = [...css.matchAll(/@media \(min-width: 600px\) \{([\s\S]*?\n)\}/g)].map((match) => match[1])
  const selectors = blocks.flatMap((block) =>
    [...block.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^}]*\}/g)].flatMap((rule) => rule[1].split(',').map((selector) => selector.trim())),
  )
  return selectors.some((selector) => element.matches(selector))
}

/** Whether any rule in screens.css has a selector matching `pattern`. */
export function hasRuleMatching(pattern: RegExp): boolean {
  const css = readFileSync('src/screens.css', 'utf8')
  return [...css.matchAll(/([^{}]+)\{[^}]*\}/g)].some((rule) => pattern.test(rule[1]))
}

/** The declarations of the first rule whose selector is exactly `selector` inside the `@media <query>` block of screens.css. */
export function cssRuleInMedia(query: string, selector: string): string {
  const css = readFileSync('src/screens.css', 'utf8')
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const block = css.match(new RegExp(`@media ${escape(query)} \\{([\\s\\S]*?\\n)\\}`))
  const rule = block?.[1].match(new RegExp(`(?:^|[}/])\\s*${escape(selector)}\\s*\\{([^}]*)\\}`))
  if (!rule) throw new Error(`No rule for ${selector} in @media ${query}`)
  return rule[1]
}
