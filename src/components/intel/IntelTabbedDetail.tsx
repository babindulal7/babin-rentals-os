import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { IntelContext, IntelEntityType } from '../../lib/intel/context'
import type { GateContext } from '../../lib/fieldGating'
import { canViewMoneyField } from '../../lib/fieldGating'
import { defaultTabForContext, type HoverContext } from '../../lib/smartHover'
import { loadClientPreview, loadDocumentPreview, loadEquipmentPreview, loadInvoicePreview, loadPaymentPreview, loadRentalPreview } from '../../lib/smartHoverLoaders'
import type { ClientPreview, DocumentPreview, EquipmentPreview, InvoicePreview, PaymentPreview, RentalPreview } from '../smart-hover/previewTypes'
import { ClientHoverCard } from '../smart-hover/cards/ClientHoverCard'
import { EquipmentHoverCard } from '../smart-hover/cards/EquipmentHoverCard'
import { RentalHoverCard } from '../smart-hover/cards/RentalHoverCard'
import { DocumentHoverCard } from '../smart-hover/cards/DocumentHoverCard'
import { RegistryDocumentHoverCard } from '../smart-hover/cards/RegistryDocumentHoverCard'
import { PaymentHoverCard } from '../smart-hover/cards/PaymentHoverCard'
import { IntelDetailExtras } from './IntelDetailExtras'
import type { ActionContext } from '../../actions/core'
import { rememberedIntelTab, rememberIntelTab } from '../../lib/intel/store'

type CoreType = 'client' | 'equipment' | 'rental' | 'document' | 'invoice' | 'payment'
type Loaded =
  | { type: 'client'; preview: ClientPreview }
  | { type: 'equipment'; preview: EquipmentPreview }
  | { type: 'rental'; preview: RentalPreview }
  | { type: 'invoice'; preview: InvoicePreview }
  | { type: 'document'; preview: DocumentPreview }
  | { type: 'payment'; preview: PaymentPreview }

const CONTEXT: Record<IntelContext, HoverContext> = {
  dashboard: 'dashboard',
  inventory: 'inventory',
  'client-list': 'clients',
  'rental-list': 'rentals',
  'new-rental': 'new-rental',
  'rental-detail': 'rentals',
  calendar: 'calendar',
  packing: 'packing',
  handover: 'handover',
  return: 'return',
  inspection: 'inspection',
  payments: 'payments',
  documents: 'documents',
  search: 'search',
}

/** Shared tabbed body for the direct hover card and touch sheet. The overlay
 * owns navigation; each loader uses the same role gate. */
export function IntelTabbedDetail({ entityType, entityId, context, gateContext, actionContext, onFollow, fallback }: {
  entityType: IntelEntityType | undefined
  entityId: string | undefined
  context: IntelContext | undefined
  gateContext: GateContext | undefined
  onFollow: (path: string) => void
  fallback: ReactNode
  actionContext?: ActionContext | null
}) {
  const navigate = useNavigate()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine)
  const [loadedKey, setLoadedKey] = useState('')
  const [checkedAt, setCheckedAt] = useState<Date | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const core: CoreType | null =
    entityType === 'client' || entityType === 'equipment' || entityType === 'rental' || entityType === 'document' || entityType === 'invoice' || entityType === 'payment'
      ? entityType
      : null
  const role = gateContext?.role
  const surface = gateContext?.surface
  const deliveryLinked = gateContext?.deliveryLinked
  const requestKey = `${core}:${entityId}:${role}:${surface}:${deliveryLinked}`
  const restricted = (core === 'invoice' || core === 'payment') && gateContext !== undefined && !canViewMoneyField(gateContext, 'booking')

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine)
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  useEffect(() => {
    if (!core || !entityId || !role || !online || restricted) return
    let cancelled = false
    setRefreshing(true)
    setError(null)
    const gate: GateContext = { role, ...(surface ? { surface } : {}), ...(deliveryLinked !== undefined ? { deliveryLinked } : {}) }
    const request = core === 'client' ? loadClientPreview(entityId, gate)
      : core === 'equipment' ? loadEquipmentPreview(entityId, gate)
      : core === 'rental' ? loadRentalPreview(entityId, gate)
      : core === 'document' ? loadDocumentPreview(entityId, gate)
      : core === 'invoice' ? loadInvoicePreview(entityId, gate)
      : loadPaymentPreview(entityId, gate)
    void request.then((preview) => {
      if (!cancelled) {
        setLoaded({ type: core, preview } as Loaded)
        setLoadedKey(requestKey)
        setCheckedAt(new Date())
      }
    }).catch(() => {
      if (!cancelled) setError('Could not load record details. Try again or open the record.')
    }).finally(() => {
      if (!cancelled) setRefreshing(false)
    })
    return () => { cancelled = true }
  }, [core, entityId, role, surface, deliveryLinked, attempt, online, requestKey, restricted])

  if (!core || !entityId || !gateContext || !context) return <>{fallback}</>
  if (restricted) return <div className="intel-load-state" role="status">Record details are restricted for your role.</div>
  const retry = <button type="button" className="intel-secondary-action" onClick={() => setAttempt(value => value + 1)}>Retry details</button>
  if (!loaded || loaded.type !== core || loadedKey !== requestKey) {
    if (!online) return <div className="intel-load-state" role="status">You’re offline. Connect to load current record details.</div>
    if (error) return <div className="intel-load-state"><p role="alert">{error}</p>{retry}</div>
    return <div className="intel-load-state" role="status" aria-busy="true"><p>Loading record details…</p><div className="intel-loading-lines" aria-hidden="true"><span /><span /><span /></div></div>
  }

  const defaultTab = rememberedIntelTab(core, context) ?? defaultTabForContext(core, CONTEXT[context])
  const onTabChange = (tab: string) => rememberIntelTab(core, context, tab)
  const cardKey = `${context}:${entityId}`
  const notesContent = loaded.type === 'client' || loaded.type === 'equipment' || (loaded.type === 'rental' && !loaded.preview.isDraft)
    ? <IntelDetailExtras entityType={loaded.type} entityId={loaded.preview.id} context={context} gateContext={gateContext} actionContext={actionContext ?? null} section="notes" /> : undefined
  let content: ReactNode
  if (loaded.type === 'client') content = <ClientHoverCard key={cardKey} embedded preview={loaded.preview} notesContent={notesContent} canViewFinance={canViewMoneyField(gateContext, 'client-balance')} defaultTab={defaultTab} onTabChange={onTabChange} onOpenRental={(no) => onFollow(`/rentals/${encodeURIComponent(no)}`)} />
  else if (loaded.type === 'equipment') content = <EquipmentHoverCard key={cardKey} embedded preview={loaded.preview} notesContent={notesContent} canViewFinance={canViewMoneyField(gateContext, 'asset-finance')} defaultTab={defaultTab} onTabChange={onTabChange} onOpenRental={(no) => onFollow(`/rentals/${encodeURIComponent(no)}`)} />
  else if (loaded.type === 'invoice') content = <DocumentHoverCard key={entityId} embedded preview={loaded.preview} canViewFinance={canViewMoneyField(gateContext, 'booking')} />
  else if (loaded.type === 'document') content = <RegistryDocumentHoverCard key={entityId} embedded preview={loaded.preview} onFollow={onFollow} />
  else if (loaded.type === 'payment') content = <PaymentHoverCard key={entityId} embedded preview={loaded.preview} onFollow={onFollow} />
  else content = <RentalHoverCard key={cardKey} embedded preview={loaded.preview} notesContent={notesContent} canViewFinance={canViewMoneyField(gateContext, 'booking')} defaultTab={defaultTab} onTabChange={onTabChange} onOpenBooking={() => navigate(loaded.preview.isDraft ? `/rentals?action=new&draft=${encodeURIComponent(loaded.preview.id)}` : `/rentals/${encodeURIComponent(loaded.preview.rentalNo)}`)} {...(loaded.preview.clientId ? { onOpenClient: () => onFollow(`/clients/${encodeURIComponent(loaded.preview.clientId)}`) } : {})} />
  return <>
    {!online ? <p role="status" className="intel-load-state">You’re offline. Showing last loaded details. New changes are not confirmed.</p> : error ? <div className="intel-load-state"><p role="alert">Could not refresh details. Showing last loaded information.</p>{retry}</div> : refreshing ? <p role="status">Refreshing record details…</p> : null}
    {checkedAt ? <p className="intel-checked-at">Details checked {checkedAt.toLocaleString()}</p> : null}
    {content}
  </>
}
