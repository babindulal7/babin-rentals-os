import { describe,it,expect } from 'vitest'
import { renderEmailHtml, safeHttpsUrl } from '../../supabase/functions/send-email/renderEmailHtml'
const attack='<img src=x onerror=alert(1)>'
const payload={template_id:'pickup_reminder',recipient_email:'staff@example.invalid',recipient_name:attack,subject:attack,data:{booking_no:attack,start_date:attack,end_date:attack,return_date:attack,inspection_summary:attack,description:attack,charge_amount_display:attack,outstanding_display:attack,body_markdown:attack,cta_button_text:attack,statement_url:'javascript:alert(1)',hero_image_url:'data:text/html,bad',cta_button_url:'javascript:alert(1)',unsubscribe_url:'https://example.invalid/<bad>'}}
describe('transactional email rendering safety',()=>{
  it.each(['pickup_reminder','pickup_receipt','return_reminder','late_return','return_receipt','damage_notice','damage_charge','payment_reminder','test_template','offer_campaign','offer_test','unknown'])('escapes stored text in %s',template_id=>{
    const html=renderEmailHtml({...payload,template_id})
    expect(html).not.toContain(attack)
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).not.toContain('href="javascript:')
    expect(html).not.toContain('src="data:')
  })
  it.each(['javascript:alert(1)','data:text/html,bad','http://example.invalid','https://user:pass@example.invalid','https://example.invalid/<bad>','https://example.invalid/\nX-Test:bad','https://example.invalid/"bad"','//example.invalid','not-a-url'])('rejects unsafe URL %s',value=>expect(safeHttpsUrl(value)).toBeNull())
  it('preserves legitimate HTTPS query parameters and escapes HTML attributes',()=>{
    const url='https://app.babinrentals.com/statement?a=1&b=2'
    expect(safeHttpsUrl(url)).toBe(url)
    const html=renderEmailHtml({...payload,template_id:'payment_reminder',data:{...payload.data,statement_url:url}})
    expect(html).toContain('href="https://app.babinrentals.com/statement?a=1&amp;b=2"')
  })
})
