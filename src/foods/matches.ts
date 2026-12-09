/** Whether the query, ignoring case and surrounding space, appears in the name or place; an empty query appears in everything. Foods have a place, Catalogue Items only a name. */
export function matches(subject: { name: string; place?: string }, query: string): boolean {
  const needle = query.trim().toLowerCase()
  return subject.name.toLowerCase().includes(needle) || (subject.place?.toLowerCase().includes(needle) ?? false)
}

/** Orders anything with a name by that name, for `sort`. */
export function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name)
}
