// HCRIS regression harness: recompute a filed CMS-2552-10 and diff every engine-computed CMS cell against the filed value.
import { calculateFullCms2552, type CmsComputed } from '../cmsCalc'
import type { Provenance, StructuralIssue } from '../calc'
import { cmsView } from '../cmsView'
import { D } from '../decimal'
import type { RulePack } from '../rulepack'
import type { CostReport } from '../types'

export interface CellDiff { coord: string; sheet: string; filed: string | null; computed: string | null; match: boolean }
export interface RegressionResult { compared: number; matched: number; rate: number; diffs: CellDiff[]; bySheet: Map<string, { compared: number; matched: number }> }

/** Filed vs computed agree within CMS rounding: integers to ±1 dollar, ratios at the filed precision (±1 in the last place). */
export function sameWithinRounding(filed: string | null, computed: string | null): boolean {
  const f = filed === null || filed.trim() === '' ? null : filed.trim()
  const c = computed === null || computed === '' ? null : computed
  if (f === null && c === null) return true
  const isNum = (x: string) => /^-?\d*\.?\d+$/.test(x)
  if (f === null) return c !== null && isNum(c) && new D(c).isZero()
  if (c === null) return isNum(f) && new D(f).isZero()
  if (!isNum(f) || !isNum(c)) return f === c
  const dp = f.includes('.') ? f.split('.')[1].length : 0
  const tol = dp === 0 ? new D(1) : new D(10).pow(-dp)
  return new D(c).minus(new D(f)).abs().lte(tol)
}

export function regress(report: CostReport, pack: RulePack): RegressionResult {
  const cms = cmsView(report)
  const log: CmsComputed[] = []
  calculateFullCms2552(report, pack, new Map(), new Map<string, Provenance>(), [] as StructuralIssue[], log)
  const last = new Map<string, CmsComputed>()
  for (const c of log) last.set(`${c.sheet}|${c.part}|${c.inst}|${c.line}|${c.col}`, c)
  const diffs: CellDiff[] = []
  const bySheet = new Map<string, { compared: number; matched: number }>()
  for (const [coord, c] of last) {
    const filed = cms.get(c.sheet, c.part, c.line, c.col, c.inst)
    const match = sameWithinRounding(filed, c.value)
    const sk = `${c.sheet} ${c.part}`
    const s = bySheet.get(sk) ?? { compared: 0, matched: 0 }
    s.compared++
    if (match) s.matched++
    bySheet.set(sk, s)
    diffs.push({ coord, sheet: sk, filed, computed: c.value, match })
  }
  const matched = diffs.filter((d) => d.match).length
  return { compared: diffs.length, matched, rate: diffs.length ? matched / diffs.length : 1, diffs, bySheet }
}
