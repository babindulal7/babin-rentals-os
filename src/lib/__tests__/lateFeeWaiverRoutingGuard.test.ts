import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const REPO_ROOT = path.resolve(__dirname, '../../..')

const UI_WAIVER_CONSUMERS = [
  'src/modules/rentals/LateFeePanel.tsx',
  'src/modules/rentals/modals/ReturnSettlementModal.tsx',
]

describe('late-fee waiver approval routing guard (GEMINI-RC24-001)', () => {
  for (const relPath of UI_WAIVER_CONSUMERS) {
    it(`${relPath} uses routing-aware canApproveLateFeeWaiver from lateFee.ts`, () => {
      const content = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8')
      expect(content).not.toMatch(/import\s*\{[^}]*\bcanApproveLateFeeWaiver\b[^}]*\}\s*from\s*['"][^'"]*rbac['"]/)
      expect(content).toMatch(/import\s*\{[^}]*\bcanApproveLateFeeWaiver\b[^}]*\}\s*from\s*['"][^'"]*lateFee['"]/)
      expect(content).toMatch(/readManagerApprovalRouting\s*\(/)
      expect(content).toMatch(/canApproveLateFeeWaiver\(\s*user\.role\s*,\s*readManagerApprovalRouting\(\)\s*\)/)
    })
  }
})
