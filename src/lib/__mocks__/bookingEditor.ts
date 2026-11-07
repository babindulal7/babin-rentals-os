import type { Store, Row } from './engine'

const pick = (row: Row, keys: string[]) => Object.fromEntries(keys.map(key => [key, row[key] ?? null]))

/** Read-only mock adapter. Amendment correctness is tested against real PGlite. */
export function readBookingForm(store: Store, ref: string, role: string) {
  if (!['Owner','Admin','Manager','Coordinator'].includes(role)) throw new Error('You cannot edit this booking.')
  const booking = store.bookings?.find(row => row.id === ref || String(row.booking_no) === ref)
  if (!booking) throw new Error('Booking not found.')
  if (!['Quote','Booked'].includes(String(booking.stage)) || booking.cancelled_at || booking.closed_at) throw new Error('Use the operational actions for this booking.')
  const lines = (store.booking_lines ?? []).filter(row => row.booking_id === booking.id && !row.voided_at)
    .map(row => ({ ...pick(row, ['id','client_uuid','line_type','product_id','bundle_id','description','qty','days','rate','discount_amount','is_included','service_basis','line_note','sort_order','line_total','price_breakdown']),
      line_type: row.line_type ?? 'Equipment',
      name: row.description ?? store.products?.find(product => product.id === row.product_id)?.name,
      parent_client_uuid: store.booking_lines?.find(parent => parent.id === row.parent_line_id)?.client_uuid ?? null,
    }))
  const crew = (store.booking_crew_lines ?? []).filter(row => row.booking_id === booking.id && !row.voided_at)
    .map(row => pick(row, ['id','crew_member_id','name','crew_role','phone','days', ...(role === 'Coordinator' ? [] : ['day_rate','overtime','accommodation','meals'])]))
  const invoices = (store.invoices ?? []).filter(row => row.booking_id === booking.id && row.status !== 'Void')
  const invoice = invoices.length ? { ...invoices[0],
    ...Object.fromEntries(['subtotal','discount_amount','taxable_amount','vat_amount','total_amount','paid_amount','outstanding_amount']
      .map(key => [key,invoices.reduce((sum,row) => sum+Number(row[key] ?? 0),0)])),
    mixed_vat: new Set(invoices.map(row => row.vat_rate)).size > 1,
  } : null
  const result = {
    id: String(booking.id), code: String(booking.booking_no),
    values: pick(booking, ['client_id','project','project_type','project_type_other','pickup_at','return_at','delivery_type','pickup_location','return_location','deposit_required','stage','vat_rate']),
    lines, crew,
    transport: (store.booking_transport ?? []).find(row => row.booking_id === booking.id) ?? null,
    discounts: (store.booking_discounts ?? []).filter(row => row.booking_id === booking.id).map(row => pick(row,['id','percent'])),
    invoice,
    editable: !invoices.some(row => row.status !== 'Draft' || row.invoice_no),
  }
  return { ...result, revision: JSON.stringify(result) }
}
