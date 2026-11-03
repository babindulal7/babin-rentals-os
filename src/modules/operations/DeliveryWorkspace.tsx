import { IS_MOCK } from '../../lib/supabase'
import LiveTransportPlans from './LiveTransportPlans'
import { SendToRiderModal } from './SendToRiderModal'
import { DateField } from '../../components/ui/DateField'
import { useState, useMemo, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/ui/Icon'
import type { IconName } from '../../components/ui/Icon'
import { PageHeader, PageActions, Button } from '../../components/ui/Page'
import { PageShell } from '../../components/ui/PageShell'
import { PageBody } from '../../components/ui/PageBody'
import { DataTableShell } from '../../components/ui/DataTable'
import { Modal } from '../../components/ui/Modal'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { SearchInput } from '../../components/ui/SearchInput'
import { EmptyState } from '../../components/ui/StateViews'
import { SignaturePad, type SignaturePadRef } from '../../components/ui/SignaturePad'
import { uploadEvidencePhoto } from '../../lib/evidenceStorage'
import { formatMoney, rupees } from '../../lib/money'
import { useCanViewMoney } from '../../lib/moneyVisibility'
import { useViewport } from '../../lib/device'
import { useAuth } from '../../lib/auth'
import { useNetwork } from '../../lib/network'
import { canCreateDeliveryJob, canTransitionDeliveryJob } from '../../lib/rbac'
import {
  getDeliveries,
  updateDeliveryStatus,
  completeDeliveryJob,
  assignDeliveryRider,
  createDeliveryRecord,
  deliveryMutationRefusal,
  deliveryReadRefusal,
  type DeliveryRecord,
  type DeliveryStatus,
  type DeliveryMode,
} from '../../lib/queries/delivery'
import { useToast } from '../../components/ui/Toast'
import { businessDayAd } from '../../lib/bs'
import './delivery.css'

const STATUS_BADGE_STYLE: Record<DeliveryStatus, { bg: string; color: string; border: string; icon: IconName }> = {
  Scheduled: { bg: 'var(--st-neutral-bg)', color: 'var(--st-neutral-fg)', border: '1px solid var(--border)', icon: 'timer' },
  Ready: { bg: 'var(--st-progress-bg)', color: 'var(--st-progress-fg)', border: '1px solid var(--border)', icon: 'box' },
  'In Transit': { bg: 'var(--st-out-bg)', color: 'var(--st-out-fg)', border: '1px solid var(--border)', icon: 'truck' },
  Delivered: { bg: 'var(--st-in-bg)', color: 'var(--st-in-fg)', border: '1px solid var(--border)', icon: 'check' },
  Failed: { bg: 'var(--st-danger-bg)', color: 'var(--st-danger-fg)', border: '1px solid var(--border)', icon: 'alert_circle' },
}

type ViewMode = 'table' | 'kanban'

export function DeliveryWorkspace() {
  return IS_MOCK ? <MockDeliveryWorkspace /> : <LiveTransportPlans />
}

function MockDeliveryWorkspace() {
  const { user } = useAuth()
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>(() => getDeliveries(user?.role ?? null))
  useEffect(() => { setDeliveries(getDeliveries(user?.role ?? null)) }, [user?.role])
  const [statusFilter, setStatusFilter] = useState<'All' | DeliveryStatus>('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('table')
  const canMoney = useCanViewMoney()
  const isOnline = useNetwork()
  const writeContext = { role: user?.role ?? null, isOnline }
  // Delivery permissions: staff permitted to create or transition jobs (Owner, Admin, Manager, Coordinator, Warehouse).
  const canCreate = !!user && canCreateDeliveryJob(user.role)
  const canChange = !!user && (canCreateDeliveryJob(user.role) || canTransitionDeliveryJob(user.role))
  const writeRefusal = deliveryMutationRefusal(writeContext)
  const readRefusal = deliveryReadRefusal(user?.role ?? null)
  const [mutationError, setMutationError] = useState<string | null>(null)
  const viewport = useViewport()
  const isMobile = viewport === 'phone'
  const { showSuccessToast } = useToast()

  // Modal states
  const [assignTarget, setAssignTarget] = useState<DeliveryRecord | null>(null)
  const [driverName, setDriverName] = useState('')
  const [driverPhone, setDriverPhone] = useState('')
  const [vehiclePlate, setVehiclePlate] = useState('')

  const [deliverTarget, setDeliverTarget] = useState<DeliveryRecord | null>(null)
  const [recipientName, setRecipientName] = useState('')
  const [deliveryNote, setDeliveryNote] = useState('')

  const [newModalOpen, setNewModalOpen] = useState(false)
  const [newBookingNo, setNewBookingNo] = useState('')
  const [newClientName, setNewClientName] = useState('')
  const [newClientPhone, setNewClientPhone] = useState('')
  const [newAddress, setNewAddress] = useState('')
  const [newNeighborhood, setNewNeighborhood] = useState('')
  const [newMode, setNewMode] = useState<DeliveryMode>('Babin Delivery')
  const [newDate, setNewDate] = useState(() => businessDayAd())
  const [newTime, setNewTime] = useState('10:00')
  const [newNotes, setNewNotes] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)

  const [gatePassSlip, setGatePassSlip] = useState<DeliveryRecord | null>(null)
  const [riderModalTarget, setRiderModalTarget] = useState<DeliveryRecord | null>(null)
  const [proofTarget, setProofTarget] = useState<DeliveryRecord | null>(null)

  const deliverSigRef = useRef<SignaturePadRef | null>(null)
  const [deliverHasDrawn, setDeliverHasDrawn] = useState(false)
  const [deliveryPhotoFile, setDeliveryPhotoFile] = useState<File | null>(null)
  const [deliveryPhotoPreview, setDeliveryPhotoPreview] = useState<string | null>(null)
  const [isSubmittingDelivery, setIsSubmittingDelivery] = useState(false)

  const filtered = useMemo(() => {
    return deliveries.filter((d) => {
      if (statusFilter !== 'All' && d.status !== statusFilter) return false
      if (searchQuery) {
        const q = searchQuery.toLowerCase()
        const match =
          d.id.toLowerCase().includes(q) ||
          d.bookingNo.toLowerCase().includes(q) ||
          d.clientName.toLowerCase().includes(q) ||
          d.neighborhood.toLowerCase().includes(q) ||
          d.address.toLowerCase().includes(q) ||
          (d.driverName && d.driverName.toLowerCase().includes(q))
        if (!match) return false
      }
      return true
    })
  }, [deliveries, statusFilter, searchQuery])

  // KPIs
  const inTransitCount = deliveries.filter((d) => d.status === 'In Transit').length
  const readyCount = deliveries.filter((d) => d.status === 'Ready').length
  const scheduledCount = deliveries.filter((d) => d.status === 'Scheduled').length
  const deliveredCount = deliveries.filter((d) => d.status === 'Delivered').length
  const totalRevenue = deliveries.reduce((acc, d) => acc + (d.status === 'Delivered' ? d.deliveryFeeNpr : 0), 0)

  const handleOpenAssign = (rec: DeliveryRecord) => {
    if (writeRefusal) { setMutationError(writeRefusal); return }
    setMutationError(null)
    setAssignTarget(rec)
    setDriverName(rec.driverName ?? '')
    setDriverPhone(rec.driverPhone ?? '')
    setVehiclePlate(rec.vehiclePlate ?? '')
  }

  const handleSaveAssign = () => {
    if (!assignTarget) return
    try {
      const updated = assignDeliveryRider(assignTarget.id, driverName, driverPhone, vehiclePlate, writeContext)
      setDeliveries(updated)
      setAssignTarget(null)
      setMutationError(null)
      showSuccessToast(`Local preview: rider/driver assigned to ${assignTarget.id}`)
    } catch (error) { setMutationError(error instanceof Error ? error.message : 'Delivery changes could not be saved.') }
  }

  const handleStartTransit = (rec: DeliveryRecord) => {
    try {
      const updated = updateDeliveryStatus(rec.id, 'In Transit', writeContext)
      setDeliveries(updated)
      setMutationError(null)
      showSuccessToast(`Local preview: ${rec.id} marked In Transit · Driver en route`)
    } catch (error) { setMutationError(error instanceof Error ? error.message : 'Delivery changes could not be saved.') }
  }

  const handleOpenDeliver = (rec: DeliveryRecord) => {
    if (writeRefusal) { setMutationError(writeRefusal); return }
    setMutationError(null)
    setDeliverTarget(rec)
    setRecipientName(rec.recipientName || rec.clientName)
    setDeliveryNote('')
    setDeliverHasDrawn(false)
    setDeliveryPhotoFile(null)
    setDeliveryPhotoPreview(null)
    setIsSubmittingDelivery(false)
  }

  const handleConfirmDelivered = async () => {
    if (!deliverTarget) return
    const cleanRecipient = recipientName.trim()
    if (cleanRecipient.length < 2) {
      setMutationError('Enter the name of the person who received the delivery (minimum 2 characters).')
      return
    }

    const sigPad = deliverSigRef.current
    if (!deliverHasDrawn || !sigPad || sigPad.isEmpty()) {
      setMutationError('Please draw the recipient signature on the glass canvas before confirming delivery.')
      return
    }

    setIsSubmittingDelivery(true)
    setMutationError(null)

    try {
      const sigDataUrl = sigPad.toDataURL('image/png')
      let uploadedSigId: string | undefined = undefined
      let uploadedPhotoId: string | undefined = undefined
      let uploadedPhotoUrl = deliveryPhotoPreview || undefined

      if (!IS_MOCK && user?.id && deliverTarget.bookingId) {
        const sigFile = await sigPad.toFile(`delivery-sig-${deliverTarget.id}-${Date.now()}.png`)
        if (sigFile) {
          try {
            const sigResult = await uploadEvidencePhoto({
              file: sigFile,
              filename: sigFile.name,
              category: 'Client Documents',
              reference: {
                bookingId: deliverTarget.bookingId,
                operationStage: 'Delivery',
                deliveryJobId: deliverTarget.id,
              },
              userId: user.id,
            })
            uploadedSigId = sigResult.id
          } catch (sigErr) {
            console.warn('Could not store signature in evidence bucket:', sigErr)
          }
        }

        if (deliveryPhotoFile) {
          try {
            const photoResult = await uploadEvidencePhoto({
              file: deliveryPhotoFile,
              filename: deliveryPhotoFile.name,
              category: 'Pickup / Delivery',
              reference: {
                bookingId: deliverTarget.bookingId,
                operationStage: 'Delivery',
                deliveryJobId: deliverTarget.id,
              },
              userId: user.id,
            })
            uploadedPhotoId = photoResult.id
            uploadedPhotoUrl = photoResult.signedUrl || photoResult.storagePath
          } catch (photoErr) {
            console.warn('Could not store delivery photo in evidence bucket:', photoErr)
          }
        }
      }

      await completeDeliveryJob(
        {
          jobId: deliverTarget.id,
          bookingId: deliverTarget.bookingId,
          expectedStatus: deliverTarget.status,
          recipientName: cleanRecipient,
          notes: deliveryNote,
          signatureSvg: sigDataUrl,
          signatureFileId: uploadedSigId,
          photoUrl: uploadedPhotoUrl,
          photoFileId: uploadedPhotoId,
        },
        writeContext,
      )

      const updated = getDeliveries(writeContext.role)
      setDeliveries(updated)
      setDeliverTarget(null)
      setMutationError(null)
      showSuccessToast(`Proof of delivery recorded: ${deliverTarget.id} marked Delivered to ${cleanRecipient}`)
    } catch (error) {
      setMutationError(error instanceof Error ? error.message : 'Delivery changes could not be saved.')
    } finally {
      setIsSubmittingDelivery(false)
    }
  }

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setDeliveryPhotoFile(file)
    const reader = new FileReader()
    reader.onload = () => {
      setDeliveryPhotoPreview(reader.result as string)
    }
    reader.readAsDataURL(file)
  }

  const handleRemovePhoto = () => {
    setDeliveryPhotoFile(null)
    setDeliveryPhotoPreview(null)
  }

  const handleCreateDelivery = (e: React.FormEvent) => {
    e.preventDefault()
    if (writeRefusal) { setCreateError(writeRefusal); return }
    if (!newBookingNo || !newClientName || !newAddress) {
      setCreateError('Please fill all required delivery details (Booking Number, Client Name, and Delivery Address).')
      return
    }
    setCreateError(null)
    try {
    const created = createDeliveryRecord({
      bookingNo: newBookingNo.toUpperCase(),
      clientName: newClientName,
      clientPhone: newClientPhone,
      address: newAddress,
      neighborhood: newNeighborhood || 'Kathmandu Valley',
      mode: newMode,
      status: 'Scheduled',
      scheduledDate: newDate,
      scheduledTime: newTime,
      deliveryFeeNpr: newMode === 'Babin Delivery' ? 3500 : 1500,
      notes: newNotes,
      gatePassNo: `GP-${Math.floor(1000 + Math.random() * 9000)}`,
      packageSealNo: `BR-SEAL-${Math.floor(100 + Math.random() * 900)}`,
    }, writeContext)
    setDeliveries([created, ...deliveries])
    setNewModalOpen(false)
    showSuccessToast(`Local preview: created delivery order ${created.id}`)
    } catch (error) { setCreateError(error instanceof Error ? error.message : 'Delivery changes could not be saved.') }
  }

  return (
    <PageShell
      title="Delivery & Logistics"
      header={
        <PageHeader
          title="Delivery & Logistics"
          description="Kathmandu Valley rider & vehicle dispatch, gate passes, and delivery tracking."
          search={{
            value: searchQuery,
            onChange: setSearchQuery,
            placeholder: 'Search dispatch, booking, address, rider… (press /)',
          }}
          actions={
            <PageActions
              primary={
                canCreate ? <Button variant="primary" disabled={!!writeRefusal} onClick={() => setNewModalOpen(true)}>
                  <Icon name="truck" size={16} /> + New Dispatch
                </Button> : null
              }
            />
          }
        />
      }
    >
      <PageBody error={readRefusal}>
        {(writeRefusal || mutationError) && <div role="alert" style={{ padding: 12, color: 'var(--st-danger-fg)', background: 'var(--st-danger-bg)' }}>{mutationError || writeRefusal}</div>}
        <div className="delivery-workspace">
          {/* KPI Strip */}
          <div className="delivery-kpi-grid">
            <div className="delivery-kpi-card delivery-kpi-card--transit">
              <div className="delivery-kpi-top">
                <span className="delivery-kpi-label">In Transit</span>
                <span className="delivery-kpi-icon" style={{ color: 'var(--warn-text)' }}>
                  <Icon name="truck" size={16} />
                </span>
              </div>
              <div>
                <div className="delivery-kpi-val" style={{ color: 'var(--warn-text)' }}>{inTransitCount}</div>
                <div className="delivery-kpi-sub">Active on road</div>
              </div>
            </div>

            <div className="delivery-kpi-card delivery-kpi-card--ready">
              <div className="delivery-kpi-top">
                <span className="delivery-kpi-label">Ready / Staged</span>
                <span className="delivery-kpi-icon" style={{ color: 'var(--info)' }}>
                  <Icon name="box" size={16} />
                </span>
              </div>
              <div>
                <div className="delivery-kpi-val" style={{ color: 'var(--info)' }}>{readyCount}</div>
                <div className="delivery-kpi-sub">Awaiting rider pickup</div>
              </div>
            </div>

            <div className="delivery-kpi-card delivery-kpi-card--scheduled">
              <div className="delivery-kpi-top">
                <span className="delivery-kpi-label">Scheduled</span>
                <span className="delivery-kpi-icon">
                  <Icon name="timer" size={16} />
                </span>
              </div>
              <div>
                <div className="delivery-kpi-val" style={{ color: 'var(--text)' }}>{scheduledCount}</div>
                <div className="delivery-kpi-sub">Upcoming dispatches</div>
              </div>
            </div>

            <div className="delivery-kpi-card delivery-kpi-card--delivered">
              <div className="delivery-kpi-top">
                <span className="delivery-kpi-label">Delivered</span>
                <span className="delivery-kpi-icon" style={{ color: 'var(--success-text)' }}>
                  <Icon name="check" size={16} />
                </span>
              </div>
              <div>
                <div className="delivery-kpi-val" style={{ color: 'var(--success-text)' }}>{deliveredCount}</div>
                <div className="delivery-kpi-sub">Completed handovers</div>
              </div>
            </div>

            {canMoney && (
              <div className="delivery-kpi-card delivery-kpi-card--revenue">
                <div className="delivery-kpi-top">
                  <span className="delivery-kpi-label">Delivery Revenue</span>
                  <span className="delivery-kpi-icon" style={{ color: 'var(--st-in-fg, #2ecc71)' }}>
                    <Icon name="dollar" size={16} />
                  </span>
                </div>
                <div>
                  <div className="delivery-kpi-val" style={{ color: 'var(--st-in-fg, #2ecc71)', fontSize: '22px' }}>
                    {formatMoney(rupees(totalRevenue))}
                  </div>
                  <div className="delivery-kpi-sub">Delivered fees collected</div>
                </div>
              </div>
            )}
          </div>

          {/* Toolbar & Filter Bar */}
          <div className="delivery-toolbar">
            <div className="delivery-toolbar-left">
              <SegmentedControl
                options={[
                  { id: 'All', label: 'All' },
                  { id: 'In Transit', label: 'In Transit', badge: inTransitCount > 0 ? inTransitCount : undefined },
                  { id: 'Ready', label: 'Ready', badge: readyCount > 0 ? readyCount : undefined },
                  { id: 'Scheduled', label: 'Scheduled', badge: scheduledCount > 0 ? scheduledCount : undefined },
                  { id: 'Delivered', label: 'Delivered' },
                  { id: 'Failed', label: 'Failed' },
                ]}
                value={statusFilter}
                onChange={(val) => setStatusFilter(val as 'All' | DeliveryStatus)}
                ariaLabel="Delivery status filter"
                size="sm"
              />
            </div>

            <div className="delivery-toolbar-right">
              <div style={{ width: isMobile ? '100%' : '260px' }}>
                <SearchInput
                  value={searchQuery}
                  onChange={(val) => setSearchQuery(val)}
                  onClear={() => setSearchQuery('')}
                  placeholder="Search dispatch, booking, address, rider…"
                  aria-label="Search deliveries"
                />
              </div>

              {!isMobile && (
                <SegmentedControl
                  options={[
                    { id: 'table', label: <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="checklist" size={14} /> Table</span> },
                    { id: 'kanban', label: <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="queues" size={14} /> Dispatch Board</span> },
                  ]}
                  value={viewMode}
                  onChange={(val) => setViewMode(val as ViewMode)}
                  ariaLabel="View mode"
                  size="sm"
                />
              )}
            </div>
          </div>

          {/* Main Content: Table or Kanban Board */}
          {filtered.length === 0 ? (
            <div className="delivery-table-wrapper" style={{ padding: '48px 16px' }}>
              <EmptyState
                kind={searchQuery || statusFilter !== 'All' ? 'no-results' : 'nothing-yet'}
                title={searchQuery || statusFilter !== 'All' ? 'No matching deliveries' : 'No deliveries scheduled'}
                description={
                  searchQuery || statusFilter !== 'All'
                    ? 'No dispatch records matched your active search query or status filter.'
                    : 'Dispatch records and courier runs will appear here as bookings get scheduled for delivery.'
                }
                {...((searchQuery || statusFilter !== 'All' || (canChange && !writeRefusal)) ? {
                  actionLabel: searchQuery || statusFilter !== 'All' ? 'Clear Filters' : '+ New Dispatch'
                } : {})}
                onAction={() => {
                  if (searchQuery || statusFilter !== 'All') {
                    setSearchQuery('')
                    setStatusFilter('All')
                  } else {
                    if (!writeRefusal) setNewModalOpen(true)
                  }
                }}
              />
            </div>
          ) : viewMode === 'kanban' && !isMobile ? (
            /* Kanban Board View */
            <div className="delivery-kanban-board">
              {(['Scheduled', 'Ready', 'In Transit', 'Delivered'] as const).map((colStatus) => {
                const colDeliveries = filtered.filter((d) => d.status === colStatus)
                const colBadge = STATUS_BADGE_STYLE[colStatus]
                return (
                  <div key={colStatus} className="delivery-kanban-col">
                    <div className="delivery-kanban-header">
                      <div className="delivery-kanban-col-title">
                        <span style={{ color: colBadge.color }}>
                          <Icon name={colBadge.icon} size={15} />
                        </span>
                        <span>{colStatus}</span>
                      </div>
                      <span className="delivery-kanban-col-badge">{colDeliveries.length}</span>
                    </div>

                    <div className="delivery-kanban-list">
                      {colDeliveries.length === 0 ? (
                        <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text3)', fontSize: '12px' }}>
                          No jobs in {colStatus}
                        </div>
                      ) : (
                        colDeliveries.map((d) => (
                          <div key={d.id} className="delivery-card-item">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                              <div>
                                <span className="identifier" style={{ fontWeight: 800, color: 'var(--accent2)', fontSize: '13px' }}>
                                  {d.id}
                                </span>
                                <div style={{ marginTop: 2 }}>
                                  <Link
                                    to={`/rentals/${d.bookingNo}`}
                                    style={{
                                      fontSize: '12px',
                                      fontWeight: 600,
                                      color: 'var(--text)',
                                      textDecoration: 'none',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                    }}
                                  >
                                    <Icon name="truck" size={12} /> {d.bookingNo}
                                  </Link>
                                </div>
                              </div>
                              <button
                                type="button"
                                title="Print Gate Pass"
                                aria-label={`Print Gate Pass for ${d.id}`}
                                onClick={() => setGatePassSlip(d)}
                                style={{
                                  minWidth: 'var(--tap, 44px)',
                                  minHeight: 'var(--tap, 44px)',
                                  padding: '4px 6px',
                                  borderRadius: 'var(--r-xs)',
                                  background: 'var(--surface2)',
                                  border: '1px solid var(--border)',
                                  color: 'var(--text2)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Icon name="file" size={13} />
                              </button>
                            </div>

                            <div>
                              <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text)' }}>
                                {d.clientName}
                              </div>
                              <div style={{ fontSize: '12px', color: 'var(--text3)', marginTop: 2, display: 'flex', alignItems: 'flex-start', gap: 4 }}>
                                <span style={{ flexShrink: 0, marginTop: 1 }}><Icon name="truck" size={12} /></span>
                                <span style={{ wordBreak: 'break-word' }}>{d.address}</span>
                              </div>
                              {d.clientPhone && (
                                <a
                                  href={`tel:${d.clientPhone}`}
                                  style={{
                                    fontSize: '11px',
                                    color: 'var(--info)',
                                    textDecoration: 'none',
                                    display: 'inline-block',
                                    marginTop: 3,
                                  }}
                                >
                                  📞 {d.clientPhone}
                                </a>
                              )}
                            </div>

                            <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 8, fontSize: '11px', color: 'var(--text3)' }}>
                              <div><strong>Scheduled:</strong> {d.scheduledDate} {d.scheduledTime}</div>
                              {d.driverName ? (
                                <div style={{ color: 'var(--text)', marginTop: 2 }}>
                                  <strong>Driver:</strong> {d.driverName} {d.vehiclePlate ? `(${d.vehiclePlate})` : ''}
                                </div>
                              ) : (
                                <div style={{ color: 'var(--warn-text)', marginTop: 2 }}>
                                  <em>Rider Unassigned</em>
                                </div>
                              )}
                            </div>

                            {/* Card action footer */}
                            <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                              {canChange && d.status === 'Scheduled' && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  style={{ width: '100%' }}
                                  disabled={!!writeRefusal}
                                  onClick={() => handleOpenAssign(d)}
                                >
                                  Assign Driver
                                </Button>
                              )}
                              {canChange && d.status === 'Ready' && (
                                <Button
                                  variant="primary"
                                  data-primary-verb
                                  size="sm"
                                  style={{ width: '100%' }}
                                  disabled={!!writeRefusal}
                                  onClick={() => handleStartTransit(d)}
                                >
                                  Dispatch Now
                                </Button>
                              )}
                              {canChange && d.status === 'In Transit' && (
                                <Button
                                  variant="primary"
                                  data-primary-verb
                                  size="sm"
                                  style={{ width: '100%' }}
                                  disabled={!!writeRefusal}
                                  onClick={() => handleOpenDeliver(d)}
                                >
                                  Confirm Delivered ✓
                                </Button>
                              )}
                              {canChange && d.status !== 'Delivered' && d.status !== 'Failed' && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  style={{ width: '100%', marginTop: 4 }}
                                  onClick={() => setRiderModalTarget(d)}
                                >
                                  <Icon name="external_link" size={13} /> Send to Rider
                                </Button>
                              )}
                              {d.status === 'Delivered' && (
                                <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 4 }}>
                                  <div style={{ fontSize: '11px', color: 'var(--text3)', width: '100%', textAlign: 'center', padding: '2px 0' }}>
                                    ✓ Received{d.recipientName ? ` by ${d.recipientName}` : ''}
                                  </div>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    style={{ width: '100%', minHeight: 44, justifyContent: 'center' }}
                                    onClick={() => setProofTarget(d)}
                                  >
                                    <Icon name="file" size={13} /> View Proof
                                  </Button>
                                </div>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : isMobile ? (
            /* Mobile Cards View */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-sm)' }}>
              {filtered.map((d) => {
                const badge = STATUS_BADGE_STYLE[d.status]
                return (
                  <article
                    key={d.id}
                    style={{
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--r-card)',
                      padding: '16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    {/* Header: ID, Booking, Status Badge, Gatepass */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="identifier" style={{ fontWeight: 800, color: 'var(--accent2)', fontSize: '14px' }}>
                            {d.id}
                          </span>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 'var(--r-badge, 4px)',
                              background: badge.bg,
                              color: badge.color,
                              border: badge.border,
                              fontSize: '11.5px',
                              fontWeight: 700,
                            }}
                          >
                            <Icon name={badge.icon} size={12} />
                            {d.status}
                          </span>
                        </div>
                        <div style={{ marginTop: 4 }}>
                          <Link
                            to={`/rentals/${d.bookingNo}`}
                            style={{
                              fontSize: '13px',
                              fontWeight: 600,
                              color: 'var(--primary-text)',
                              textDecoration: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Icon name="truck" size={13} /> {d.bookingNo}
                          </Link>
                        </div>
                      </div>
                      <button
                        type="button"
                        title="Print Gate Pass"
                        aria-label={`Print Gate Pass for ${d.id}`}
                        onClick={() => setGatePassSlip(d)}
                        style={{
                          minWidth: 'var(--tap, 44px)',
                          minHeight: 'var(--tap, 44px)',
                          padding: '4px 8px',
                          borderRadius: 'var(--r-xs)',
                          background: 'var(--surface2)',
                          border: '1px solid var(--border)',
                          color: 'var(--text2)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Icon name="file" size={14} />
                      </button>
                    </div>

                    {/* Client & Address */}
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text)' }}>
                        {d.clientName}
                      </div>
                      <div style={{ fontSize: '13px', color: 'var(--text2)', marginTop: 4, display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                        <Icon name="truck" size={14} style={{ flexShrink: 0, marginTop: 2, color: 'var(--muted)' }} />
                        <span style={{ wordBreak: 'break-word' }}>{d.address}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
                        {d.clientPhone && (
                          <a
                            href={`tel:${d.clientPhone}`}
                            style={{
                              fontSize: '12px',
                              color: 'var(--info)',
                              textDecoration: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontWeight: 600,
                              minHeight: 32,
                            }}
                          >
                            <Icon name="phone" size={13} /> {d.clientPhone}
                          </a>
                        )}
                        {d.neighborhood && (
                          <span style={{ fontSize: '11px', color: 'var(--text3)', background: 'var(--surface2)', padding: '2px 6px', borderRadius: 4 }}>
                            {d.neighborhood}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Scheduled & Rider Info */}
                    <div
                      style={{
                        padding: '10px 12px',
                        background: 'var(--card2)',
                        borderRadius: 'var(--r-sm, 6px)',
                        border: '1px solid var(--border)',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        gap: 8,
                        fontSize: '12.5px',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '10.5px', color: 'var(--text3)', textTransform: 'uppercase', fontWeight: 600 }}>
                          Scheduled
                        </div>
                        <div style={{ fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>
                          {d.scheduledDate} · {d.scheduledTime}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '10.5px', color: 'var(--text3)', textTransform: 'uppercase', fontWeight: 600 }}>
                          Rider / Driver
                        </div>
                        <div style={{ fontWeight: 600, color: d.driverName ? 'var(--text)' : 'var(--warn-text)', marginTop: 2 }}>
                          {d.driverName ? `${d.driverName} ${d.vehiclePlate ? `(${d.vehiclePlate})` : ''}` : 'Unassigned'}
                        </div>
                      </div>
                    </div>

                    {/* Delivery Fee if money permitted */}
                    {canMoney && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px' }}>
                        <span style={{ color: 'var(--text2)' }}>Delivery Fee:</span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--text)' }}>
                          {formatMoney(rupees(d.deliveryFeeNpr))}
                        </span>
                      </div>
                    )}

                    {/* Actions */}
                    <div style={{ marginTop: 2 }}>
                      {canChange && d.status === 'Scheduled' && (
                        <Button
                          variant="secondary"
                          style={{ width: '100%', minHeight: 44, justifyContent: 'center' }}
                          disabled={!!writeRefusal}
                          onClick={() => handleOpenAssign(d)}
                        >
                          Assign Driver
                        </Button>
                      )}
                      {canChange && d.status === 'Ready' && (
                        <Button
                          variant="primary"
                          data-primary-verb
                          style={{ width: '100%', minHeight: 48, justifyContent: 'center', fontWeight: 600 }}
                          disabled={!!writeRefusal}
                          onClick={() => handleStartTransit(d)}
                        >
                          Dispatch Now
                        </Button>
                      )}
                      {canChange && d.status === 'In Transit' && (
                        <Button
                          variant="primary"
                          data-primary-verb
                          style={{ width: '100%', minHeight: 48, justifyContent: 'center', fontWeight: 600 }}
                          disabled={!!writeRefusal}
                          onClick={() => handleOpenDeliver(d)}
                        >
                          Confirm Delivered ✓
                        </Button>
                      )}
                      {canChange && d.status !== 'Delivered' && d.status !== 'Failed' && (
                        <Button
                          variant="secondary"
                          style={{ width: '100%', minHeight: 44, justifyContent: 'center', marginTop: 6 }}
                          onClick={() => setRiderModalTarget(d)}
                        >
                          <Icon name="external_link" size={14} /> Send to Rider
                        </Button>
                      )}
                      {d.status === 'Delivered' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                          <div style={{ fontSize: '12px', color: 'var(--success-text)', textAlign: 'center', padding: '2px 0' }}>
                            ✓ Delivered{d.recipientName ? ` to ${d.recipientName}` : ''}
                          </div>
                          <Button
                            variant="secondary"
                            style={{ width: '100%', minHeight: 44, justifyContent: 'center' }}
                            onClick={() => setProofTarget(d)}
                          >
                            <Icon name="file" size={14} /> View Proof
                          </Button>
                        </div>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            /* Table View */
            <div className="delivery-table-wrapper">
              <DataTableShell ariaLabel="Deliveries">
                <table className="delivery-table">
                  <thead>
                    <tr>
                      <th>DISPATCH / BOOKING</th>
                      <th>CLIENT & DESTINATION</th>
                      <th>SCHEDULED</th>
                      <th>RIDER / VEHICLE</th>
                      <th>STATUS</th>
                      {canMoney && <th>FEE</th>}
                      <th style={{ textAlign: 'right' }}>ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((d) => {
                      const badge = STATUS_BADGE_STYLE[d.status]
                      return (
                        <tr key={d.id} className="delivery-row">
                          {/* Dispatch & Booking */}
                          <td>
                            <div className="identifier" style={{ fontWeight: 800, color: 'var(--accent2)', fontSize: '13px' }}>
                              {d.id}
                            </div>
                            <Link
                              to={`/rentals/${d.bookingNo}`}
                              style={{
                                fontSize: '12px',
                                color: 'var(--text)',
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                marginTop: '3px',
                                fontWeight: 600,
                              }}
                            >
                              <Icon name="truck" size={13} /> {d.bookingNo}
                            </Link>
                          </td>

                          {/* Client & Address */}
                          <td style={{ maxWidth: '300px' }}>
                            <div style={{ fontWeight: 700, color: 'var(--text)' }}>{d.clientName}</div>
                            <div style={{ fontSize: '12px', color: 'var(--text3)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: 4 }}>
                              <Icon name="truck" size={12} /> {d.address}
                            </div>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                              {d.clientPhone && (
                                <a
                                  href={`tel:${d.clientPhone}`}
                                  style={{
                                    fontSize: '11px',
                                    color: 'var(--info)',
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3,
                                  }}
                                >
                                  📞 {d.clientPhone}
                                </a>
                              )}
                              {d.neighborhood && (
                                <span style={{ fontSize: '10.5px', color: 'var(--text4)', background: 'var(--surface2)', padding: '1px 5px', borderRadius: 4 }}>
                                  {d.neighborhood}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Scheduled Date/Time */}
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <div style={{ fontWeight: 600 }}>{d.scheduledDate}</div>
                            <div style={{ fontSize: '12px', color: 'var(--text3)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 3 }}>
                              <Icon name="timer" size={12} /> {d.scheduledTime}
                            </div>
                          </td>

                          {/* Driver / Rider */}
                          <td>
                            {d.driverName ? (
                              <div>
                                <div style={{ fontWeight: 600, color: 'var(--text)' }}>{d.driverName}</div>
                                {d.vehiclePlate && (
                                  <div style={{ fontSize: '11px', color: 'var(--text3)', marginTop: 1 }}>{d.vehiclePlate}</div>
                                )}
                                {d.driverPhone && (
                                  <a href={`tel:${d.driverPhone}`} style={{ fontSize: '11px', color: 'var(--info)', textDecoration: 'none', marginTop: 1, display: 'inline-block' }}>
                                    {d.driverPhone}
                                  </a>
                                )}
                              </div>
                            ) : canChange ? (
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={!!writeRefusal}
                                  onClick={() => handleOpenAssign(d)}
                              >
                                + Assign Rider
                              </Button>
                            ) : <span>Rider unassigned</span>}
                          </td>

                          {/* Status */}
                          <td>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '4px 9px',
                                borderRadius: 'var(--r-chip)',
                                fontSize: '12px',
                                fontWeight: 700,
                                background: badge.bg,
                                color: badge.color,
                                border: badge.border,
                              }}
                            >
                              <Icon name={badge.icon} size={12} />
                              {d.status}
                            </span>
                            {d.deliveredAt && (
                              <div style={{ fontSize: '10.5px', color: 'var(--text3)', marginTop: '3px' }}>
                                at {d.deliveredAt.slice(11)}
                              </div>
                            )}
                          </td>

                          {/* Fee */}
                          {canMoney && (
                            <td style={{ fontWeight: 700, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                              {formatMoney(rupees(d.deliveryFeeNpr))}
                            </td>
                          )}

                          {/* Actions */}
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                              <button
                                type="button"
                                title="Print Gate Pass / Delivery Slip"
                                onClick={() => setGatePassSlip(d)}
                                style={{
                                  minWidth: 'var(--tap, 44px)',
                                  minHeight: 'var(--tap, 44px)',
                                  padding: '0 10px',
                                  borderRadius: 'var(--r-btn)',
                                  background: 'var(--surface2)',
                                  border: '1px solid var(--border)',
                                  color: 'var(--text2)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 4,
                                  fontSize: '12px',
                                }}
                              >
                                <Icon name="file" size={14} />
                                <span>Slip</span>
                              </button>

                              {canChange && d.status === 'Scheduled' && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={!!writeRefusal}
                                  onClick={() => handleOpenAssign(d)}
                                >
                                  Assign
                                </Button>
                              )}

                              {canChange && d.status === 'Ready' && (
                                <Button
                                  variant="primary"
                                  data-primary-verb
                                  size="sm"
                                  disabled={!!writeRefusal}
                                  onClick={() => handleStartTransit(d)}
                                >
                                  Dispatch
                                </Button>
                              )}

                              {canChange && d.status === 'In Transit' && (
                                <Button
                                  variant="primary"
                                  data-primary-verb
                                  size="sm"
                                  disabled={!!writeRefusal}
                                  onClick={() => handleOpenDeliver(d)}
                                >
                                  Delivered ✓
                                </Button>
                              )}

                              {d.status === 'Delivered' && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setProofTarget(d)}
                                >
                                  <Icon name="file" size={13} /> View Proof
                                </Button>
                              )}

                              {canChange && d.status !== 'Delivered' && d.status !== 'Failed' && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setRiderModalTarget(d)}
                                >
                                  Send to Rider
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </DataTableShell>
            </div>
          )}

          {/* Modal: Assign Rider / Driver */}
          {assignTarget && (
            <Modal
              isOpen
              onClose={() => setAssignTarget(null)}
              title={`Assign Driver / Rider — ${assignTarget.id}`}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
                {mutationError && <div role="alert">{mutationError}</div>}
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--r-md)',
                    background: 'var(--surface2)',
                    border: '1px solid var(--border)',
                    fontSize: '13px',
                    lineHeight: 1.5,
                  }}
                >
                  Dispatch for booking <strong>{assignTarget.bookingNo}</strong> · {assignTarget.clientName}
                  <div style={{ color: 'var(--text3)', fontSize: '12px', marginTop: 2 }}>
                    Destination: {assignTarget.address} ({assignTarget.neighborhood})
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                    Driver / Rider Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Suman Rai (Babin Staff) / Ramesh Thapa"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      padding: '8px 12px',
                      borderRadius: 'var(--r-btn)',
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                      fontSize: '13.5px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                    Driver Contact Phone
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder="+977 98..."
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      padding: '8px 12px',
                      borderRadius: 'var(--r-btn)',
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                      fontSize: '13.5px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                    Vehicle Plate / Transportation Type
                  </label>
                  <input
                    type="text"
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value)}
                    placeholder="e.g. Ba 3 Cha 8821 (Scorpio Van) or Pathao 2-Wheeler"
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      padding: '8px 12px',
                      borderRadius: 'var(--r-btn)',
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                      fontSize: '13.5px',
                    }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
                  <Button variant="secondary" onClick={() => setAssignTarget(null)}>
                    Cancel
                  </Button>
                  <Button variant="primary" onClick={handleSaveAssign} disabled={!!writeRefusal}>
                    Save & Stage (Ready)
                  </Button>
                </div>
              </div>
            </Modal>
          )}

          {/* Modal: Confirm Delivered */}
          {deliverTarget && (
            <Modal
              isOpen
              onClose={() => setDeliverTarget(null)}
              title={`Confirm Equipment Delivery — ${deliverTarget.id}`}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
                {mutationError && (
                  <div
                    role="alert"
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--r-sm)',
                      background: 'var(--st-danger-bg)',
                      border: '1px solid var(--st-danger-border)',
                      color: 'var(--st-danger-fg)',
                      fontSize: '13px',
                    }}
                  >
                    {mutationError}
                  </div>
                )}
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--r-md)',
                    background: 'rgba(46, 204, 143, 0.08)',
                    border: '1px solid rgba(46, 204, 143, 0.3)',
                    fontSize: '13px',
                    lineHeight: 1.5,
                  }}
                >
                  Booking <strong>{deliverTarget.bookingNo}</strong> for{' '}
                  <strong>{deliverTarget.clientName}</strong> at <strong>{deliverTarget.address}</strong>.
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                    Received By (Name & Designation) *
                  </label>
                  <input
                    type="text"
                    required
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="e.g. Anil Gurung (Director / Production Manager)"
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      padding: '8px 12px',
                      borderRadius: 'var(--r-btn)',
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                      fontSize: '13.5px',
                    }}
                  />
                </div>

                {/* Drawn Signature Pad (T4-03 / T2-02) */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)' }}>
                      Receiver Signature (Drawn) *
                    </label>
                    <span style={{ fontSize: '11px', color: deliverHasDrawn ? 'var(--success-text)' : 'var(--text3)' }}>
                      {deliverHasDrawn ? '✓ Signature captured' : 'Draw signature on canvas'}
                    </span>
                  </div>
                  <div
                    style={{
                      border: deliverHasDrawn ? '1px solid var(--border)' : '1px dashed var(--accent)',
                      borderRadius: 'var(--r-md)',
                      overflow: 'hidden',
                      background: '#ffffff',
                    }}
                  >
                    <SignaturePad
                      ref={deliverSigRef}
                      height={150}
                      guideText="Sign above this line (finger or stylus)"
                      onDrawChange={setDeliverHasDrawn}
                      ariaLabel="Receiver signature canvas"
                    />
                  </div>
                </div>

                {/* Handover Photo Evidence (T4-03 / T2-01) */}
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                    Delivery Photo Evidence (Optional)
                  </label>
                  {deliveryPhotoPreview ? (
                    <div
                      style={{
                        position: 'relative',
                        borderRadius: 'var(--r-md)',
                        overflow: 'hidden',
                        border: '1px solid var(--border)',
                        background: 'var(--card2)',
                      }}
                    >
                      <img
                        src={deliveryPhotoPreview}
                        alt="Delivery handover evidence preview"
                        style={{ width: '100%', maxHeight: 180, objectFit: 'cover', display: 'block' }}
                      />
                      <div
                        style={{
                          padding: '6px 10px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          background: 'rgba(0, 0, 0, 0.65)',
                          color: '#ffffff',
                          fontSize: '12px',
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '70%' }}>
                          {deliveryPhotoFile?.name || 'Photo captured'}
                        </span>
                        <button
                          type="button"
                          onClick={handleRemovePhoto}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#ff6b6b',
                            cursor: 'pointer',
                            fontSize: '12px',
                            fontWeight: 600,
                            minHeight: 44,
                            padding: '0 8px',
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <input
                        id="delivery-photo-input"
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handlePhotoSelect}
                        style={{ display: 'none' }}
                      />
                      <label
                        htmlFor="delivery-photo-input"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '8px 14px',
                          minHeight: 44,
                          borderRadius: 'var(--r-btn)',
                          background: 'var(--surface2)',
                          border: '1px solid var(--border)',
                          color: 'var(--text)',
                          fontSize: '13px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Icon name="camera" size={15} />
                        <span>Take Photo / Attach Evidence</span>
                      </label>
                    </div>
                  )}
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                    Handover Notes / Verification Remarks
                  </label>
                  <textarea
                    rows={2}
                    value={deliveryNote}
                    onChange={(e) => setDeliveryNote(e.target.value)}
                    placeholder="Case seal verified intact, client signed physical delivery voucher."
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: 'var(--r-btn)',
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                      fontSize: '13px',
                      fontFamily: 'inherit',
                    }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
                  <Button variant="secondary" onClick={() => setDeliverTarget(null)} style={{ minHeight: 44 }}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    data-floor-verb="deliver"
                    onClick={handleConfirmDelivered}
                    disabled={!!writeRefusal || !recipientName.trim() || !deliverHasDrawn || isSubmittingDelivery}
                    style={{ minHeight: 56, fontWeight: 700, paddingLeft: 20, paddingRight: 20 }}
                  >
                    {isSubmittingDelivery ? 'Recording Proof of Delivery…' : 'Confirm Delivery with Signature ✓'}
                  </Button>
                </div>
              </div>
            </Modal>
          )}

          {/* Modal: View Proof of Delivery */}
          {proofTarget && (
            <Modal
              isOpen
              onClose={() => setProofTarget(null)}
              title={`Proof of Delivery — ${proofTarget.id}`}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--r-md)',
                    background: 'var(--card2)',
                    border: '1px solid var(--border)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 10,
                    fontSize: '12.5px',
                  }}
                >
                  <div>
                    <span style={{ fontSize: '10.5px', textTransform: 'uppercase', color: 'var(--text3)', fontWeight: 600 }}>Booking</span>
                    <div style={{ fontWeight: 700, color: 'var(--accent2)', marginTop: 2 }}>{proofTarget.bookingNo}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: '10.5px', textTransform: 'uppercase', color: 'var(--text3)', fontWeight: 600 }}>Client</span>
                    <div style={{ fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>{proofTarget.clientName}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: '10.5px', textTransform: 'uppercase', color: 'var(--text3)', fontWeight: 600 }}>Delivered To</span>
                    <div style={{ fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>{proofTarget.recipientName || 'Unrecorded'}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: '10.5px', textTransform: 'uppercase', color: 'var(--text3)', fontWeight: 600 }}>Delivered At</span>
                    <div style={{ fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>
                      {proofTarget.deliveredAt || 'Delivered'}
                    </div>
                  </div>
                </div>

                {proofTarget.address && (
                  <div style={{ fontSize: '12px', color: 'var(--text2)', display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                    <Icon name="truck" size={14} style={{ flexShrink: 0, marginTop: 1, color: 'var(--muted)' }} />
                    <span>{proofTarget.address}</span>
                  </div>
                )}

                {/* Receiver Signature */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'var(--muted)', textTransform: 'uppercase' }}>
                    Receiver Signature
                  </span>
                  {proofTarget.signatureUrl ? (
                    <div
                      style={{
                        padding: 10,
                        background: '#ffffff',
                        borderRadius: 'var(--r-sm)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                      }}
                    >
                      <img
                        src={proofTarget.signatureUrl}
                        alt={`Receiver signature for ${proofTarget.recipientName || proofTarget.clientName}`}
                        style={{
                          maxWidth: '100%',
                          maxHeight: 160,
                          objectFit: 'contain',
                        }}
                      />
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '16px',
                        textAlign: 'center',
                        background: 'var(--surface2)',
                        borderRadius: 'var(--r-sm)',
                        border: '1px dashed var(--border)',
                        color: 'var(--text3)',
                        fontSize: '12.5px',
                      }}
                    >
                      No digital signature was recorded for this delivery.
                    </div>
                  )}
                </div>

                {/* Delivery Photo */}
                {proofTarget.photoUrl && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'var(--muted)', textTransform: 'uppercase' }}>
                      Delivery Photo Evidence
                    </span>
                    <img
                      src={proofTarget.photoUrl}
                      alt="Delivery handover evidence"
                      style={{
                        width: '100%',
                        maxHeight: 220,
                        objectFit: 'cover',
                        borderRadius: 'var(--r-sm)',
                        border: '1px solid var(--border)',
                      }}
                    />
                  </div>
                )}

                {/* Handover notes */}
                {proofTarget.notes && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.04em', color: 'var(--muted)', textTransform: 'uppercase' }}>
                      Remarks / Handover Notes
                    </span>
                    <div
                      style={{
                        padding: '8px 12px',
                        background: 'var(--surface2)',
                        borderRadius: 'var(--r-sm)',
                        fontSize: '12.5px',
                        color: 'var(--text)',
                      }}
                    >
                      {proofTarget.notes}
                    </div>
                  </div>
                )}

                {/* Footer */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                  <Link
                    to={`/rentals/${proofTarget.bookingId || proofTarget.bookingNo}`}
                    style={{
                      fontSize: '12.5px',
                      color: 'var(--primary)',
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontWeight: 600,
                    }}
                  >
                    <Icon name="file" size={13} /> View Booking Documents
                  </Link>
                  <Button variant="secondary" onClick={() => setProofTarget(null)} style={{ minHeight: 44 }}>
                    Close
                  </Button>
                </div>
              </div>
            </Modal>
          )}

          {/* Modal: New Delivery Dispatch Order */}
          {newModalOpen && (
            <Modal
              isOpen
              onClose={() => {
                setNewModalOpen(false)
                setCreateError(null)
              }}
              title="Create New Delivery Dispatch"
            >
              <form onSubmit={handleCreateDelivery} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {createError && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: 'var(--r-btn)',
                      background: 'var(--st-danger-bg)',
                      color: 'var(--st-danger-fg)',
                      fontSize: '13px',
                      fontWeight: 600,
                    }}
                  >
                    {createError}
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                      Booking Number *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. BR-2616"
                      value={newBookingNo}
                      onChange={(e) => setNewBookingNo(e.target.value)}
                      style={{
                        width: '100%',
                        minHeight: '44px',
                        padding: '8px 12px',
                        borderRadius: 'var(--r-btn)',
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        color: 'var(--text)',
                        fontSize: '13.5px',
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                      Delivery Mode
                    </label>
                    <select
                      value={newMode}
                      onChange={(e) => setNewMode(e.target.value as DeliveryMode)}
                      style={{
                        width: '100%',
                        minHeight: '44px',
                        padding: '8px 12px',
                        borderRadius: 'var(--r-btn)',
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        color: 'var(--text)',
                        fontSize: '13.5px',
                      }}
                    >
                      <option value="Babin Delivery">Babin Delivery (Van / Staff)</option>
                      <option value="Courier / Rider">Courier / Rider (Pathao / Cargo)</option>
                      <option value="Self Pickup">Self Pickup</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                      Client Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Production House or Director"
                      value={newClientName}
                      onChange={(e) => setNewClientName(e.target.value)}
                      style={{
                        width: '100%',
                        minHeight: '44px',
                        padding: '8px 12px',
                        borderRadius: 'var(--r-btn)',
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        color: 'var(--text)',
                        fontSize: '13.5px',
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                      Client Phone
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      placeholder="+977 98..."
                      value={newClientPhone}
                      onChange={(e) => setNewClientPhone(e.target.value)}
                      style={{
                        width: '100%',
                        minHeight: '44px',
                        padding: '8px 12px',
                        borderRadius: 'var(--r-btn)',
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        color: 'var(--text)',
                        fontSize: '13.5px',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                    Delivery Full Address *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Street, Landmark, Ward, City"
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      padding: '8px 12px',
                      borderRadius: 'var(--r-btn)',
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                      fontSize: '13.5px',
                    }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                      Neighborhood / Area
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Jhamsikhel, Naxal, Baluwatar"
                      value={newNeighborhood}
                      onChange={(e) => setNewNeighborhood(e.target.value)}
                      style={{
                        width: '100%',
                        minHeight: '44px',
                        padding: '8px 12px',
                        borderRadius: 'var(--r-btn)',
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        color: 'var(--text)',
                        fontSize: '13.5px',
                      }}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                        Date
                      </label>
                      <DateField ariaLabel="Delivery date" value={newDate} onChange={setNewDate} style={{ minHeight: 44 }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                        Time
                      </label>
                      <input
                        type="time"
                        value={newTime}
                        onChange={(e) => setNewTime(e.target.value)}
                        style={{
                          width: '100%',
                          minHeight: '44px',
                          padding: '8px 10px',
                          borderRadius: 'var(--r-btn)',
                          background: 'var(--card)',
                          border: '1px solid var(--border)',
                          color: 'var(--text)',
                          fontSize: '13px',
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: '6px' }}>
                    Logistics & Cargo Notes
                  </label>
                  <textarea
                    rows={2}
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="Security check details, floor number, fragile equipment instructions…"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: 'var(--r-btn)',
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                      fontSize: '13px',
                      fontFamily: 'inherit',
                    }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
                  <Button variant="secondary" onClick={() => setNewModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" type="submit" disabled={!!writeRefusal}>
                    Create Dispatch Order
                  </Button>
                </div>
              </form>
            </Modal>
          )}

          {/* Modal: Gate Pass & Delivery Slip (Clean Printable Slip) */}
          {gatePassSlip && (
            <Modal isOpen onClose={() => setGatePassSlip(null)} title={`Gate Pass & Delivery Slip — ${gatePassSlip.id}`}>
              <div
                className="gatepass-print-area"
                style={{
                  background: 'var(--card)',
                  color: 'var(--text)',
                  padding: '24px',
                  borderRadius: 'var(--r-md)',
                  border: '1px solid var(--border)',
                  fontFamily: 'var(--font-id, "Outfit", sans-serif)',
                  fontSize: '13px',
                  lineHeight: 1.6,
                }}
              >
                <div style={{ textAlign: 'center', borderBottom: '2px solid var(--border)', paddingBottom: '14px', marginBottom: '18px' }}>
                  <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--accent2)', fontWeight: 800 }}>
                    Official Dispatch Document
                  </div>
                  <h2 style={{ margin: '4px 0 0', fontSize: '20px', fontWeight: 800, letterSpacing: '-0.02em' }}>BABIN RENTALS OS</h2>
                  <div style={{ fontSize: '12px', color: 'var(--text3)' }}>Kathmandu Film Equipment Hub · Tel: +977 1 4567890</div>
                  <div style={{ marginTop: '8px', fontWeight: 700, fontSize: '15px', color: 'var(--text)' }}>
                    EQUIPMENT GATE PASS & DELIVERY SLIP
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '18px' }}>
                  <div><strong>Dispatch ID:</strong> <span className="identifier">{gatePassSlip.id}</span></div>
                  <div><strong>Gate Pass No:</strong> <span className="identifier">{gatePassSlip.gatePassNo || 'GP-0499'}</span></div>
                  <div><strong>Booking Ref:</strong> <span className="identifier">{gatePassSlip.bookingNo}</span></div>
                  <div><strong>Security Seal:</strong> <span className="identifier">{gatePassSlip.packageSealNo || 'BR-SEAL-889'}</span></div>
                  <div><strong>Client:</strong> {gatePassSlip.clientName}</div>
                  <div><strong>Contact:</strong> {gatePassSlip.clientPhone}</div>
                  <div><strong>Destination:</strong> {gatePassSlip.address}</div>
                  <div><strong>Date / Time:</strong> {gatePassSlip.scheduledDate} · {gatePassSlip.scheduledTime}</div>
                  <div><strong>Carrier / Rider:</strong> {gatePassSlip.driverName || 'Unassigned'}</div>
                  <div><strong>Vehicle Plate:</strong> {gatePassSlip.vehiclePlate || 'N/A'}</div>
                </div>

                {canMoney && gatePassSlip.notes && (
                  <div style={{ border: '1px dashed var(--border)', padding: '10px 12px', borderRadius: 'var(--r-xs)', marginBottom: '20px', background: 'var(--surface2)' }}>
                    <strong>Special Instructions:</strong> {gatePassSlip.notes}
                  </div>
                )}

                <div style={{ marginTop: '36px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, textAlign: 'center' }}>
                  <div>
                    <div style={{ borderBottom: '1px solid var(--border)', height: '36px' }}></div>
                    <div style={{ fontSize: '11px', marginTop: '6px', fontWeight: 600, color: 'var(--text3)' }}>Warehouse Dispatcher</div>
                  </div>
                  <div>
                    <div style={{ borderBottom: '1px solid var(--border)', height: '36px' }}></div>
                    <div style={{ fontSize: '11px', marginTop: '6px', fontWeight: 600, color: 'var(--text3)' }}>Driver / Carrier</div>
                  </div>
                  <div>
                    <div style={{ borderBottom: '1px solid var(--border)', height: '36px' }}></div>
                    <div style={{ fontSize: '11px', marginTop: '6px', fontWeight: 600, color: 'var(--text3)' }}>Receiver on Set</div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
                <Button variant="secondary" onClick={() => setGatePassSlip(null)}>
                  Close
                </Button>
                <Button variant="primary" onClick={() => window.print()}>
                  <Icon name="download" size={15} /> Print Gate Pass ⎙
                </Button>
              </div>
            </Modal>
          )}

          {/* Modal: Send To Rider (T4-08, W49) */}
          {riderModalTarget && (
            <SendToRiderModal
              isOpen={!!riderModalTarget}
              onClose={() => setRiderModalTarget(null)}
              jobId={riderModalTarget.id}
              bookingNo={riderModalTarget.bookingNo}
              clientName={riderModalTarget.clientName}
              destination={riderModalTarget.address}
            />
          )}
        </div>
      </PageBody>
    </PageShell>
  )
}

export default DeliveryWorkspace
