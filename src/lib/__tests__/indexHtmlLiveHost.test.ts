import { describe, expect, it } from 'vitest'
// `?raw` import, as in cspNoInlineScript.test.ts: this project ships no @types/node.
import indexHtml from '../../../index.html?raw'

/**
 * RC-17 F-RC17-12: the entry page must not dns-prefetch or preconnect to the live
 * Supabase project on every build. The pattern also matches the protocol-relative
 * form (`//host`), because the dns-prefetch hint is written that way.
 */
describe('index.html does not reach the live Supabase host', () => {
  it('has no dns-prefetch or preconnect to a supabase.co project', () => {
    expect(indexHtml.match(/(?:https?:)?\/\/[a-z0-9]+\.supabase\.co/gi)).toBeNull()
  })
})
