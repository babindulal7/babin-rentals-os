// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { DriverHandoverModal } from '../DriverHandoverModal'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const mockEnqueueMutation = vi.fn().mockResolvedValue(true)
const handover = vi.hoisted(() => vi.fn())
const upload = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/evidenceStorage', () => ({ uploadEvidencePhoto: upload }))
vi.mock('../../../actions/rentals/index', () => ({ handoverRental: handover }))
vi.mock('../../../lib/offlineQueue', () => ({
  enqueueMutation: (...args: unknown[]) => mockEnqueueMutation(...args),
}))

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({
    user: { id: 'usr-driver-1', name: 'Ramesh Thapa', role: 'Driver' },
    loading: false,
  }),
}))

describe('DriverHandoverModal (Pillar 2)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    mockEnqueueMutation.mockClear()
    handover.mockReset()
    upload.mockReset().mockResolvedValue({ id: 'sig-file' })
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('renders driver handover header, client name, and zero monetary figures (Law 6, Law 17)', () => {
    act(() => {
      root.render(
        <DriverHandoverModal
          isOpen={true}
          onClose={vi.fn()}
          bookingNo="B-902"
          bookingId="id-b-902"
          clientName="Suman Shakya"
          deliveryAddress="Boudha Stupa Gate 2"
          itemCount={5}
        />,
      )
    })

    const bodyText = document.body.textContent || ''
    // Header & details
    expect(bodyText).toContain('Driver Field Delivery Handover')
    expect(bodyText).toContain('Booking #B-902')
    expect(bodyText).toContain('5 items')
    expect(bodyText).toContain('Boudha Stupa Gate 2')

    // Law 17: Client, never customer
    expect(bodyText.toLowerCase()).toContain('client')
    expect(bodyText.toLowerCase()).not.toContain('customer')

    // Law 6: Zero money or currency figures on floor/driver views
    expect(bodyText).not.toMatch(/Rs\.?\s*\d+/i)
    expect(bodyText).not.toMatch(/NPR/i)
  })

  it('displays network status indicator and GPS stamp controls', () => {
    act(() => {
      root.render(
        <DriverHandoverModal
          isOpen={true}
          onClose={vi.fn()}
          bookingNo="B-902"
          bookingId="id-b-902"
          clientName="Suman Shakya"
          itemCount={2}
        />,
      )
    })

    const bodyText = document.body.textContent || ''
    expect(bodyText).toMatch(/Online|Offline/i)
    expect(bodyText).toContain('GPS Delivery Stamp')
    expect(bodyText).toContain('Tag GPS Location')
  })

  it('shows validation error when confirming without signature', async () => {
    act(() => {
      root.render(
        <DriverHandoverModal
          isOpen={true}
          onClose={vi.fn()}
          bookingNo="B-902"
          bookingId="id-b-902"
          clientName="Suman Shakya"
          itemCount={2}
        />,
      )
    })

    const confirmButton = Array.from(document.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Confirm Delivery Handover'),
    )
    expect(confirmButton).toBeDefined()

    await act(async () => {
      confirmButton?.click()
    })

    const bodyText = document.body.textContent || ''
    expect(bodyText).toContain('Client signature is required for delivery handover.')
  })

  it('refuses offline handover and never queues custody or signals success', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const onClose = vi.fn(), onSuccess = vi.fn()
    act(() => root.render(<DriverHandoverModal isOpen onClose={onClose} onSuccess={onSuccess}
      bookingNo="B-902" bookingId="id-b-902" clientName="Suman Shakya" itemCount={2} />))
    const button = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('Reconnect to Confirm'))!
    expect(button.disabled).toBe(true)
    await act(async () => button.click())
    expect(document.body.textContent).toContain('Offline — connection required for handover')
    expect(mockEnqueueMutation).not.toHaveBeenCalled()
    expect(handover).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
  })

  const signAndConfirm = async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), scale: vi.fn(),
    } as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb) {
      cb(new Blob(['drawn'], { type: 'image/png' }))
    })
    act(() => root.render(<DriverHandoverModal isOpen onClose={vi.fn()} bookingNo="B-902" bookingId="id-b-902" clientName="Suman Shakya" itemCount={2} />))
    const canvas = document.querySelector('canvas')!
    act(() => {
      canvas.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 2, clientY: 2 }))
      canvas.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 5, clientY: 5 }))
      canvas.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    })
    const button = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('Confirm Delivery Handover'))!
    await act(async () => button.click())
    await vi.waitFor(() => expect(upload).toHaveBeenCalled())
    await act(async () => {})
  }

  it('saves the drawn signature image and hands its file to the handover', async () => {
    handover.mockResolvedValue({})
    await signAndConfirm()
    await vi.waitFor(() => expect(handover).toHaveBeenCalled())
    expect(upload.mock.calls[0]?.[0]).toMatchObject({ category: 'Client Documents', userId: 'usr-driver-1', reference: { bookingId: 'id-b-902', operationStage: 'Delivery' } })
    expect(upload.mock.calls[0]?.[0].file.size).toBeGreaterThan(0)
    expect(handover.mock.calls[0]?.[0].signatures[0].evidenceFileId).toBe('sig-file')
  })

  it('records no handover when the signature image cannot be saved', async () => {
    upload.mockRejectedValue(new Error('storage unavailable'))
    await signAndConfirm()
    expect(handover).not.toHaveBeenCalled()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('storage unavailable')
  })

  it('keeps the signed form open after an unconfirmed online result and reuses its retry key', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), scale: vi.fn(),
    } as never)
    handover.mockRejectedValue(new Error('Network response lost'))
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb) {
      cb(new Blob(['drawn'], { type: 'image/png' }))
    })
    const onClose = vi.fn(), onSuccess = vi.fn()
    act(() => root.render(<DriverHandoverModal isOpen onClose={onClose} onSuccess={onSuccess}
      bookingNo="B-902" bookingId="id-b-902" clientName="Suman Shakya" itemCount={2} />))
    const canvas = document.querySelector('canvas')!
    act(() => {
      canvas.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 2, clientY: 2 }))
      canvas.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 5, clientY: 5 }))
      canvas.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    })
    const button = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('Confirm Delivery Handover'))!
    await act(async () => button.click())
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('Handover could not be confirmed')
    expect(document.querySelector('input')?.value).toBe('Suman Shakya')
    await act(async () => button.click())
    expect(handover).toHaveBeenCalledTimes(2)
    expect(handover.mock.calls[0]?.[0].clientUuid).toBe(handover.mock.calls[1]?.[0].clientUuid)
    expect(mockEnqueueMutation).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
  })
})
