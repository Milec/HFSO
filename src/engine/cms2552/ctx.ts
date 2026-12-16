// Shared calculation context for the CMS-2552-10 worksheet modules (src/engine/cms2552/*).
// Every module reads live values through `read` (computed value if already derived this pass, else the filed/raw
// value) and writes through `put`, which records provenance (formula + deps) for Fed by / Feeds into lineage.
import type { Provenance, StructuralIssue } from '../calc'
import type { CmsView } from '../cmsView'
import { cmsCatalogFor } from '../../data/cmsCatalog'
import { D, type Dec, ZERO } from '../decimal'
import type { RulePack } from '../rulepack'

export interface CmsCtx {
  cms: CmsView
  pack: RulePack
  structural: StructuralIssue[]
  /** Live value at a CMS coordinate: this pass's computed value, else the filed value (non-numeric → null). */
  read(sheet: string, part: string, line: string, col: string, inst?: string): Dec | null
  /** Raw filed text at a CMS coordinate (Y/N flags, line references, labels). */
  text(sheet: string, part: string, line: string, col: string, inst?: string): string | null
  hasRaw(sheet: string, part: string, line: string, col: string, inst?: string): boolean
  /** Write a computed cell (always, even zero). */
  put(sheet: string, part: string, line: string, col: string, v: Dec | null, pv: Provenance, inst?: string, mirrorKeys?: string[]): void
  /** Write a computed cell when it is non-zero or the filing carries the cell (keeps unused lines blank). */
  emit(sheet: string, part: string, line: string, col: string, v: Dec | null, pv: Provenance, inst?: string, mirrorKeys?: string[]): boolean
  /** Write a workstation-model mirror key with its own value (e.g. a sign-flipped engine convention). */
  mirror(key: string, v: Dec | null, pv: Provenance): void
  where(sheet: string, part: string, line: string, col: string, inst?: string): string
  rate(name: keyof RulePack['rates']): Dec
  rateInfo(name: keyof RulePack['rates']): { name: keyof RulePack['rates']; value: string }
}

export const round = (d: Dec, dp: number): Dec => d.toDecimalPlaces(dp, D.ROUND_HALF_UP)
export const r0 = (d: Dec) => round(d, 0)
export const r2 = (d: Dec) => round(d, 2)
export const r4 = (d: Dec) => round(d, 4)
export const r5 = (d: Dec) => round(d, 5)
export const r6 = (d: Dec) => round(d, 6)

/** NNN.SS numeric value of a CMS line/column code ("005.01" → 5.01; "05A.00" → NaN). */
export const num = (code: string) => Number(code)
export const inRange = (line: string, min: number, max: number) => {
  const n = Number(line)
  return !Number.isNaN(n) && n >= min && n < max
}
/** CMS line code from a number: 5.01 → "005.01". */
export const lc = (n: number) => {
  const [i, f = ''] = n.toFixed(2).split('.')
  return `${i.padStart(3, '0')}.${f}`
}

/** Rows of one sheet/part instance: line → col → raw value. */
export function rowsOf(ctx: CmsCtx, sheet: string, part: string, inst = ''): Map<string, Map<string, string>> {
  const rows = new Map<string, Map<string, string>>()
  for (const [line, col, v] of ctx.cms.cells(sheet, part, inst)) {
    if (!rows.has(line)) rows.set(line, new Map())
    rows.get(line)!.set(col, v)
  }
  return rows
}

export const linesOf = (ctx: CmsCtx, sheet: string, part: string, inst = '') => [...new Set(ctx.cms.cells(sheet, part, inst).map(([l]) => l))].sort()
export const colsOf = (ctx: CmsCtx, sheet: string, part: string, inst = '') => [...new Set(ctx.cms.cells(sheet, part, inst).map(([, c]) => c))].sort()

/** Every filed instance of a sheet/part: '' (base) plus each indicator, e.g. D10A181, D10A191. */
export const instancesOf = (ctx: CmsCtx, sheet: string, part: string) => ctx.cms.instances(sheet, part)

/**
 * Allocate `cost` over statistics by the CMS unit-cost-multiplier method (§4000.1, §4020): each share is
 * round(statistic × UCM) with UCM rounded to six places; the rounding residual is added to the highest share
 * (first from the top on ties) so the column foots to the amount allocated.
 */
export function allocateUcm(cost: Dec, ucm: Dec, stats: Dec[]): Dec[] {
  const out = stats.map((s) => r0(s.times(ucm)))
  if (out.length === 0) return out
  const diff = cost.minus(out.reduce((a, b) => a.plus(b), ZERO))
  if (!diff.isZero()) {
    let hi = 0
    for (let i = 1; i < out.length; i++) if (out[i].gt(out[hi])) hi = i
    out[hi] = out[hi].plus(diff)
  }
  return out
}

/** Y/N flag test on raw text. */
export const yes = (v: string | null) => (v ?? '').trim().toUpperCase().startsWith('Y')

/** Sum of a list of nullable decimals (null → 0). */
export const total = (xs: (Dec | null | undefined)[]) => xs.reduce<Dec>((a, b) => (b ? a.plus(b) : a), ZERO)

/** Program title digits of an instance ("D10A191" → "19"). */
export const titleOf = (sheet: string, part: string, inst: string) => codeOf(sheet, part, inst).slice(4, 6)
/** Component letter of an instance ("D10B181" → "B"). */
export const componentOf = (sheet: string, part: string, inst: string) => codeOf(sheet, part, inst).slice(3, 4)

const baseCodes = new Map<string, string>()
for (const w of cmsCatalogFor('CMS-2552-10').worksheets) if (w.cmsCode) baseCodes.set(`${w.sheet}/${w.part}`, w.cmsCode)
/** Seven-character worksheet indicator of an instance: '' resolves to the catalog's primary code (e.g. D-1 → D10A181). */
export const codeOf = (sheet: string, part: string, inst: string) => inst || baseCodes.get(`${sheet}/${part}`) || ''
/** Instance key for an indicator: the catalog primary code is the base instance ''. */
export const instFor = (sheet: string, part: string, code: string) => (baseCodes.get(`${sheet}/${part}`) === code ? '' : code)
