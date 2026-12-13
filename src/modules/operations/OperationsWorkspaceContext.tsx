import { createContext, lazy, Suspense, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import type { BookingStatus, JobName } from '../../lib/workflow'
import { entryStepFor } from '../../lib/operationsShell'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'

// Stage 2.5 (T1-14): the shell opens only when a booking is picked, so load it
// then. A static import put every rentals action menu and the PDF and QR code
// on the first load of every page.
const OperationsShell = lazy(() => import('./OperationsShell'))

interface OpenWorkspace { bookingNo: string; bookingStatus: BookingStatus; job: JobName }
interface OperationsWorkspaceValue {
  openOperations: (bookingNo: string, bookingStatus: BookingStatus, job?: JobName) => void
  closeOperations: () => void
}
const OperationsWorkspaceContext = createContext<OperationsWorkspaceValue | null>(null)

export function OperationsWorkspaceProvider({ children }: { children: ReactNode }) {
  const [workspace, setWorkspace] = useState<OpenWorkspace | null>(null)
  const active = useRef(workspace)
  // Active selection follows the shell, but its initial entry prop stays stable.
  const [entryRevision, setEntryRevision] = useState(0)
  const dirty = useRef(false)
  const busy = useRef(false)
  const discard = useRef<(() => void) | null>(null)
  const [pending, setPending] = useState<{ target: OpenWorkspace | null } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const replace = useCallback((target: OpenWorkspace | null) => {
    dirty.current = false
    setNotice(null)
    active.current = target
    if (target) setEntryRevision(revision => revision + 1)
    setWorkspace(target)
  }, [])
  const request = useCallback((target: OpenWorkspace | null) => {
    if (busy.current) { setNotice('An operation is being saved. Wait for its result before changing bookings.'); return }
    if (dirty.current) setPending({ target })
    else replace(target)
  }, [replace])
  const closeOperations = useCallback(() => request(null), [request])
  const openOperations = useCallback((bookingNo: string, bookingStatus: BookingStatus, selected?: JobName) => {
    const job = selected ?? entryStepFor(bookingStatus) ?? 'Pack'
    if (active.current?.bookingNo === bookingNo && active.current.job === job) return
    request({ bookingNo, bookingStatus, job })
  }, [request])
  const reportDirty = useCallback((value: boolean) => { dirty.current = value }, [])
  const reportBusy = useCallback((value: boolean) => { busy.current = value; if (!value) setNotice(null) }, [])
  const registerDiscard = useCallback((value: (() => void) | null) => { discard.current = value }, [])
  const handleJobChange = useCallback((nextJob: JobName) => {
    if (active.current) active.current = { ...active.current, job: nextJob }
  }, [])
  const value = useMemo(() => ({ openOperations, closeOperations }), [closeOperations, openOperations])
  return <OperationsWorkspaceContext.Provider value={value}>
    {children}
    {notice && <p role="status">{notice}</p>}
    {workspace && <Suspense fallback={null}><OperationsShell key={`${workspace.bookingNo}:${entryRevision}`} isOpen bookingNo={workspace.bookingNo} bookingStatus={workspace.bookingStatus} initialJob={workspace.job} onDirtyChange={reportDirty} onBusyChange={reportBusy} onRegisterDiscard={registerDiscard} onJobChange={handleJobChange} onClose={() => replace(null)} /></Suspense>}
    <ConfirmDialog isOpen={pending !== null} title="Discard unsaved operations work?" description={pending?.target ? `Discard the current marks and open ${pending.target.bookingNo}?` : 'Discard the current unsaved operations work and close?'} cancelLabel="Keep editing" confirmLabel="Discard changes" variant="danger" onClose={() => setPending(null)} onConfirm={() => { if (busy.current) return; const target = pending?.target ?? null; discard.current?.(); setPending(null); replace(target) }} />
  </OperationsWorkspaceContext.Provider>
}

const NOOP_OPERATIONS: OperationsWorkspaceValue = {
  openOperations: () => {},
  closeOperations: () => {},
}

export function useOperationsWorkspace(): OperationsWorkspaceValue {
  const value = useContext(OperationsWorkspaceContext)
  return value ?? NOOP_OPERATIONS
}
