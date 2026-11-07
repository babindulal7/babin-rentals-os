import { supabase } from '../supabase'
import { rupees, toRupees, roundHalfUp, type Paisa } from '../money'
import type { RecordValues } from '../recordEditor'
import { readTransportForm, transportInstructions } from '../bookingTransportForm'
import { rentalDaysBetween } from '../rentalDays'
import type { RentalDraftData } from '../../actions/rentals/saveDraft'

export interface QuoteSnapshot { id:string; code:string; revision:string; values:RecordValues; lines:RecordValues[]; crew:RecordValues[]; transport:RecordValues|null; discounts:RecordValues[]; bookingSubtotal?:number; editable?:boolean; invoice?:RecordValues|null }
const text=(v:unknown)=>typeof v==='string'?v:''
const number=(v:unknown)=>Number(v??0)
function wallClock(value:unknown){const date=new Date(text(value));if(!Number.isFinite(date.getTime()))throw new Error('This booking has an invalid date.');const local=new Date(date.getTime()+345*60000).toISOString();return [local.slice(0,10),local.slice(11,16)] as const}
export async function readQuoteEditor(id:string):Promise<QuoteSnapshot>{const {data,error}=await supabase.rpc('read_quote_editor',{p_id:id});if(error)throw new Error(error.message);if(!data || typeof data!=='object' || !('revision' in data))throw new Error('Quote could not be loaded.');return data as QuoteSnapshot}

export async function readBookingEditor(id: string): Promise<QuoteSnapshot> {
  const { data, error } = await supabase.rpc('read_booking_editor', { p_id: id })
  if (error) throw new Error(error.message)
  if (!data || typeof data !== 'object' || !('revision' in data)) throw new Error('This booking could not be loaded.')
  return data as QuoteSnapshot
}

export function quoteToDraft(snapshot:QuoteSnapshot):RentalDraftData {
  const v=snapshot.values,t=snapshot.transport??{},[pickup,pickupTime]=wallClock(v.pickup_at),[returnDate,returnTime]=wallClock(v.return_at)
  const vatRate = number(v.vat_rate ?? snapshot.invoice?.vat_rate ?? 0.13)
  if (v.deposit_required == null || !Number.isFinite(Number(v.deposit_required))) throw new Error('The saved deposit could not be loaded. Reload before editing.')
  const clientPickup = v.delivery_type !== 'Babin Delivery'
  return {version:1,bookingNo:snapshot.code,selectedClientId:text(v.client_id),clientDbId:text(v.client_id),project:text(v.project),kind:text(v.project_type),kindOther:text(v.project_type_other),govId:'',pickup,pickupTime,returnDate,returnTime,deliveryType:v.delivery_type==='Babin Delivery'?'Babin Delivery':'Client Pickup',pickupLocation:text(v.pickup_location),returnLocation:text(v.return_location),...readTransportForm(text(t.special_instructions),number(t.delivery_charge),clientPickup),
    lines:snapshot.lines.map(l=>({id:text(l.id),bookingLineId:text(l.id),clientUuid:text(l.client_uuid),parentClientUuid:text(l.parent_client_uuid)||null,productId:text(l.product_id)||null,bundleId:text(l.bundle_id)||null,isIncluded:Boolean(l.is_included),lineType:text(l.line_type) as NonNullable<RentalDraftData['lines'][number]['lineType']>,name:text(l.name)||text(l.description),lineNote:text(l.line_note)||undefined,serviceBasis:(l.service_basis as 'Flat'|'Per day')||undefined,supplierCost:number(l.supplier_cost)||undefined,serial:'—',category:text(l.line_type),ratePaisa:rupees(number(l.rate)),days:number(l.days),daysOverridden:number(l.days)!==rentalDaysBetween(text(v.pickup_at),text(v.return_at)),savedLineTotalPaisa:l.line_total==null?undefined:rupees(number(l.line_total)),savedPricingInputs:JSON.stringify([number(l.qty),number(l.days),rupees(number(l.rate)),number(l.rate)*number(l.days)*number(l.qty)>0?number(l.discount_amount)/(number(l.rate)*number(l.days)*number(l.qty))*100:0]),qty:number(l.qty),discountPct:number(l.rate)*number(l.days)*number(l.qty)>0?number(l.discount_amount)/(number(l.rate)*number(l.days)*number(l.qty))*100:0,location:'',committedTo:'—'})),
    crew:snapshot.crew.map(c=>({crewId:text(c.crew_member_id)||text(c.id),bookingCrewLineId:text(c.id),crewMemberId:text(c.crew_member_id)||undefined,days:number(c.days),name:text(c.name),role:text(c.crew_role),phone:text(c.phone),dayRatePaisa:rupees(number(c.day_rate)),overtimeDays:v.stage&&number(c.day_rate)>0?number(c.overtime)/number(c.day_rate):number(c.overtime??0),accommodationPaisa:rupees(number(c.accommodation)),mealsPaisa:rupees(number(c.meals))})),
    fuelChargePaisa:rupees(number(t.fuel_charge)),vehicle:text(t.vehicle),numberPlate:text(t.number_plate),driverContact:text(t.driver_contact),discountPct:snapshot.discounts.reduce((sum,d)=>sum+number(d.percent),0),vatOn:vatRate>0,vatRatePercent:vatRate*100,advancePaisa:0}
}

/** Preserve database row identities and hidden metadata; only editable fields cross back. */
export function quoteUpdatePayload(data:RentalDraftData,snapshot:QuoteSnapshot,depositPaisa:Paisa) {
  const pickup=new Date(`${data.pickup}T${data.pickupTime}:00+05:45`),ret=new Date(`${data.returnDate}T${data.returnTime}:00+05:45`)
  if(!Number.isFinite(pickup.getTime())||!Number.isFinite(ret.getTime())||ret<pickup)throw new Error('Choose valid pickup and return dates.')
  if(!data.clientDbId)throw new Error('Select a client.')
  const storedTransport = snapshot.transport ?? {}
  const storedInstructions = text(storedTransport.special_instructions)
  const initialTransport = readTransportForm(storedInstructions, number(storedTransport.delivery_charge), snapshot.values.delivery_type === 'Client Pickup')
  const instructionsUnchanged = data.specialInstructions === initialTransport.specialInstructions
    && data.returnPickupType === initialTransport.returnPickupType
    && (data.returnPickupAddress ?? '') === initialTransport.returnPickupAddress
    && (data.returnPickupTime ?? '18:00') === initialTransport.returnPickupTime
    && (data.returnPickupChargePaisa ?? 0) === initialTransport.returnPickupChargePaisa
  const instructions = instructionsUnchanged ? storedInstructions || null : transportInstructions(data)
  return {values:{client_id:data.clientDbId,project:data.project.trim()||null,project_type:data.kind||null,project_type_other:data.kind==='Other'?data.kindOther.trim()||null:null,pickup_at:pickup.toISOString(),return_at:ret.toISOString(),delivery_type:data.deliveryType,pickup_location:data.pickupLocation||null,return_location:data.returnLocation||data.returnPickupAddress||null,deposit_required:toRupees(depositPaisa),...(snapshot.values.stage?{vat_rate:data.vatOn?data.vatRatePercent/100:0}:{})},
    lines:data.lines.map((l,index)=>{
      const original=snapshot.lines.find(row=>row.id===l.bookingLineId)
      return {id:l.bookingLineId??null,client_uuid:l.clientUuid,parent_client_uuid:l.parentClientUuid??null,line_type:l.lineType??'Equipment',product_id:l.productId??null,bundle_id:l.bundleId??null,description:l.name,qty:l.qty,days:l.days,rate:toRupees(l.ratePaisa as Paisa),discount_amount:toRupees(roundHalfUp(l.ratePaisa*l.qty*l.days*l.discountPct/100) as Paisa),is_included:l.isIncluded??false,service_basis:l.serviceBasis??original?.service_basis??(l.lineType==='Service'?'Per day':null),line_note:l.lineNote??original?.line_note??(l.lineType==='Manual item'?l.name:null),sort_order:index}
    }),
    crew:data.crew.map(c=>{const original=snapshot.crew.find(row=>row.id===(c.bookingCrewLineId??c.crewId));return {id:original?.id??null,crew_member_id:original?(original.crew_member_id??null):(c.crewMemberId??(/^[0-9a-f-]{36}$/i.test(c.crewId)?c.crewId:null)),name:c.name,crew_role:c.role,phone:c.phone||null,day_rate:toRupees(c.dayRatePaisa as Paisa),days:c.days??original?.days??rentalDaysBetween(pickup.toISOString(),ret.toISOString())??1,overtime:snapshot.values.stage?toRupees(roundHalfUp(c.dayRatePaisa*Number(c.overtimeDays??0)) as Paisa):Number(c.overtimeDays??0),overtimeDays:Number(c.overtimeDays??0),accommodation:toRupees(c.accommodationPaisa as Paisa),meals:toRupees(c.mealsPaisa as Paisa)}}),
    transport:{vehicle:data.vehicle||null,number_plate:data.numberPlate||null,driver_contact:data.driverContact||null,delivery_charge:toRupees(((data.deliveryType==='Babin Delivery'?data.deliveryChargePaisa:0)+(data.returnPickupType==='Babin Pickup'?(data.returnPickupChargePaisa??0):0)) as Paisa),fuel_charge:toRupees((data.deliveryType==='Babin Delivery'||snapshot.values.delivery_type==='Client Pickup'?data.fuelChargePaisa:0) as Paisa),special_instructions:instructions},discount_percent:data.discountPct}
}

/** Identify changed sections without replacing the operator's unsaved draft. */
export function bookingChangedSections(before: QuoteSnapshot, after: QuoteSnapshot): string[] {
  const changed: string[] = []
  const groups: [string, string[]][] = [
    ['Client or project', ['client_id','project','project_type','project_type_other']],
    ['Rental period', ['pickup_at','return_at']],
    ['Delivery', ['delivery_type','pickup_location','return_location']],
    ['Pricing or deposit', ['deposit_required','vat_rate']],
  ]
  for (const [label, keys] of groups) if (keys.some(key => JSON.stringify(before.values[key]) !== JSON.stringify(after.values[key]))) changed.push(label)
  for (const [key, label] of [['lines','Equipment, quantities or rates'],['crew','Crew'],['transport','Transport instructions or charges'],['discounts','Discounts']] as const) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) changed.push(label)
  }
  return changed.length ? changed : ['Booking status or invoice']
}

/** The aggregate booking subtotal is public to booking-money roles; individual crew pay stays absent. */
export function preservedCrewCharges(snapshot: QuoteSnapshot | null): Paisa | undefined {
  if (!snapshot || snapshot.bookingSubtotal === undefined) return undefined
  const equipment = snapshot.lines.reduce((sum,line) => sum + rupees(Number(line.line_total ?? (Number(line.rate)*Number(line.qty)*Number(line.days)-Number(line.discount_amount ?? 0)))), 0)
  const transport = rupees(Number(snapshot.transport?.delivery_charge ?? 0)) + rupees(Number(snapshot.transport?.fuel_charge ?? 0))
  return Math.max(0, rupees(snapshot.bookingSubtotal)-equipment-transport) as Paisa
}
