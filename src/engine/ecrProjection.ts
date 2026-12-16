import { k, pad } from './address'
import type { Form, Header } from './types'

export type Conv = 'decimal' | 'text' | 'date' | 'boolean' | 'linecode'

export interface ProjectionRule {
  /** Seven-character worksheet indicator, or a RegExp (A-6 pattern). */
  code: string | RegExp
  type: '2' | '3'
  line: string
  col: string
  /** workstation destination key, or header field. */
  to: { key: string } | { header: keyof Header | 'sourceStatus' }
  conv: Conv
  note?: string
}

const r3 = (code: string | RegExp, line: number | string, col: number | string, to: string, conv: Conv, note?: string): ProjectionRule => ({ code, type: '3', line: pad(line), col: pad(col), to: { key: to }, conv, note })
const h3 = (code: string, line: number | string, col: number | string, header: keyof Header | 'sourceStatus', conv: Conv): ProjectionRule => ({ code, type: '3', line: pad(line), col: pad(col), to: { header }, conv })

/** Hospital CMS-2552-10 field projection, spec 2025365 — the analytical fixture table in MCRX_FORMAT_SPEC.md. */
export const PROJECTION_2552_10_2025365: ProjectionRule[] = [
  h3('S000001', 7, 2, 'mac', 'text'),
  h3('S000001', 5, 1, 'sourceStatus', 'text'),
  h3('S200001', 2, 2, 'state', 'text'),
  r3('S200001', 3, 1, k('S-2', 'I', 3, 1), 'text'),
  r3('S200001', 3, 2, k('S-2', 'I', 3, 2), 'text'),
  r3('S200001', 3, 3, k('S-2', 'I', 3, 3), 'text'),
  r3('S200001', 3, 4, k('S-2', 'I', 3, 4), 'text'),
  r3('S200001', 3, 5, k('S-2', 'I', 3, 5), 'date'),
  r3('S200001', 3, 7, k('S-2', 'I', 3, 7), 'text'),
  r3('S200001', 20, 1, k('S-2', 'I', 20, 1), 'date'),
  r3('S200001', 20, 2, k('S-2', 'I', 20, 2), 'date'),
  r3('S300001', 1, 2, k('S-3', 'I', 1, 1), 'decimal', 'beds'),
  r3('S300001', 1, 8, k('S-3', 'I', 1, 2), 'decimal', 'total inpatient days'),
  r3('S300001', 1, 6, k('S-3', 'I', 1, 3), 'decimal', 'Medicare days'),
  r3('S300001', 1, 7, k('S-3', 'I', 1, 4), 'decimal', 'Medicaid days'),
  r3('S300001', 1, 15, k('S-3', 'I', 1, 5), 'decimal', 'discharges'),
  ...[5, 30, 60].flatMap((l) => [
    { code: 'A000000', type: '2' as const, line: pad(l), col: pad(0), to: { key: k('A', '0', l, 1) }, conv: 'text' as Conv, note: 'cost center label' },
    r3('A000000', l, 1, k('A', '0', l, 2), 'decimal', 'salaries'),
    r3('A000000', l, 2, k('A', '0', l, 3), 'decimal', 'other'),
  ]),
  r3(/^A600[0-9A-Z][A-Z]0$/, 1, 0, k('A-6', '0', 1, 4), 'text', 'description'),
  r3(/^A600[0-9A-Z][A-Z]0$/, 1, 7, k('A-6', '0', 1, 1), 'linecode', 'from center (decrease line)'),
  r3(/^A600[0-9A-Z][A-Z]0$/, 1, 3, k('A-6', '0', 1, 2), 'linecode', 'to center (increase line)'),
  r3(/^A600[0-9A-Z][A-Z]0$/, 1, 4, k('A-6', '0', 1, 3), 'decimal', 'increase salary amount'),
  r3('A800000', 33, 0, k('A-8', '0', 1, 3), 'text', 'basis'),
  r3('A800000', 33, 2, k('A-8', '0', 1, 2), 'decimal', 'signed amount'),
  r3('A800000', 33, 4, k('A-8', '0', 1, 1), 'linecode', 'Worksheet A line reference'),
  r3('B100000', 30, 5, k('B-1', '0', 30, 1), 'decimal', 'A&G statistic'),
  r3('B100000', 60, 5, k('B-1', '0', 60, 1), 'decimal', 'A&G statistic'),
  r3('C000001', 60, 6, k('C', 'I', 60, 2), 'decimal', 'gross charges'),
  r3('D00A185', 60, 3, k('D', 'I', 60, 1), 'decimal', 'program charges'),
  r3('E00A18A', 1, 1, k('E', 'A', 1, 1), 'decimal'),
  r3('E00A18A', 64, 1, k('E', 'A', 2, 1), 'decimal'),
  r3('E00A18A', 30, 1, k('E', 'A', 4, 1), 'decimal'),
  r3('E00A18A', 33, 1, k('E', 'A', 7, 1), 'decimal'),
  r3('E00A18A', 18, 1, k('E', 'A', 10, 1), 'decimal'),
  r3('E00A18A', 4, 1, k('E', 'A', 11, 1), 'decimal'),
  r3('E00A18A', '35.01', 1, k('E', 'A', 17, 1), 'decimal'),
  r3('S200001', 24, 1, k('E', 'A', 5, 1), 'decimal', 'eligible Medicaid days (fixture DSH cohort)'),
  r3('E10A181', 1, 2, k('E', 'A', 13, 1), 'decimal', 'interim payments'),
  r3('G000000', 1, 1, k('G', '0', 1, 1), 'decimal'),
  r3('G000000', 31, 1, k('G', '0', 2, 1), 'decimal'),
  r3('G000000', 46, 1, k('G', '0', 3, 1), 'decimal'),
  r3('G200000', 28, 3, k('G-2', '0', 1, 1), 'decimal', 'gross revenue'),
  r3('G300000', 2, 1, k('G-2', '0', 1, 2), 'decimal', 'contractual deductions'),
  r3('G300000', 24, 1, k('G-3', '0', 3, 1), 'decimal', 'other net income'),
]

export const ECR_PROJECTIONS: Record<Form, ProjectionRule[]> = {
  'CMS-2552-10': PROJECTION_2552_10_2025365,
  'CMS-2540-10': [h3('S000001', 4, 1, 'sourceStatus', 'text')],
}

export function matchesProjection(rule: ProjectionRule, code: string, line: string, col: string): boolean {
  return rule.line === line && rule.col === col && (typeof rule.code === 'string' ? rule.code === code : rule.code.test(code))
}
