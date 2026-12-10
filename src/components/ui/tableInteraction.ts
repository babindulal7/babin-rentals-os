/** Row activation must not steal clicks or keys from a nested control. */
export function isNestedTableControl(target: EventTarget | null, row: EventTarget | null): boolean {
  if (!(target instanceof Element) || !(row instanceof Element) || target === row) return false
  const control = target.closest('a, button, input, select, textarea, label, summary, [role="button"], [role="link"], [role="checkbox"], [role="switch"], [contenteditable="true"]')
  return Boolean(control && control !== row && row.contains(control))
}
