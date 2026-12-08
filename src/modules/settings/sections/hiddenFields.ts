import { hiddenFromScreen } from '../../../lib/settingsStore'
import type { Section } from './shared'

/*
 * RULING 2026-12-04 (R-12-04-C): the sections a role sees on its Settings screen, without the settings the Owner has
 * hidden from that role. Display only: the store, the database and every device keep the Owner's values, so the
 * app's behaviour does not change. A section left with no fields is dropped.
 */
export function sectionsForRole(role: string | null | undefined, sections: readonly Section[]): Section[] {
  const hidden = hiddenFromScreen(role)
  if (hidden.size === 0) return [...sections]
  return sections
    .map((section) => ({
      ...section,
      fields: section.fields.filter((field) => !field.settingKey || !hidden.has(field.settingKey)),
    }))
    .filter((section) => section.fields.length > 0)
}
