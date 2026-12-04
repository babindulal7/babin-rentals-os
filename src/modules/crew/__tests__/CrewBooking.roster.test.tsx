// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RosterCard } from '../CrewBooking'
import { rupees } from '../../../lib/money'
import { canViewMoneyField, gateContext } from '../../../lib/fieldGating'
import type { CrewMember } from '../../../lib/queries/crew'
import type { SystemRole } from '../../../types/database'

const member: CrewMember = {
  id: 'synthetic-crew', name: 'Disposable Crew', role: 'Gaffer',
  phone: '', state: 'Available', dayRatePaisa: rupees(12345),
}

describe('Crew phone roster compact metadata', () => {
  it('labels the authorized rate on the same wrapping metadata row', () => {
    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(<RosterCard member={member} showRate />)
    const rate = host.querySelector('[data-crew-day-rate]')
    expect(rate?.textContent).toContain('Rs 12,345')
    expect(rate?.parentElement?.textContent).toContain(member.role)
    expect(rate?.parentElement?.style.flexWrap).toBe('wrap')
  })

  it.each<SystemRole>(['Coordinator', 'Warehouse', 'Technician', 'Driver', 'Client'])('never renders a rate for the currently restricted %s seat', role => {
    const showRate = canViewMoneyField(gateContext(role), 'asset-finance')
    expect(showRate).toBe(false)
    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(<RosterCard member={member} showRate={showRate} />)
    expect(host.querySelector('[data-crew-day-rate]')).toBeNull()
    expect(host.textContent).not.toContain('12,345')
    expect(host.textContent).toContain(member.role)
    expect(host.textContent).toContain(member.state)
    expect(host.querySelector('article')?.children.length).toBe(1)
  })
})
