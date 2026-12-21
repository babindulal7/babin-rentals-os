import type { FloorLine } from '../../lib/queries/bookings'

/**
 * A serialised line whose live assigned physical units are fewer than its
 * quantity. Mirrors the database gate in `0171_operations_branch_grants.sql`
 * (`gate.pack.units_unassigned`): a serialised line must never be shown as a
 * packable, returnable, handable-over or cleanable quantity-only row while
 * physical units are missing.
 */
export interface SerialisedAssignmentGap {
  lineId: string
  lineName: string
  assigned: number
  required: number
  missing: number
}

export function floorLineName(line: FloorLine): string {
  return line.productName ?? line.description ?? `${line.lineType} line`
}

/** `null` for quantity-tracked lines or serialised lines that are fully assigned. */
export function serialisedLineGap(line: FloorLine): SerialisedAssignmentGap | null {
  if (line.trackingMode !== 'Serialised') return null
  const required = Math.max(0, Math.trunc(line.qty))
  if (required === 0) return null
  const assigned = line.unitsPresence === 'present' ? line.units.length : 0
  if (assigned >= required) return null
  return {
    lineId: line.id,
    lineName: floorLineName(line),
    assigned,
    required,
    missing: required - assigned,
  }
}

export function serialisedAssignmentGaps(lines: readonly FloorLine[]): SerialisedAssignmentGap[] {
  const gaps: SerialisedAssignmentGap[] = []
  for (const line of lines) {
    const gap = serialisedLineGap(line)
    if (gap !== null) gaps.push(gap)
  }
  return gaps
}

export function unassignedUnitKey(lineId: string, ordinal: number): string {
  return `unassigned:${lineId}:${ordinal}`
}
