/** Presentation-only width budgets. Client / Project absorbs spare workspace width. */
const COLUMN_WIDTHS: Readonly<Record<string, number>> = {
  'Booking ID': 100,
  'Created Date': 100,
  'Client / Project': 184,
  'Project Type': 130,
  Items: 72,
  Pickup: 156,
  Return: 156,
  Status: 128,
  'Total Amount': 120,
}
export const RENTAL_SELECTION_WIDTH = 60
export const RENTAL_ACTION_WIDTH = 184

export function rentalColumnWidth(header: string): number | undefined {
  return header === 'Client / Project' ? undefined : COLUMN_WIDTHS[header] ?? 100
}

export function rentalTableMinWidth(headers: readonly string[]): number {
  return RENTAL_SELECTION_WIDTH + RENTAL_ACTION_WIDTH +
    headers.reduce((sum, header) => sum + (COLUMN_WIDTHS[header] ?? 100), 0)
}
