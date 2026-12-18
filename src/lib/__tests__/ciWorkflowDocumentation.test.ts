import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Protect the owner-approved CI-on policy in agent and roadmap instructions.
// R-1218.2 (18 Dec 2026) replaced the per-PR exact-head gate of R-9.9 with one `Standard CI` job on
// pushes to main; CI is still ON. Historical discussions about CI-off or about the R-9.9 gate remain
// acceptable when clearly dated and marked superseded.
const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')

describe('CI policy and runner documentation', () => {
  it('tells agents CI is one Standard CI job on main, run locally first, and never that CI is off', () => {
    const agents = read('AGENTS.md')
    expect(agents).toContain('CI is one `Standard CI` job on pushes to `main`')
    expect(agents).toContain('R-1218.2')
    expect(agents).toContain('npm run gates')
    expect(agents).toContain('manual dispatch')
    expect(agents).not.toContain('(CI is off)')
  })

  it('tells CLAUDE.md readers how CI runs and that deployment stays a separate approval', () => {
    const claude = read('CLAUDE.md')
    expect(claude).toContain('CI is one `Standard CI` job on pushes to `main`')
    expect(claude).toContain('R-1218.2')
    expect(claude).toContain('manual dispatch')
    expect(claude).toContain('Deployment, live data changes and migrations on live stay Babin')
  })

  it('documents the superseding 18 Dec ruling without discarding historical context', () => {
    const plan = read('PLAN.md')
    const actions = read('docs/plans/BABIN_ACTIONS.md')
    expect(plan).toContain('Current policy (owner ruling of 18 Dec 2026, R-1218.2')
    expect(plan).toContain('Superseded 9 Nov position (R-9.9)')
    expect(plan).toContain('CI on as merge gate')
    expect(actions).toContain('CI stays on as a merge gate')
    expect(actions).toContain('Do not disable the workflow')
  })
})
