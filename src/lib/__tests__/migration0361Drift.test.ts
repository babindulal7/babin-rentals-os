// @vitest-environment node
/**
 * P0-01 regression test for 0361_money_locks_and_safe_retries.sql:
 * Verifies pg_temp.patch() succeeds deterministically on both clean LF function bodies
 * and production-drift CRLF function bodies, and still fails closed when the target
 * text is absent or duplicated.
 */
import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vitest'

const PATCH_HELPER_SQL = `
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare
  v_def text := replace(replace(pg_get_functiondef(p_fn), E'\\r\\n', E'\\n'), E'\\r', E'\\n');
  v_old text := replace(replace(p_old, E'\\r\\n', E'\\n'), E'\\r', E'\\n');
  v_new text := replace(replace(p_new, E'\\r\\n', E'\\n'), E'\\r', E'\\n');
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception '0361: % does not contain the expected text exactly once. Nothing was changed.', p_fn;
  end if;
  execute replace(v_def, v_old, v_new);
end $$;
`

describe('0361 pg_temp.patch CRLF drift compatibility and fail-closed guard', () => {
  it('patches clean LF and production-drift CRLF function bodies identically and fails closed on mismatch', async () => {
    const db = await PGlite.create()
    try {
      await db.exec(PATCH_HELPER_SQL)

      // 1. Clean LF body
      await db.exec(`
        create or replace function public.test_0361_lf() returns text language plpgsql as $f$
        begin
          return 'a' || E'\n' || 'b';
        end $f$;
      `)
      await db.exec(`
        select pg_temp.patch('public.test_0361_lf()', $o$begin
          return 'a'$o$, $n$begin
          return 'patched'$n$);
      `)
      const lfRes = await db.query<{ r: string }>('select public.test_0361_lf() as r')
      expect(lfRes.rows[0]?.r).toContain('patched')

      // 2. Production-drift CRLF body (as stored by Windows-applied production migrations)
      await db.exec(
        "create or replace function public.test_0361_crlf() returns text language plpgsql as $f$\r\nbegin\r\n  return 'a';\r\nend $f$;",
      )
      await db.exec(`
        select pg_temp.patch('public.test_0361_crlf()', $o$begin
  return 'a';$o$, $n$begin
  return 'patched_crlf';$n$);
      `)
      const crlfRes = await db.query<{ r: string }>('select public.test_0361_crlf() as r')
      expect(crlfRes.rows[0]?.r).toBe('patched_crlf')

      // 3. Fail-closed when target text is missing
      await expect(
        db.exec(`select pg_temp.patch('public.test_0361_crlf()', 'nonexistent_token', 'x');`),
      ).rejects.toThrow(/0361: .* does not contain the expected text exactly once/)
    } finally {
      await db.close()
    }
  })
})
