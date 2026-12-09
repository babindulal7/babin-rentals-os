import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Toolbar } from '../PageShell'
import { ModuleSubHeader } from '../module-shell/ModuleSubHeader'
import { Card } from '../Card'

describe('optional work surface furniture', () => {
  it('does not reserve a toolbar or subheader for absent/false content', () => {
    expect(renderToStaticMarkup(<Toolbar>{false}</Toolbar>)).toBe('')
    expect(renderToStaticMarkup(<ModuleSubHeader />)).toBe('')
  })
  it('retains a real zero counter and an actions-only toolbar', () => {
    expect(renderToStaticMarkup(<ModuleSubHeader counter={0} />)).toContain('0')
    expect(renderToStaticMarkup(<Toolbar actions={<button>Export</button>} />)).toContain('Export')
  })
  it('omits empty header zones while retaining zero counters and action labels', () => {
    const counterOnly = renderToStaticMarkup(<ModuleSubHeader counter={0} />)
    expect(counterOnly).toContain('module-sub-header__counter')
    expect(counterOnly).not.toContain('module-sub-header__right')
    const actionOnly = renderToStaticMarkup(<ModuleSubHeader primaryAction={{ label: 'New rental', onClick: () => {} }} />)
    expect(actionOnly).toContain('New rental')
    expect(actionOnly).not.toContain('module-sub-header__left')
    expect(actionOnly).not.toContain('module-sub-header__counter')
  })
  it('omits empty action groups without losing a legitimate zero-valued slot', () => {
    for (const actions of [[], [null, false], false, null, undefined]) {
      const html = renderToStaticMarkup(<Toolbar actions={actions}><button>Filter</button></Toolbar>)
      expect(html).toContain('Filter')
      expect(html).not.toContain('page-toolbar__actions')
    }
    const zero = renderToStaticMarkup(<Toolbar actions={0} />)
    expect(zero).toContain('class="page-toolbar__actions">0</div>')
  })
  it('leaves surface border and elevation to CSS while retaining semantic status and overrides', () => {
    const plain=renderToStaticMarkup(<Card title="Equipment">Details</Card>)
    expect(plain).not.toContain('box-shadow:')
    expect(plain).not.toContain('border:')
    const status=renderToStaticMarkup(<Card statusColor="var(--danger-text)" style={{maxWidth:'40rem'}}>Attention</Card>)
    expect(status).toContain('border-left:3px solid var(--danger-text)')
    expect(status).toContain('max-width:40rem')
  })
})
