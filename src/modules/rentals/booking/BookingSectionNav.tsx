import { useEffect, useState, type ReactNode } from 'react'
import Icon from '../../../components/ui/Icon'

export const BOOKING_SECTIONS = [
  { id: 'section-0', label: 'Client & dates', icon: 'user' },
  { id: 'section-2', label: 'Equipment', icon: 'box' },
  { id: 'section-3', label: 'Crew & delivery', icon: 'truck' },
  { id: 'section-5', label: 'Pricing', icon: 'receipt' },
  { id: 'rail-booking-summary', label: 'Review', icon: 'checklist' },
] as const

/** Creation, saved records and editing share section names and destinations. */
export function BookingSectionNav({ canViewMoney, onJump, status }: {
  canViewMoney: boolean
  onJump: (id: string) => void
  status?: ReactNode
}) {
  const [active, setActive] = useState<string>('section-0')
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
      if (visible) setActive(visible.target.id === 'section-1' ? 'section-0' : visible.target.id === 'section-4' ? 'section-3' : visible.target.id)
    }, { rootMargin: '-10% 0px -45% 0px', threshold: [0.1, 0.25, 0.5] })
    for (const id of [...BOOKING_SECTIONS.map(section => section.id), 'section-1', 'section-4']) {
      const element = document.getElementById(id)
      if (element) observer.observe(element)
    }
    return () => observer.disconnect()
  }, [canViewMoney])

  return <nav className="new-rental-jumpbar" aria-label="Rental sections">
    {BOOKING_SECTIONS.filter(section => canViewMoney || section.id !== 'section-5').map(section => (
      <button key={section.id} type="button" data-active={active === section.id}
        aria-current={active === section.id ? 'location' : undefined}
        onClick={() => { setActive(section.id); onJump(section.id) }}>
        <Icon name={section.icon} size={17} />{section.label}
      </button>
    ))}
    {status && <span className="new-rental-jumpbar__meta" role="status">{status}</span>}
  </nav>
}
