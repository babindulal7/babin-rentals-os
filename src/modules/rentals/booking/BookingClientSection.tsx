import type { RefObject, MutableRefObject } from 'react'
import type { NavigateFunction } from 'react-router-dom'
import Icon from '../../../components/ui/Icon'
import { Input, Select } from '../../../components/ui'
import { Field, Section, AddClientButton, inputStyle } from './BookingFormWidgets'
import { ClientCombobox } from './ClientCombobox'
import { ClientHealthEye } from './ClientHealthChip'
import { IntelCard } from '../../../components/ui/IntelCard'
import { clientGlance, clientDetailGroups } from '../../../data/clientIntel'
import { PROJECT_TYPES, validateProjectType } from '../../../lib/projectTypes'
import { formatMoney } from '../../../lib/money'
import type { ClientRecord } from '../../../lib/queries/clients'
import { clientHealthForDisplay, type ClientHealthVerdict } from './clientHealth'
import type { GateContext } from '../../../lib/fieldGating'
import type { AuthUser } from '../../../lib/auth'
import type { ClientActiveMembership } from '../../../lib/queries/membership'

export interface BookingClientSectionProps {
  open: boolean
  onToggle: () => void
  client: ClientRecord | undefined
  clientPool: readonly ClientRecord[]
  selectedClientId: string | null
  clientFieldTouched: boolean
  setClientFieldTouched: (touched: boolean) => void
  addClientOpen: boolean
  selectClient: (c: ClientRecord) => void
  openAddClient: () => void
  quickViewOpen: boolean
  setQuickViewOpen: (fn: (o: boolean) => boolean) => void
  health: ClientHealthVerdict | null
  days: number
  dayWord: string
  canClientBalance: boolean
  canBookingMoney: boolean
  gctx: GateContext
  user: AuthUser | null
  onOpenHistory: () => void
  suppressClientListOnFocus: MutableRefObject<boolean>
  clientFieldRef: RefObject<HTMLDivElement | null>
  navigate: NavigateFunction
  isPhone: boolean
  project: string
  setProject: (p: string) => void
  shootLocation?: string
  setShootLocation?: (loc: string) => void
  recentProjectNames?: string[]
  recentShootLocations?: string[]
  kind: string
  setKind: (k: string) => void
  kindOther: string
  setKindOther: (o: string) => void
  govId: string
  setGovId: (id: string) => void
  clientMembership?: ClientActiveMembership | null | undefined
  title?: string
}

export function BookingClientSection({
  open,
  onToggle,
  client,
  clientMembership,
  clientPool,
  selectedClientId,
  clientFieldTouched,
  setClientFieldTouched,
  addClientOpen,
  selectClient,
  openAddClient,
  quickViewOpen,
  setQuickViewOpen,
  health,
  days,
  dayWord,
  canClientBalance,
  canBookingMoney,
  gctx,
  user,
  onOpenHistory,
  suppressClientListOnFocus,
  clientFieldRef,
  navigate,
  isPhone,
  project,
  setProject,
  shootLocation = '',
  setShootLocation,
  recentProjectNames = [],
  recentShootLocations = [],
  kind,
  setKind,
  kindOther,
  setKindOther,
  title = 'Client & Schedule',
}: BookingClientSectionProps) {
  const displayHealth = health ? clientHealthForDisplay(health, canClientBalance) : null
  return (
    <Section
      id="section-0"
      collapsible={false}
      title={title}
      badge={
        client ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '2px 8px',
              borderRadius: 'var(--r-badge)',
              background: 'var(--st-success-bg)',
              color: 'var(--st-success-fg)',
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            <Icon name="check" size={11} /> {client.name}
          </span>
        ) : null
      }
      open={open}
      onToggle={onToggle}
      summary={client ? `${client.name} · ${days} ${dayWord}` : 'No client selected'}
    >
      {/* User accepted required-field clarity, 7 Oct: match confirmation gates. */}
      <Field label="Client *" labelId="new-rental-client-label">
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-sm)', flexWrap: 'wrap' }}>
          <div
            ref={clientFieldRef as RefObject<HTMLDivElement>}
            role="group"
            aria-labelledby="new-rental-client-label"
            onBlur={(e) => {
              if (addClientOpen) return
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setClientFieldTouched(true)
            }}
            style={{ flex: '1 1 260px', minWidth: 0 }}
          >
            <ClientCombobox
              clients={clientPool}
              selectedClientId={selectedClientId}
              onSelect={selectClient}
              onCreateNew={openAddClient}
              onViewAll={() => navigate('/clients')}
              inputStyle={inputStyle}
              labelledBy="new-rental-client-label"
              required
              showOutstanding={canClientBalance}
              suppressNextFocusOpen={suppressClientListOnFocus}
              // User ruling, 7 Oct: history is an icon inside client search.
              inputAction={client ? (
                <button
                  type="button"
                  className="press"
                  aria-label="Client History"
                  title="Client History"
                  onClick={onOpenHistory}
                  style={{ width: 44, minHeight: 44, display: 'grid', placeItems: 'center', padding: 0, border: 'none', borderRadius: 'var(--r-btn)', background: 'transparent', color: 'var(--text2)', cursor: 'pointer' }}
                >
                  <Icon name="activity" size={18} />
                </button>
              ) : undefined}
              {...(client || !clientFieldTouched
                ? {}
                : { error: 'Select a client before confirming this booking.' })}
              trailing={
                !client ? (
                  <AddClientButton onClick={openAddClient} />
                ) : undefined
              }
            />
            {client && <div className="new-rental-client-insights">
              {displayHealth && <ClientHealthEye
                verdict={displayHealth}
                clientName={client.name}
                open={quickViewOpen}
                controls="new-rental-client-quick-view"
                onClick={() => setQuickViewOpen((o) => !o)}
              />}
              {canBookingMoney && clientMembership && (
                <span
                  data-testid="client-membership-badge"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 8px',
                    borderRadius: 'var(--r-badge)',
                    background: 'var(--card2)',
                    border: '1px solid var(--border)',
                    color: 'var(--text)',
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  <Icon name="card" size={12} /> {clientMembership.level}
                </span>
              )}
              {canBookingMoney && clientMembership?.perks?.some((p) => p.toLowerCase().includes('priority booking')) && (
                <span
                  data-testid="priority-booking-badge"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 8px',
                    borderRadius: 'var(--r-badge)',
                    background: 'var(--st-primary-bg, #eff6ff)',
                    border: '1px solid var(--st-primary-border, #bfdbfe)',
                    color: 'var(--st-primary-fg, #1d4ed8)',
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  <Icon name="zap" size={12} /> Priority Booking
                </span>
              )}
            {client.dbId && (
                <IntelCard
                  glance={clientGlance(client, gctx)}
                  detail={clientDetailGroups(client, gctx)}
                  detailTitle={client.name}
                  entityType="client"
                  entityId={client.dbId}
                  context="new-rental"
                  gateContext={gctx}
                  actionContext={user ? { userId: user.id, role: user.role } : null}
                >
                  <span className="identifier" style={{ color: 'var(--link)', fontWeight: 600 }}>Client details</span>
                </IntelCard>
            )}
            </div>}
          </div>
        </div>

        {client && (client.isBlocked || client.onStop || (canClientBalance && client.outstandingPaisa > 0) || displayHealth?.level === 'attention') && (
          <div
            role="alert"
            data-testid="client-credit-warning"
            style={{
              marginTop: 10,
              padding: '10px 14px',
              borderRadius: 'var(--radius-md, 8px)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              background: (client.isBlocked || client.onStop) ? 'var(--danger-bg, #fef2f2)' : 'var(--warning-bg, #fffbeb)',
              border: `1px solid ${(client.isBlocked || client.onStop) ? 'var(--danger-border, #fca5a5)' : 'var(--warning-border, #fcd34d)'}`,
              color: (client.isBlocked || client.onStop) ? 'var(--danger-text, #991b1b)' : 'var(--warning-text, #92400e)',
              fontSize: 13,
              lineHeight: 1.4,
            }}
          >
            <Icon
              name={(client.isBlocked || client.onStop) ? 'alert_circle' : 'alert_triangle'}
              size={18}
              style={{ flexShrink: 0, marginTop: 1 }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600 }}>
                {(client.isBlocked || client.onStop) ? 'Client Account Blocked' : 'Client Credit Warning'}
              </div>
              <div>
                {(client.isBlocked || client.onStop)
                  ? (canClientBalance ? (client.blockReason || client.onStop?.reason || 'This client is currently blocked from equipment rentals. Quotation and booking confirmation cannot proceed without manager override.') : 'Client account is blocked. Ask the booking desk for details.')
                  : (displayHealth?.reasons.map((r) => r.text).join(' · ') || (canClientBalance ? `Client has outstanding balance of ${formatMoney(client.outstandingPaisa)}.` : 'Account details are restricted. Ask the booking desk.'))}
              </div>
            </div>
          </div>
        )}
      </Field>

      <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : 'repeat(2, minmax(0,1fr))', gap: 11, marginTop: 11 }}>
        <Field label="Project" error={project.length > 120 ? 'Max 120 characters' : undefined}>
          <Input
            value={project}
            maxLength={120}
            aria-label="Project / production name"
            placeholder="Project / production name (e.g. Kathmandu Diaries — music video)"
            onChange={(e) => setProject(e.target.value)}
            style={inputStyle}
          />
          {recentProjectNames && recentProjectNames.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }} aria-label="Recent project names">
              <span style={{ fontSize: 11, color: 'var(--text3)', alignSelf: 'center' }}>Recent:</span>
              {recentProjectNames.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setProject(name)}
                  style={{
                    background: project === name ? 'var(--primary-subtle, #e0e7ff)' : 'var(--surface-sunken, #f3f4f6)',
                    border: `1px solid ${project === name ? 'var(--primary, #4f46e5)' : 'var(--border, #e5e7eb)'}`,
                    color: project === name ? 'var(--primary, #4f46e5)' : 'var(--text2, #374151)',
                    borderRadius: 12,
                    padding: '2px 8px',
                    fontSize: 11,
                    cursor: 'pointer',
                    maxWidth: 160,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={name}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </Field>

        <Field label="Shoot Location" error={shootLocation && shootLocation.length > 120 ? 'Max 120 characters' : undefined}>
          <Input
            value={shootLocation}
            maxLength={120}
            placeholder="e.g. Pokhara, Phewa lake"
            onChange={(e) => setShootLocation?.(e.target.value)}
            style={inputStyle}
          />
          {recentShootLocations && recentShootLocations.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }} aria-label="Recent shoot locations">
              <span style={{ fontSize: 11, color: 'var(--text3)', alignSelf: 'center' }}>Recent:</span>
              {recentShootLocations.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setShootLocation?.(loc)}
                  style={{
                    background: shootLocation === loc ? 'var(--primary-subtle, #e0e7ff)' : 'var(--surface-sunken, #f3f4f6)',
                    border: `1px solid ${shootLocation === loc ? 'var(--primary, #4f46e5)' : 'var(--border, #e5e7eb)'}`,
                    color: shootLocation === loc ? 'var(--primary, #4f46e5)' : 'var(--text2, #374151)',
                    borderRadius: 12,
                    padding: '2px 8px',
                    fontSize: 11,
                    cursor: 'pointer',
                    maxWidth: 160,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={loc}
                >
                  {loc}
                </button>
              ))}
            </div>
          )}
        </Field>

        <Field
          label="Project Type *"
          error={
            kind.trim() !== ''
              ? (validateProjectType(kind, kindOther).message ?? undefined)
              : undefined
          }
        >
          <Select
            aria-label="Project type"
            required
            value={kind}
            placeholder="Select project type"
            options={PROJECT_TYPES.map((t) => ({ value: t, label: t }))}
            onChange={(e) => {
              const next = e.target.value
              setKind(next)
              if (next !== 'Other') setKindOther('')
            }}
            style={inputStyle}
          />
        </Field>
        {kind === 'Other' && (
          <div style={{ gridColumn: isPhone ? 'auto' : '1 / -1' }}>
            <Field label="Specify Project Type *">
              <Input
                value={kindOther}
                aria-required="true"
                onChange={(e) => setKindOther(e.target.value)}
                placeholder="e.g. Live Theatre Production"
                style={inputStyle}
              />
            </Field>
          </div>
        )}
      </div>
    </Section>
  )
}
