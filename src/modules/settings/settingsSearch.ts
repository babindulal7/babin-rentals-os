// Search metadata only. Never read setting values or index custom controls or route labels.
// Callers supply only sections actually visible to the current role.
export interface SearchSection {
  title: string
  fields: readonly { label: string; dest?: unknown; custom?: unknown }[]
}

export function matchesSettingsSearch(
  query: string,
  tabLabels: readonly string[],
  sections: readonly SearchSection[],
): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const labels = [...tabLabels]
  for (const section of sections) {
    const fields = section.fields.filter(field => field.dest === undefined && field.custom === undefined)
    for (const field of fields) labels.push(section.title + ' ' + field.label)
  }
  return labels.some(label => terms.every(term => label.toLowerCase().includes(term)))
}


// The caller must supply the same visibility predicate used by field rendering.
// Restricted tab names may be discovered, but their metadata must not be indexed.
export function matchesVisibleSettingsSearch<F extends SearchSection['fields'][number]>(
  query: string,
  tabLabel: string,
  descriptions: readonly string[],
  sections: readonly { title: string; fields: readonly F[] }[],
  restricted: boolean,
  isFieldVisible: (field: F) => boolean,
): boolean {
  if (restricted) return matchesSettingsSearch(query, [tabLabel], [])
  return matchesSettingsSearch(query, [tabLabel, ...descriptions],
    sections.map(section => ({
      title: section.title,
      fields: section.fields.filter(isFieldVisible),
    })))
}
