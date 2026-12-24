import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const REPO_ROOT = path.resolve(__dirname, '../../..')

describe('HandoverSheet cash integer paisa guard (GEMINI-RC24-002)', () => {
  it('uses parseMoney from lib/money and rejects invalid/negative cash counted instead of parseFloat', () => {
    const content = fs.readFileSync(path.join(REPO_ROOT, 'src/modules/auth/HandoverSheet.tsx'), 'utf8')
    expect(content).not.toMatch(/\bparseFloat\s*\(/)
    expect(content).toMatch(/import\s*\{[^}]*\bparseMoney\b[^}]*\}\s*from\s*['"][^'"]*money['"]/)
    expect(content).toMatch(/cashPaisa\s*===\s*null\s*\|\|\s*cashPaisa\s*<\s*0/)
  })
})
