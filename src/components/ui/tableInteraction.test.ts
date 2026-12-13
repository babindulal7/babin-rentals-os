// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { isNestedTableControl } from './tableInteraction'

describe('shared table row activation', () => {
  it('does not open a row when a nested control or its descendant is clicked', () => {
    const table = document.createElement('table')
    table.innerHTML = '<tbody><tr><td><label><input type="checkbox"><span>select</span></label><button><span>menu</span></button><a href="/rentals">link</a><div role="switch">toggle</div><details><summary>details</summary></details><span contenteditable="true">edit</span><span class="plain">record</span></td></tr></tbody>'
    const row = table.querySelector('tr')!
    for (const selector of ['label','label span','input','button span','a','[role="switch"]','summary','[contenteditable]']) {
      expect(isNestedTableControl(row.querySelector(selector), row)).toBe(true)
    }
    expect(isNestedTableControl(row.querySelector('.plain'), row)).toBe(false)
    expect(isNestedTableControl(row, row)).toBe(false)
    expect(isNestedTableControl(null, row)).toBe(false)
    expect(isNestedTableControl(document.createElement('button'), row)).toBe(false)
  })
})
