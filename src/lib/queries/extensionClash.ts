import { supabase } from '../supabase'

export type ExtensionClashStatus = 'VERIFIED_NO_CLASH' | 'CLASH_DETECTED' | 'UNKNOWN_ERROR'

export interface ExtensionClashDetail {
  lineDescription: string
  assetTag?: string | null
  serial?: string | null
  productId?: string | null
  conflictingBookingNo?: string | null
  detail: string
}

export interface ExtensionClashResult {
  hasClash: boolean
  status: ExtensionClashStatus
  inconclusive?: boolean
  error?: string
  clashes: ExtensionClashDetail[]
}

/**
 * Checks whether extending a booking's return window creates any reservation
 * conflicts with upcoming bookings on the same physical units or exceeds stock capacity.
 *
 * Implements the fail-closed availability check required by T3-17 before an extension is confirmed,
 * preventing double-booking and GiST exclusion constraint violations.
 *
 * Law 1 / R-35: An inconclusive check or read error MUST fail closed (hasClash: true, status: 'UNKNOWN_ERROR')
 * so the UI never permits double-booking when the check cannot be certified.
 */
export async function checkExtensionClash(
  bookingId: string,
  oldReturnAt: string,
  newReturnAt: string,
): Promise<ExtensionClashResult> {
  try {
    if (!bookingId || typeof bookingId !== 'string' || !bookingId.trim()) {
      return {
        hasClash: true,
        status: 'UNKNOWN_ERROR',
        inconclusive: true,
        error: 'Missing or invalid booking ID.',
        clashes: [
          {
            lineDescription: 'Invalid input',
            detail: 'A valid booking ID is required to verify extension availability.',
          },
        ],
      }
    }

    if (!oldReturnAt || !newReturnAt) {
      return {
        hasClash: true,
        status: 'UNKNOWN_ERROR',
        inconclusive: true,
        error: 'Missing return dates for extension check.',
        clashes: [
          {
            lineDescription: 'Invalid input',
            detail: 'Both current return date and extended return date are required.',
          },
        ],
      }
    }

    const oldDate = new Date(oldReturnAt)
    const newDate = new Date(newReturnAt)
    if (isNaN(oldDate.getTime()) || isNaN(newDate.getTime())) {
      return {
        hasClash: true,
        status: 'UNKNOWN_ERROR',
        inconclusive: true,
        error: 'Malformed timestamp encountered.',
        clashes: [
          {
            lineDescription: 'Invalid timestamp',
            detail: 'Extension timestamps could not be parsed into valid dates.',
          },
        ],
      }
    }

    if (newDate <= oldDate) {
      return {
        hasClash: true,
        status: 'UNKNOWN_ERROR',
        inconclusive: true,
        error: 'New return date must be strictly after the current return date.',
        clashes: [
          {
            lineDescription: 'Invalid date range',
            detail: 'New return date must be strictly after the current return date.',
          },
        ],
      }
    }

    // 1. Fetch active reservations for the current booking (both serialized and quantity-tracked)
    const { data: currentHolds, error: holdsError } = await supabase
      .from('inventory_reservations')
      .select('id, asset_id, product_id, qty, period')
      .eq('booking_id', bookingId)
      .is('released_at', null)

    if (holdsError) {
      return {
        hasClash: true,
        status: 'UNKNOWN_ERROR',
        inconclusive: true,
        error: `Failed to query active reservations: ${holdsError.message}`,
        clashes: [
          {
            lineDescription: 'Database read error',
            detail: `Could not load existing reservations: ${holdsError.message}. Extension blocked to prevent double-booking.`,
          },
        ],
      }
    }

    const holdsList = currentHolds ?? []

    // If no active holds exist, verify that the booking exists and whether it has active equipment lines
    if (holdsList.length === 0) {
      const { data: bookingData, error: bookingError } = await supabase
        .from('bookings')
        .select('id, stage, booking_lines(id, line_type, voided_at)')
        .eq('id', bookingId)
        .maybeSingle()

      if (bookingError || !bookingData) {
        return {
          hasClash: true,
          status: 'UNKNOWN_ERROR',
          inconclusive: true,
          error: bookingError ? bookingError.message : 'Booking record not found.',
          clashes: [
            {
              lineDescription: 'Booking verification failed',
              detail: bookingError
                ? `Failed to verify booking: ${bookingError.message}`
                : 'Target booking not found. Extension blocked.',
            },
          ],
        }
      }

      // If booking has active non-voided equipment lines but no reservations, fail closed
      const activeLines = (bookingData.booking_lines as Array<{ id: string; line_type: string; voided_at: string | null }> | null) ?? []
      const equipmentLines = activeLines.filter(
        (l) => l.voided_at === null && (l.line_type === 'Equipment' || l.line_type === 'Bundle'),
      )

      if (equipmentLines.length > 0 && bookingData.stage !== 'Quote' && bookingData.stage !== 'Draft') {
        return {
          hasClash: true,
          status: 'UNKNOWN_ERROR',
          inconclusive: true,
          error: 'Confirmed booking has equipment lines without active reservations.',
          clashes: [
            {
              lineDescription: 'Missing reservation holds',
              detail: 'Equipment lines have no active reservation records. Extension blocked until holds are reconciled.',
            },
          ],
        }
      }

      // Purely non-equipment or Quote/Draft booking with 0 holds
      return {
        hasClash: false,
        status: 'VERIFIED_NO_CLASH',
        clashes: [],
      }
    }

    const directClashes: ExtensionClashDetail[] = []
    const clashingBookingIds = new Set<string>()

    // 2. Check Serialized holds (asset_id is not null)
    const assetIds = Array.from(new Set(holdsList.map((h) => h.asset_id).filter(Boolean))) as string[]

    if (assetIds.length > 0) {
      const { data: overlappingHolds, error: overlapError } = await supabase
        .from('inventory_reservations')
        .select('id, asset_id, booking_id, period')
        .in('asset_id', assetIds)
        .neq('booking_id', bookingId)
        .is('released_at', null)

      if (overlapError) {
        return {
          hasClash: true,
          status: 'UNKNOWN_ERROR',
          inconclusive: true,
          error: `Failed to query overlapping reservations: ${overlapError.message}`,
          clashes: [
            {
              lineDescription: 'Database read error',
              detail: `Could not verify overlapping reservations: ${overlapError.message}. Extension blocked.`,
            },
          ],
        }
      }

      for (const hold of overlappingHolds ?? []) {
        if (!hold.period) continue
        const cleaned = hold.period.replace(/^[[()]/, '').replace(/[\])]$/, '')
        const commaIdx = cleaned.indexOf(',')
        if (commaIdx > -1) {
          const start = new Date(cleaned.slice(0, commaIdx).trim())
          const end = new Date(cleaned.slice(commaIdx + 1).trim())
          if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
            // Half-open interval overlap [oldDate, newDate) with [start, end)
            if (oldDate < end && newDate > start) {
              clashingBookingIds.add(hold.booking_id)
              directClashes.push({
                lineDescription: `Unit hold conflict`,
                assetTag: hold.asset_id,
                conflictingBookingNo: hold.booking_id,
                detail: `Reserved from ${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)}`,
              })
            }
          }
        }
      }
    }

    // 3. Check Quantity-tracked holds (product_id is not null and asset_id is null)
    const quantityHolds = holdsList.filter((h) => h.product_id && !h.asset_id)
    if (quantityHolds.length > 0) {
      const productIds = Array.from(new Set(quantityHolds.map((h) => h.product_id!)))

      // Fetch overlapping quantity holds for these products
      const { data: overlappingQtyHolds, error: qtyOverlapError } = await supabase
        .from('inventory_reservations')
        .select('id, product_id, qty, booking_id, period')
        .in('product_id', productIds)
        .is('asset_id', null)
        .neq('booking_id', bookingId)
        .is('released_at', null)

      if (qtyOverlapError) {
        return {
          hasClash: true,
          status: 'UNKNOWN_ERROR',
          inconclusive: true,
          error: `Failed to query quantity holds: ${qtyOverlapError.message}`,
          clashes: [
            {
              lineDescription: 'Database read error',
              detail: `Could not verify quantity holds: ${qtyOverlapError.message}. Extension blocked.`,
            },
          ],
        }
      }

      // Check product total rental capacity
      const { data: productRows, error: productError } = await supabase
        .from('products')
        .select('id, name, rental_stock_total')
        .in('id', productIds)

      if (productError) {
        return {
          hasClash: true,
          status: 'UNKNOWN_ERROR',
          inconclusive: true,
          error: `Failed to query product stock: ${productError.message}`,
          clashes: [
            {
              lineDescription: 'Database read error',
              detail: `Could not verify product stock capacity: ${productError.message}. Extension blocked.`,
            },
          ],
        }
      }

      const productStockMap = new Map<string, { name: string; capacity: number }>()
      for (const p of productRows ?? []) {
        productStockMap.set(p.id, {
          name: p.name,
          capacity: typeof p.rental_stock_total === 'number' ? p.rental_stock_total : 0,
        })
      }

      for (const qh of quantityHolds) {
        const prod = productStockMap.get(qh.product_id!)
        const capacity = prod?.capacity ?? 0
        const neededQty = qh.qty ?? 1

        let peakOverlappingQty = 0
        for (const otherHold of overlappingQtyHolds ?? []) {
          if (otherHold.product_id !== qh.product_id || !otherHold.period) continue
          const cleaned = otherHold.period.replace(/^[[()]/, '').replace(/[\])]$/, '')
          const commaIdx = cleaned.indexOf(',')
          if (commaIdx > -1) {
            const start = new Date(cleaned.slice(0, commaIdx).trim())
            const end = new Date(cleaned.slice(commaIdx + 1).trim())
            if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
              if (oldDate < end && newDate > start) {
                clashingBookingIds.add(otherHold.booking_id)
                peakOverlappingQty += otherHold.qty ?? 1
              }
            }
          }
        }

        if (neededQty + peakOverlappingQty > capacity) {
          directClashes.push({
            lineDescription: prod?.name ? `Quantity shortage: ${prod.name}` : 'Quantity shortage',
            productId: qh.product_id,
            detail: `Total capacity is ${capacity}, but extension requires ${neededQty} while ${peakOverlappingQty} are held by other bookings.`,
          })
        }
      }
    }

    if (directClashes.length > 0) {
      // 4. Resolve booking numbers for human-readable clash details
      if (clashingBookingIds.size > 0) {
        const { data: clashingBookings } = await supabase
          .from('bookings')
          .select('id, booking_no')
          .in('id', Array.from(clashingBookingIds))

        const bookingNoMap = new Map<string, string>()
        if (clashingBookings) {
          for (const b of clashingBookings) {
            bookingNoMap.set(b.id, b.booking_no)
          }
        }

        for (const clash of directClashes) {
          if (clash.conflictingBookingNo) {
            const bNo = bookingNoMap.get(clash.conflictingBookingNo) ?? clash.conflictingBookingNo
            clash.conflictingBookingNo = bNo
            clash.detail = `Reserved by booking #${bNo} during extended period. Sub-rent or alternative item required (T3-13).`
          }
        }
      }

      return {
        hasClash: true,
        status: 'CLASH_DETECTED',
        clashes: directClashes,
      }
    }

    return {
      hasClash: false,
      status: 'VERIFIED_NO_CLASH',
      clashes: [],
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unexpected error during clash check.'
    return {
      hasClash: true,
      status: 'UNKNOWN_ERROR',
      inconclusive: true,
      error: errorMsg,
      clashes: [
        {
          lineDescription: 'Availability check exception',
          detail: `An unexpected exception occurred: ${errorMsg}. Extension blocked to prevent double-booking.`,
        },
      ],
    }
  }
}
