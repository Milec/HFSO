// Full CMS-2552-10 live calculation engine over CMS coordinates (PRM Part 2, Chapter 40).
// Runs whenever a CMS-2552-10 report carries CMS-coordinate data (ECR / HCRIS import):
//   A-6 + A-8 + A-8-1 + A-8-2 → A (all cost centers, L118, L200) → B-1 / B Part I (all active step-down pools)
//   → C Part I (all cost centers, L200, L202) → D Part V → E Part A (IME, DSH/UC, bad debt, sequestration, L74)
//   → S Part III → G / G-2 / G-3 financial statements.
import { k, pad } from './address'
import type { CalcResult, Provenance, StructuralIssue } from './calc'
import { cmsView, lineRef } from './cmsView'
import { canonical, D, dec, type Dec, round2, round6, sum, ZERO } from './decimal'
import type { RulePack } from './rulepack'
import type { CostReport } from './types'

const round0 = (d: Dec): Dec => d.toDecimalPlaces(0, D.ROUND_HALF_UP)
const ln = (n: number) => `${String(Math.trunc(n)).padStart(3, '0')}.${String(Math.round((n % 1) * 100)).padStart(2, '0')}`

const A_SUBTOTALS = new Set(['118.00', '200.00', '201.00', '202.00'])
const B_SUBTOTALS = new Set(['118.00', '200.00', '201.00', '202.00'])

function isLineInRange(line: string, min: number, max: number): boolean {
  const n = Number(line)
  return !Number.isNaN(n) && n >= min && n < max
}

export interface FullCmsCalcPatch {
  settlement?: string | null
  totals?: CalcResult['totals']
}

/**
 * Compute full-form CMS-2552-10 derived cells directly into `derived` / `prov`, keyed by each cell's workspace address.
 * Returns updated summary totals & settlement when full CMS schedules are present.
 */
export function calculateFullCms2552(
  report: CostReport,
  pack: RulePack,
  derived: Map<string, string | null>,
  prov: Map<string, Provenance>,
  structural: StructuralIssue[],
): FullCmsCalcPatch {
  if (report.header.form !== 'CMS-2552-10') return {}
  const cms = cmsView(report)
  if (!cms.present) return {}

  const rate = (r: keyof RulePack['rates']) => new D(pack.rates[r])
  const num = (v: string | null | undefined): Dec | null => (v === null || v === undefined ? null : dec(v))
  const where = (sheet: string, part: string, line: string, col: string, inst = '') => cms.where(sheet, part, line, col, inst)

  // Read live value: prefers already-computed derived value at that CMS address, else raw CMS cell.
  const valMap = new Map<string, Dec>()
  const keyOfCms = (sheet: string, part: string, line: string, col: string, inst = '') => `${sheet}|${part}|${inst}|${line}|${col}`
  const read = (sheet: string, part: string, line: string, col: string, inst = ''): Dec | null => {
    const ck = keyOfCms(sheet, part, line, col, inst)
    if (valMap.has(ck)) return valMap.get(ck)!
    return num(cms.get(sheet, part, line, col, inst))
  }
  const hasRaw = (sheet: string, part: string, line: string, col: string, inst = ''): boolean => cms.get(sheet, part, line, col, inst) !== null

  const putCms = (sheet: string, part: string, line: string, col: string, v: Dec | null, pv: Provenance, inst = '', mirrorKeys: string[] = []) => {
    const ck = keyOfCms(sheet, part, line, col, inst)
    if (v !== null) valMap.set(ck, v)
    const str = v === null ? null : canonical(v)
    const wk = where(sheet, part, line, col, inst)
    derived.set(wk, str)
    prov.set(wk, pv)
    for (const mk of mirrorKeys) {
      derived.set(mk, str)
      prov.set(mk, pv)
    }
  }

  // ---- 1. Worksheet A-6 (all reclassification instances): L500 totals & per-line Worksheet A C4 net reclassifications
  const a6Inc = new Map<string, Dec[]>()
  const a6Dec = new Map<string, Dec[]>()
  const a6Deps = new Map<string, string[]>()
  const a6Instances = cms.instances('A-6', '0')
  for (const inst of a6Instances) {
    const rows = new Map<string, Map<string, string>>()
    for (const [line, col, v] of cms.cells('A-6', '0', inst)) {
      if (!rows.has(line)) rows.set(line, new Map())
      rows.get(line)!.set(col, v)
    }
    const colSums = new Map<string, Dec>()
    const colDeps = new Map<string, string[]>()
    for (const [line, cols] of rows) {
      if (line === '500.00') continue
      for (const col of ['004.00', '005.00', '008.00', '009.00']) {
        const d = num(cols.get(col))
        if (!d) continue
        colSums.set(col, (colSums.get(col) ?? ZERO).plus(d))
        colDeps.set(col, [...(colDeps.get(col) ?? []), where('A-6', '0', line, col, inst)])
      }
      const incRef = lineRef(cols.get('003.00') ?? null)
      if (incRef) {
        for (const col of ['004.00', '005.00']) {
          const d = num(cols.get(col))
          if (d) {
            a6Inc.set(incRef, [...(a6Inc.get(incRef) ?? []), d])
            a6Deps.set(incRef, [...(a6Deps.get(incRef) ?? []), where('A-6', '0', line, col, inst)])
          }
        }
      }
      const decRef = lineRef(cols.get('007.00') ?? null)
      if (decRef) {
        for (const col of ['008.00', '009.00']) {
          const d = num(cols.get(col))
          if (d) {
            a6Dec.set(decRef, [...(a6Dec.get(decRef) ?? []), d])
            a6Deps.set(decRef, [...(a6Deps.get(decRef) ?? []), where('A-6', '0', line, col, inst)])
          }
        }
      }
    }
    for (const col of ['004.00', '005.00', '008.00', '009.00']) {
      if (colSums.has(col) || hasRaw('A-6', '0', '500.00', col, inst)) {
        putCms('A-6', '0', '500.00', col, colSums.get(col) ?? ZERO, {
          formula: `Σ A-6 detail lines C${Number(col)}`, deps: colDeps.get(col) ?? [],
        }, inst)
      }
    }
  }

  // ---- 2. Worksheet A-8-1 (related organizations) & A-8-2 (provider-based physicians) → A-8 & Worksheet A C6
  const aAdjByLine = new Map<string, Dec[]>()
  const aAdjDeps = new Map<string, string[]>()
  const addAdj = (targetLine: string, amt: Dec, dep: string) => {
    aAdjByLine.set(targetLine, [...(aAdjByLine.get(targetLine) ?? []), amt])
    aAdjDeps.set(targetLine, [...(aAdjDeps.get(targetLine) ?? []), dep])
  }

  // A-8-1 Part A (lines < 5.00): C6 = C4 - C5; L5 C6 = Σ C6; flows to A-8 L12 C2 and Worksheet A C6
  let a81Total = ZERO
  const a81Deps: string[] = []
  let hasA81 = false
  for (const inst of cms.instances('A-8-1', '0')) {
    const rows = new Map<string, Map<string, string>>()
    for (const [line, col, v] of cms.cells('A-8-1', '0', inst)) {
      if (!rows.has(line)) rows.set(line, new Map())
      rows.get(line)!.set(col, v)
    }
    for (const [line, cols] of rows) {
      if (!isLineInRange(line, 1, 5)) continue
      const c4 = num(cols.get('004.00')) ?? ZERO
      const c5 = num(cols.get('005.00')) ?? ZERO
      if (!cols.has('004.00') && !cols.has('005.00') && !cols.has('006.00')) continue
      hasA81 = true
      const net = c4.minus(c5)
      const deps: string[] = []
      if (cols.has('004.00')) deps.push(where('A-8-1', '0', line, '004.00', inst))
      if (cols.has('005.00')) deps.push(where('A-8-1', '0', line, '005.00', inst))
      putCms('A-8-1', '0', line, '006.00', net, { formula: 'Allowable cost (C4) − Cost included on Wkst A (C5)', deps }, inst)
      a81Total = a81Total.plus(net)
      const c6Key = where('A-8-1', '0', line, '006.00', inst)
      a81Deps.push(c6Key)
      const ref = lineRef(cols.get('001.00') ?? null)
      if (ref) addAdj(ref, net, c6Key)
    }
    if (hasA81) {
      putCms('A-8-1', '0', '005.00', '006.00', a81Total, { formula: 'Σ A-8-1 Part A lines 1–4.99 C6', deps: a81Deps }, inst)
    }
  }

  // A-8-2 (all pages): C18 is disallowed physician cost → posts -C18 to Worksheet A C6 and A-8 L10 C2
  let a82Total = ZERO
  const a82Deps: string[] = []
  let hasA82 = false
  for (const inst of cms.instances('A-8-2', '0')) {
    const rows = new Map<string, Map<string, string>>()
    for (const [line, col, v] of cms.cells('A-8-2', '0', inst)) {
      if (!rows.has(line)) rows.set(line, new Map())
      rows.get(line)!.set(col, v)
    }
    const pageDeps: string[] = []
    let pageSum = ZERO
    for (const [line, cols] of rows) {
      if (line === '200.00') continue
      const c18 = num(cols.get('018.00'))
      if (!c18) continue
      hasA82 = true
      pageSum = pageSum.plus(c18)
      const dep = where('A-8-2', '0', line, '018.00', inst)
      pageDeps.push(dep)
      a82Total = a82Total.minus(c18)
      a82Deps.push(dep)
      const ref = lineRef(cols.get('001.00') ?? null)
      if (ref) addAdj(ref, c18.neg(), dep)
    }
    if (hasA82 && hasRaw('A-8-2', '0', '200.00', '018.00', inst)) {
      putCms('A-8-2', '0', '200.00', '018.00', pageSum, { formula: 'Σ A-8-2 detail lines C18', deps: pageDeps }, inst)
    }
  }

  // ---- 3. Worksheet A-8: carry A-8-2 (L10) and A-8-1 (L12), compute L50 total, collect per-line adjustments
  const a8Rows = new Map<string, Map<string, string>>()
  for (const [line, col, v] of cms.cells('A-8', '0')) {
    if (!a8Rows.has(line)) a8Rows.set(line, new Map())
    a8Rows.get(line)!.set(col, v)
  }
  if (hasA82 && (hasRaw('A-8', '0', '010.00', '002.00') || !a82Total.isZero())) {
    putCms('A-8', '0', '010.00', '002.00', a82Total, { formula: '−Σ A-8-2 C18 provider-based physician adjustments', deps: a82Deps })
  }
  if (hasA81 && (hasRaw('A-8', '0', '012.00', '002.00') || !a81Total.isZero())) {
    putCms('A-8', '0', '012.00', '002.00', a81Total, { formula: 'Σ A-8-1 Part A C6 related-organization adjustments', deps: a81Deps })
  }
  let a8Total = ZERO
  const a8TotalDeps: string[] = []
  for (const [line, cols] of a8Rows) {
    if (line === '050.00') continue
    const amt = read('A-8', '0', line, '002.00')
    if (amt === null) continue
    a8Total = a8Total.plus(amt)
    const dep = where('A-8', '0', line, '002.00')
    a8TotalDeps.push(dep)
    const ref = lineRef(cols.get('004.00') ?? null)
    if (ref) {
      addAdj(ref, amt, dep)
    } else if (line === '001.00' || line === '026.00') {
      addAdj('001.00', amt, dep)
    } else if (line === '002.00' || line === '027.00') {
      addAdj('002.00', amt, dep)
    }
  }
  if (a8Rows.size > 0) {
    putCms('A-8', '0', '050.00', '002.00', a8Total, { formula: 'Σ A-8 lines 1–49.99 C2', deps: a8TotalDeps })
  }

  // ---- 4. Worksheet A (ALL cost center lines + L118 subtotal + L200 total)
  const aLineSet = new Set<string>()
  for (const [line] of cms.cells('A', '0')) if (!A_SUBTOTALS.has(line)) aLineSet.add(line)
  for (const line of a6Inc.keys()) if (!A_SUBTOTALS.has(line)) aLineSet.add(line)
  for (const line of a6Dec.keys()) if (!A_SUBTOTALS.has(line)) aLineSet.add(line)
  for (const line of aAdjByLine.keys()) if (!A_SUBTOTALS.has(line)) aLineSet.add(line)
  const aLines = [...aLineSet].sort()
  const isFullA = aLines.some((l) => !['005.00', '030.00', '060.00'].includes(l))

  const aNetByLine = new Map<string, Dec>()
  const aColsTotals = { c1: ZERO, c2: ZERO, c3: ZERO, c4: ZERO, c5: ZERO, c6: ZERO, c7: ZERO }
  const aColsSub118 = { c1: ZERO, c2: ZERO, c3: ZERO, c4: ZERO, c5: ZERO, c6: ZERO, c7: ZERO }
  const aDepsTot = { c1: [] as string[], c2: [] as string[], c3: [] as string[], c4: [] as string[], c5: [] as string[], c6: [] as string[], c7: [] as string[] }

  for (const line of aLines) {
    const c1 = read('A', '0', line, '001.00')
    const c2 = read('A', '0', line, '002.00')
    const hasExpense = c1 !== null || c2 !== null || a6Inc.has(line) || a6Dec.has(line) || aAdjByLine.has(line)
    if (!hasExpense) continue
    const s = c1 ?? ZERO
    const o = c2 ?? ZERO
    const c3 = s.plus(o)
    const c4 = sum(a6Inc.get(line) ?? []).minus(sum(a6Dec.get(line) ?? []))
    const c5 = c3.plus(c4)
    const c6 = sum(aAdjByLine.get(line) ?? [])
    const c7 = c5.plus(c6)
    aNetByLine.set(line, c7)

    const c1k = where('A', '0', line, '001.00')
    const c2k = where('A', '0', line, '002.00')
    const c3k = where('A', '0', line, '003.00')
    const c4k = where('A', '0', line, '004.00')
    const c5k = where('A', '0', line, '005.00')
    const c6k = where('A', '0', line, '006.00')
    const c7k = where('A', '0', line, '007.00')

    // Mirror engine keys for lines 5, 30, 60 (where CMS C3→workstation C4, C4→C5, C5→C6, C6→C7, C7→C8)
    const isModelCenter = ['005.00', '030.00', '060.00'].includes(line)
    putCms('A', '0', line, '003.00', c3, { formula: 'Salaries (C1) + Other (C2)', deps: [c1k, c2k] }, '', isModelCenter ? [k('A', '0', line, 4)] : [])
    putCms('A', '0', line, '004.00', c4, { formula: 'Σ A-6 increases − Σ A-6 decreases', deps: a6Deps.get(line) ?? [] }, '', isModelCenter ? [k('A', '0', line, 5)] : [])
    putCms('A', '0', line, '005.00', c5, { formula: 'Total (C3) + Reclassifications (C4)', deps: [c3k, c4k] }, '', isModelCenter ? [k('A', '0', line, 6)] : [])
    putCms('A', '0', line, '006.00', c6, { formula: 'Σ A-8 / A-8-1 / A-8-2 adjustments', deps: aAdjDeps.get(line) ?? [] }, '', isModelCenter ? [k('A', '0', line, 7)] : [])
    putCms('A', '0', line, '007.00', c7, { formula: 'Reclassified trial balance (C5) + Adjustments (C6)', deps: [c5k, c6k] }, '', isModelCenter ? [k('A', '0', line, 8)] : [])

    aColsTotals.c1 = aColsTotals.c1.plus(s)
    aColsTotals.c2 = aColsTotals.c2.plus(o)
    aColsTotals.c3 = aColsTotals.c3.plus(c3)
    aColsTotals.c4 = aColsTotals.c4.plus(c4)
    aColsTotals.c5 = aColsTotals.c5.plus(c5)
    aColsTotals.c6 = aColsTotals.c6.plus(c6)
    aColsTotals.c7 = aColsTotals.c7.plus(c7)
    if (c1 !== null) aDepsTot.c1.push(c1k)
    if (c2 !== null) aDepsTot.c2.push(c2k)
    aDepsTot.c3.push(c3k)
    if (!c4.isZero()) aDepsTot.c4.push(c4k)
    aDepsTot.c5.push(c5k)
    if (!c6.isZero()) aDepsTot.c6.push(c6k)
    aDepsTot.c7.push(c7k)

    if (isLineInRange(line, 30, 118)) {
      aColsSub118.c1 = aColsSub118.c1.plus(s)
      aColsSub118.c2 = aColsSub118.c2.plus(o)
      aColsSub118.c3 = aColsSub118.c3.plus(c3)
      aColsSub118.c4 = aColsSub118.c4.plus(c4)
      aColsSub118.c5 = aColsSub118.c5.plus(c5)
      aColsSub118.c6 = aColsSub118.c6.plus(c6)
      aColsSub118.c7 = aColsSub118.c7.plus(c7)
    }
  }

  if (isFullA && cms.cells('A', '0').some(([l]) => l === '118.00')) {
    const subLines = aLines.filter((l) => isLineInRange(l, 30, 118))
    const pairs: [string, Dec][] = [['001.00', aColsSub118.c1], ['002.00', aColsSub118.c2], ['003.00', aColsSub118.c3], ['004.00', aColsSub118.c4], ['005.00', aColsSub118.c5], ['006.00', aColsSub118.c6], ['007.00', aColsSub118.c7]]
    for (const [col, v] of pairs) {
      const deps = subLines.filter((l) => read('A', '0', l, col) !== null && !read('A', '0', l, col)!.isZero()).map((l) => where('A', '0', l, col))
      putCms('A', '0', '118.00', col, v, { formula: `Subtotal lines 30–117 C${Number(col)}`, deps })
    }
  }
  const hasAExpenses = aDepsTot.c1.length > 0 || aDepsTot.c2.length > 0 || hasRaw('A', '0', '200.00', '001.00') || hasRaw('A', '0', '200.00', '002.00')
  if (hasAExpenses) {
    putCms('A', '0', '200.00', '001.00', aColsTotals.c1, { formula: 'Σ Worksheet A salaries (C1)', deps: aDepsTot.c1 })
    putCms('A', '0', '200.00', '002.00', aColsTotals.c2, { formula: 'Σ Worksheet A other costs (C2)', deps: aDepsTot.c2 })
    putCms('A', '0', '200.00', '003.00', aColsTotals.c3, { formula: 'L200 C1 + L200 C2 (total unadjusted expenses)', deps: [where('A', '0', '200.00', '001.00'), where('A', '0', '200.00', '002.00')] })
    putCms('A', '0', '200.00', '004.00', aColsTotals.c4, { formula: 'Σ Worksheet A reclassifications (C4)', deps: aDepsTot.c4 })
    putCms('A', '0', '200.00', '005.00', aColsTotals.c5, { formula: 'L200 C3 + L200 C4 (reclassified trial balance)', deps: [where('A', '0', '200.00', '003.00'), where('A', '0', '200.00', '004.00')] })
    putCms('A', '0', '200.00', '006.00', aColsTotals.c6, { formula: 'Σ Worksheet A adjustments (C6)', deps: aDepsTot.c6 })
    putCms('A', '0', '200.00', '007.00', aColsTotals.c7, { formula: 'L200 C5 + L200 C6 (net expenses for cost allocation)', deps: [where('A', '0', '200.00', '005.00'), where('A', '0', '200.00', '006.00')] })
  }

  // ---- 5. Worksheet B-1 & B Part I: full step-down allocation across all active pools C1..C23
  const bLineSet = new Set<string>(aNetByLine.keys())
  for (const [line] of cms.cells('B', 'I')) if (!B_SUBTOTALS.has(line)) bLineSet.add(line)
  const bLines = [...bLineSet].sort()
  const running = new Map<string, Dec>()
  for (const line of bLines) {
    const c0 = aNetByLine.get(line) ?? ZERO
    running.set(line, c0)
    if (aNetByLine.has(line) || hasRaw('B', 'I', line, '000.00')) {
      const isModelCenter = ['005.00', '030.00', '060.00'].includes(line)
      putCms('B', 'I', line, '000.00', c0, { formula: 'Carried from Worksheet A C7 net expenses', deps: [where('A', '0', line, '007.00')] }, '', isModelCenter ? [k('B', 'I', line, 1)] : [])
    }
  }
  const bTotalC0 = sum([...running.values()])
  if (bLines.length > 0 && isFullA) {
    putCms('B', 'I', '202.00', '000.00', bTotalC0, { formula: 'Σ B Part I C0 (= Worksheet A L200 C7)', deps: [where('A', '0', '200.00', '007.00')] })
  }

  // Collect all B-1 allocation pool columns (001.00 .. 023.00) that have any statistics or L202 cost
  const b1PoolCols = new Set<string>()
  for (const [, col] of cms.cells('B-1', '0')) {
    const n = Number(col)
    if (Number.isInteger(n) && n >= 1 && n <= 23) b1PoolCols.add(col)
  }
  const activePools = [...b1PoolCols].sort()
  const bReceivedDeps = new Map<string, string[]>()
  let c4aDone = false

  const emitC4A = () => {
    if (c4aDone || !isFullA) return
    c4aDone = true
    let tot4a = ZERO
    const tot4aDeps: string[] = []
    for (const line of bLines) {
      const v = running.get(line) ?? ZERO
      if (!v.isZero() || hasRaw('B', 'I', line, '04A.00')) {
        const deps = [where('B', 'I', line, '000.00'), ...(bReceivedDeps.get(line) ?? [])]
        putCms('B', 'I', line, '04A.00', v, { formula: 'Subtotal after capital & employee benefits (C0 + C1 + C2 + C4)', deps })
        tot4aDeps.push(where('B', 'I', line, '04A.00'))
      }
      tot4a = tot4a.plus(v)
    }
    putCms('B', 'I', '202.00', '04A.00', tot4a, { formula: 'Σ B Part I C4A subtotal', deps: tot4aDeps })
  }

  for (const col of activePools) {
    if (Number(col) >= 5) emitC4A()
    const poolLine = col
    const poolCost = running.get(poolLine) ?? ZERO
    const stats: { line: string; stat: Dec; dep: string }[] = []
    let blocked = false
    for (const line of bLines) {
      if (line <= poolLine) continue
      const st = read('B-1', '0', line, col)
      if (st === null || st.isZero()) continue
      if (st.isNegative()) {
        structural.push({ code: 'B_NEG_STAT', address: where('B-1', '0', line, col), message: `Negative allocation statistic on B-1 line ${Number(line)} column ${Number(col)}`, values: { statistic: canonical(st) } })
        blocked = true
        continue
      }
      stats.push({ line, stat: st, dep: where('B-1', '0', line, col) })
    }
    const totalStat = sum(stats.map((s) => s.stat))
    if (isFullA && stats.length > 0) {
      putCms('B-1', '0', poolLine, col, totalStat, { formula: `Σ B-1 C${Number(col)} recipient statistics`, deps: stats.map((s) => s.dep) })
    }
    if (blocked || poolCost.isZero() || totalStat.isZero()) {
      if (isFullA && hasRaw('B-1', '0', '202.00', col)) {
        putCms('B-1', '0', '202.00', col, poolCost, { formula: `Pool cost to allocate (line ${Number(poolLine)})`, deps: [where('B', 'I', poolLine, '000.00')] })
      }
      continue
    }
    const poolCostDeps = [where('B', 'I', poolLine, '000.00'), ...(bReceivedDeps.get(poolLine) ?? [])]
    const ucm = round6(poolCost.div(totalStat))
    if (isFullA) {
      putCms('B-1', '0', '202.00', col, poolCost, { formula: `Accumulated cost of pool line ${Number(poolLine)}`, deps: poolCostDeps })
      if (hasRaw('B-1', '0', '203.00', col)) {
        putCms('B-1', '0', '203.00', col, ucm, { formula: `Unit cost multiplier (L202 ÷ L${Number(poolLine)})`, deps: [where('B-1', '0', '202.00', col), where('B-1', '0', poolLine, col)] })
      }
    }
    const last = stats[stats.length - 1]
    let allocated = ZERO
    const allocTargetKeys: string[] = []
    for (const s of stats) {
      const amt = s === last ? poolCost.minus(allocated) : (isFullA ? round0(poolCost.times(s.stat).div(totalStat)) : round2(poolCost.times(s.stat).div(totalStat)))
      allocated = allocated.plus(amt)
      running.set(s.line, (running.get(s.line) ?? ZERO).plus(amt))
      const isModelTransfer = col === '005.00' && ['030.00', '060.00'].includes(s.line)
      const cellKey = where('B', 'I', s.line, col)
      bReceivedDeps.set(s.line, [...(bReceivedDeps.get(s.line) ?? []), cellKey])
      allocTargetKeys.push(cellKey)
      putCms('B', 'I', s.line, col, amt, {
        formula: `Pool L${Number(poolLine)} × (B-1 C${Number(col)} ÷ Σ stats)`,
        deps: isFullA ? [s.dep, where('B-1', '0', poolLine, col), where('B-1', '0', '202.00', col)] : [s.dep, where('B', 'I', poolLine, '000.00')],
      }, '', isModelTransfer ? [k('B', 'I', s.line, 2)] : [])
    }
    running.set(poolLine, ZERO)
    putCms('B', 'I', poolLine, col, poolCost.neg(), {
      formula: `−Σ allocations out of pool L${Number(poolLine)} (closes at zero)`,
      deps: isFullA ? [where('B-1', '0', '202.00', col), ...allocTargetKeys] : stats.map((s) => s.dep),
    }, '', col === '005.00' ? [k('B', 'I', poolLine, 2)] : [])
    if (isFullA) {
      putCms('B', 'I', '202.00', col, poolCost, { formula: `Total allocated from pool L${Number(poolLine)}`, deps: [where('B', 'I', poolLine, col)] })
    }
  }
  emitC4A()

  // B Part I C24 (Subtotal), C25 (Post step-down adjustments), C26 (Total), L118 & L202
  const bFinalC26 = new Map<string, Dec>()
  let bTot24 = ZERO, bTot25 = ZERO, bTot26 = ZERO
  let bSub118C24 = ZERO, bSub118C25 = ZERO, bSub118C26 = ZERO
  for (const line of bLines) {
    const c24 = running.get(line) ?? ZERO
    const c25 = read('B', 'I', line, '025.00') ?? ZERO
    const c26 = c24.plus(c25)
    bFinalC26.set(line, c26)
    const isModelCenter = ['005.00', '030.00', '060.00'].includes(line)
    if (!c24.isZero() || hasRaw('B', 'I', line, '024.00')) {
      putCms('B', 'I', line, '024.00', c24, { formula: 'Direct cost (C0) + Σ step-down allocations (C1–C23)', deps: [where('B', 'I', line, '000.00'), ...(bReceivedDeps.get(line) ?? [])] })
    }
    if (!c26.isZero() || hasRaw('B', 'I', line, '026.00') || isModelCenter) {
      const deps = [where('B', 'I', line, '024.00')]
      if (hasRaw('B', 'I', line, '025.00')) deps.push(where('B', 'I', line, '025.00'))
      putCms('B', 'I', line, '026.00', c26, { formula: 'Subtotal (C24) + Post step-down adjustments (C25)', deps }, '', isModelCenter ? [k('B', 'I', line, 3)] : [])
    }
    bTot24 = bTot24.plus(c24)
    bTot25 = bTot25.plus(c25)
    bTot26 = bTot26.plus(c26)
    if (isLineInRange(line, 30, 118)) {
      bSub118C24 = bSub118C24.plus(c24)
      bSub118C25 = bSub118C25.plus(c25)
      bSub118C26 = bSub118C26.plus(c26)
    }
  }
  if (isFullA) {
    const b118Lines = bLines.filter((l) => isLineInRange(l, 30, 118))
    if (cms.cells('B', 'I').some(([l]) => l === '118.00')) {
      putCms('B', 'I', '118.00', '024.00', bSub118C24, { formula: 'Subtotal lines 30–117 C24', deps: b118Lines.map((l) => where('B', 'I', l, '024.00')) })
      if (!bSub118C25.isZero() || hasRaw('B', 'I', '118.00', '025.00')) putCms('B', 'I', '118.00', '025.00', bSub118C25, { formula: 'Subtotal lines 30–117 C25', deps: b118Lines.filter((l) => hasRaw('B', 'I', l, '025.00')).map((l) => where('B', 'I', l, '025.00')) })
      putCms('B', 'I', '118.00', '026.00', bSub118C26, { formula: 'Subtotal lines 30–117 C26', deps: b118Lines.map((l) => where('B', 'I', l, '026.00')) })
    }
    const b24Deps = bLines.filter((l) => !(running.get(l) ?? ZERO).isZero()).map((l) => where('B', 'I', l, '024.00'))
    const b25Deps = bLines.filter((l) => hasRaw('B', 'I', l, '025.00')).map((l) => where('B', 'I', l, '025.00'))
    putCms('B', 'I', '202.00', '024.00', bTot24, { formula: 'Σ B Part I C24 (conserved with Worksheet A L200 C7)', deps: b24Deps })
    if (!bTot25.isZero() || hasRaw('B', 'I', '202.00', '025.00')) {
      putCms('B', 'I', '202.00', '025.00', bTot25, { formula: 'Σ B Part I C25 post step-down adjustments', deps: b25Deps })
    }
    putCms('B', 'I', '202.00', '026.00', bTot26, {
      formula: 'L202 C24 + L202 C25 (total allocated cost)',
      deps: [where('B', 'I', '202.00', '024.00'), ...(!bTot25.isZero() || hasRaw('B', 'I', '202.00', '025.00') ? [where('B', 'I', '202.00', '025.00')] : [])],
    })
  }

  // ---- 6. Worksheet C Part I: all cost center CCRs + L200 / L202 totals
  const cLineSet = new Set<string>()
  for (const [line] of cms.cells('C', 'I')) if (line < '200.00') cLineSet.add(line)
  const cLines = [...cLineSet].sort()
  const ccrByLine = new Map<string, Dec>()
  const cTot = { c1: ZERO, c2: ZERO, c3: ZERO, c4: ZERO, c5: ZERO, c6: ZERO, c7: ZERO, c8: ZERO }

  for (const line of cLines) {
    const fromB = bFinalC26.get(line)
    const c1 = fromB !== undefined ? D.max(ZERO, fromB) : (read('C', 'I', line, '001.00') ?? ZERO)
    const c2 = read('C', 'I', line, '002.00') ?? ZERO
    const c3 = c1.plus(c2)
    const c4 = read('C', 'I', line, '004.00') ?? ZERO
    const c5 = c3.plus(c4)
    const c6 = read('C', 'I', line, '006.00')
    const c7 = read('C', 'I', line, '007.00')
    const c8 = (c6 ?? ZERO).plus(c7 ?? ZERO)
    const hasCharges = c6 !== null || c7 !== null || hasRaw('C', 'I', line, '008.00')

    const isModelAnc = line === '060.00'
    if (fromB !== undefined) {
      putCms('C', 'I', line, '001.00', c1, { formula: 'max(0, B Part I C26 allocated cost)', deps: [where('B', 'I', line, '026.00')] }, '', isModelAnc ? [k('C', 'I', line, 1)] : [])
    }
    if (hasRaw('C', 'I', line, '003.00') || !c2.isZero()) {
      putCms('C', 'I', line, '003.00', c3, { formula: 'C1 + C2 (therapy limit adjustment)', deps: [where('C', 'I', line, '001.00')] })
    }
    if (hasRaw('C', 'I', line, '005.00') || !c4.isZero()) {
      putCms('C', 'I', line, '005.00', c5, { formula: 'C3 + C4 (RCE disallowance)', deps: [where('C', 'I', line, '003.00')] })
    }
    if (hasCharges) {
      const chgDeps: string[] = []
      if (c6 !== null) chgDeps.push(where('C', 'I', line, '006.00'))
      if (c7 !== null) chgDeps.push(where('C', 'I', line, '007.00'))
      if (isFullA || hasRaw('C', 'I', line, '008.00')) {
        putCms('C', 'I', line, '008.00', c8, { formula: 'Inpatient charges (C6) + Outpatient charges (C7)', deps: chgDeps })
      }
      if (c8.gt(0)) {
        const ccr = round6(c5.div(c8))
        ccrByLine.set(line, ccr)
        putCms('C', 'I', line, '009.00', ccr, { formula: 'round6(Total cost C5 ÷ Total charges C8)', deps: [where('C', 'I', line, '005.00'), where('C', 'I', line, '008.00')] }, '', isModelAnc ? [k('C', 'I', line, 3)] : [])
        if (hasRaw('C', 'I', line, '010.00')) {
          putCms('C', 'I', line, '010.00', round6(c3.div(c8)), { formula: 'round6(C3 ÷ C8) TEFRA inpatient ratio', deps: [where('C', 'I', line, '003.00'), where('C', 'I', line, '008.00')] })
        }
        if (hasRaw('C', 'I', line, '011.00')) {
          putCms('C', 'I', line, '011.00', round6(c1.div(c8)), { formula: 'round6(C1 ÷ C8) PPS inpatient ratio', deps: [where('C', 'I', line, '001.00'), where('C', 'I', line, '008.00')] })
        }
      }
    }
    cTot.c1 = cTot.c1.plus(c1)
    cTot.c2 = cTot.c2.plus(c2)
    cTot.c3 = cTot.c3.plus(c3)
    cTot.c4 = cTot.c4.plus(c4)
    cTot.c5 = cTot.c5.plus(c5)
    cTot.c6 = cTot.c6.plus(c6 ?? ZERO)
    cTot.c7 = cTot.c7.plus(c7 ?? ZERO)
    cTot.c8 = cTot.c8.plus(c8)
  }
  if (isFullA && cLines.length > 0) {
    const cDeps = (col: string) => cLines.filter((l) => read('C', 'I', l, col) !== null && !read('C', 'I', l, col)!.isZero()).map((l) => where('C', 'I', l, col))
    putCms('C', 'I', '200.00', '001.00', cTot.c1, { formula: 'Subtotal C Part I C1 (lines < 200)', deps: cDeps('001.00') })
    putCms('C', 'I', '200.00', '003.00', cTot.c3, { formula: 'Subtotal C Part I C3', deps: cDeps('003.00') })
    if (!cTot.c4.isZero() || hasRaw('C', 'I', '200.00', '004.00')) putCms('C', 'I', '200.00', '004.00', cTot.c4, { formula: 'Subtotal C Part I C4', deps: cDeps('004.00') })
    putCms('C', 'I', '200.00', '005.00', cTot.c5, { formula: 'Subtotal C Part I C5', deps: cDeps('005.00') })
    putCms('C', 'I', '200.00', '006.00', cTot.c6, { formula: 'Subtotal C Part I C6 inpatient charges', deps: cDeps('006.00') })
    putCms('C', 'I', '200.00', '007.00', cTot.c7, { formula: 'Subtotal C Part I C7 outpatient charges', deps: cDeps('007.00') })
    putCms('C', 'I', '200.00', '008.00', cTot.c8, { formula: 'L200 C6 + L200 C7 total charges', deps: [where('C', 'I', '200.00', '006.00'), where('C', 'I', '200.00', '007.00')] })
    const obs1 = read('C', 'I', '092.00', '001.00') ?? ZERO
    const obs3 = read('C', 'I', '092.00', '003.00') ?? obs1
    const obs5 = read('C', 'I', '092.00', '005.00') ?? obs3
    const hasL202 = hasRaw('C', 'I', '202.00', '001.00')
    if (hasL202) {
      putCms('C', 'I', '202.00', '001.00', cTot.c1.minus(obs1), { formula: 'L200 C1 − L92 observation beds', deps: [where('C', 'I', '200.00', '001.00')] })
      putCms('C', 'I', '202.00', '003.00', cTot.c3.minus(obs3), { formula: 'L200 C3 − L92 observation beds', deps: [where('C', 'I', '200.00', '003.00')] })
      if (!cTot.c4.isZero() || hasRaw('C', 'I', '202.00', '004.00')) putCms('C', 'I', '202.00', '004.00', cTot.c4, { formula: 'Total C Part I C4', deps: [where('C', 'I', '200.00', '004.00')] })
      putCms('C', 'I', '202.00', '005.00', cTot.c5.minus(obs5), { formula: 'L200 C5 − L92 observation beds', deps: [where('C', 'I', '200.00', '005.00')] })
      putCms('C', 'I', '202.00', '006.00', cTot.c6, { formula: 'Total C Part I C6', deps: [where('C', 'I', '200.00', '006.00')] })
      putCms('C', 'I', '202.00', '007.00', cTot.c7, { formula: 'Total C Part I C7', deps: [where('C', 'I', '200.00', '007.00')] })
      putCms('C', 'I', '202.00', '008.00', cTot.c8, { formula: 'Total C Part I C8', deps: [where('C', 'I', '200.00', '008.00')] })
    }
  }

  // ---- 7. Worksheet D Part V (Outpatient / Ancillary Apportionment): C1 from C/I C9, C5/C6/C7 = round(charges × CCR)
  const dvLineSet = new Set<string>()
  for (const [line] of cms.cells('D', 'V')) if (line < '200.00') dvLineSet.add(line)
  const dvLines = [...dvLineSet].sort()
  if (isFullA && dvLines.length > 0) {
    const dvTot = { c2: ZERO, c3: ZERO, c4: ZERO, c5: ZERO, c6: ZERO, c7: ZERO }
    for (const line of dvLines) {
      const ccr = ccrByLine.get(line) ?? read('D', 'V', line, '001.00')
      if (ccr !== null && ccrByLine.has(line)) {
        putCms('D', 'V', line, '001.00', ccr, { formula: 'Carried from Worksheet C Part I C9 CCR', deps: [where('C', 'I', line, '009.00')] })
      }
      const c2 = read('D', 'V', line, '002.00')
      const c3 = read('D', 'V', line, '003.00')
      const c4 = read('D', 'V', line, '004.00')
      if (c2 !== null) dvTot.c2 = dvTot.c2.plus(c2)
      if (c3 !== null) dvTot.c3 = dvTot.c3.plus(c3)
      if (c4 !== null) dvTot.c4 = dvTot.c4.plus(c4)
      if (ccr !== null) {
        if (c2 !== null) {
          const v = round0(c2.times(ccr))
          dvTot.c5 = dvTot.c5.plus(v)
          putCms('D', 'V', line, '005.00', v, { formula: 'round(C2 charges × C1 CCR)', deps: [where('D', 'V', line, '002.00'), where('D', 'V', line, '001.00')] })
        }
        if (c3 !== null) {
          const v = round0(c3.times(ccr))
          dvTot.c6 = dvTot.c6.plus(v)
          putCms('D', 'V', line, '006.00', v, { formula: 'round(C3 charges × C1 CCR)', deps: [where('D', 'V', line, '003.00'), where('D', 'V', line, '001.00')] })
        }
        if (c4 !== null) {
          const v = round0(c4.times(ccr))
          dvTot.c7 = dvTot.c7.plus(v)
          putCms('D', 'V', line, '007.00', v, { formula: 'round(C4 charges × C1 CCR)', deps: [where('D', 'V', line, '004.00'), where('D', 'V', line, '001.00')] })
        }
      }
    }
    for (const [col, v] of [['002.00', dvTot.c2], ['003.00', dvTot.c3], ['004.00', dvTot.c4], ['005.00', dvTot.c5], ['006.00', dvTot.c6], ['007.00', dvTot.c7]] as [string, Dec][]) {
      const colDeps = dvLines.filter((l) => read('D', 'V', l, col) !== null && !read('D', 'V', l, col)!.isZero()).map((l) => where('D', 'V', l, col))
      if (!v.isZero() || hasRaw('D', 'V', '200.00', col)) {
        putCms('D', 'V', '200.00', col, v, { formula: `Subtotal D Part V C${Number(col)}`, deps: colDeps })
      }
      if (!v.isZero() || hasRaw('D', 'V', '202.00', col)) {
        putCms('D', 'V', '202.00', col, v, { formula: `Total D Part V C${Number(col)}`, deps: [where('D', 'V', '200.00', col)] })
      }
    }
  }

  // ---- 8. Worksheet E Part A (Full CMS-2552-10 Medicare Part A PPS Settlement) & Worksheet S Part III
  let fullSettlement: string | null | undefined = undefined
  const isFullE = hasRaw('E', 'A', '047.00', '001.00') || hasRaw('E', 'A', '059.00', '001.00') || hasRaw('E', 'A', '071.00', '001.00') || hasRaw('E', 'A', '074.00', '001.00')
  if (isFullE) {
    const eGet = (line: string) => read('E', 'A', line, '001.00')
    const e0 = (line: string) => eGet(line) ?? ZERO
    const eHas = (line: string) => hasRaw('E', 'A', line, '001.00')
    const eW = (line: string) => where('E', 'A', line, '001.00')

    // DRG base (L1.00 + L1.01 + L1.02 + L1.03 + L1.04) and outliers (L2.00 + L2.03 + L2.04)
    const drgLines = ['001.00', '001.01', '001.02', '001.03', '001.04'].filter(eHas)
    const drgBase = sum(drgLines.map(e0))
    const outlierLines = ['002.00', '002.01', '002.02', '002.03', '002.04'].filter(eHas)
    const outliers = sum(outlierLines.map(e0))

    // Operating IME (42 CFR §412.105)
    const beds = eGet('004.00')
    const fte = eGet('018.00')
    if (beds && beds.gt(0) && fte !== null) {
      const ratio = round6(fte.div(beds))
      putCms('E', 'A', '019.00', '001.00', ratio, { formula: 'round6(L18 adjusted FTE ÷ L4 available beds)', deps: [eW('018.00'), eW('004.00')] })
      const priorRatio = eGet('020.00')
      const effRatio = priorRatio !== null ? D.min(ratio, priorRatio) : ratio
      putCms('E', 'A', '021.00', '001.00', effRatio, { formula: priorRatio !== null ? 'min(L19 current ratio, L20 prior ratio)' : 'L19 current ratio', deps: priorRatio !== null ? [eW('019.00'), eW('020.00')] : [eW('019.00')] })
      const imeFactor = rate('imeMultiplier').times(new D(1).plus(effRatio).pow(new D('0.405')).minus(1)).toDecimalPlaces(5, D.ROUND_HALF_UP)
      if (eHas('022.00') || fte.gt(0)) {
        const ime = round0(drgBase.times(imeFactor))
        putCms('E', 'A', '022.00', '001.00', ime, {
          formula: 'round(DRG × imeMultiplier × ((1 + L21)^0.405 − 1))',
          deps: [...drgLines.map(eW), eW('021.00')],
          rates: [{ name: 'imeMultiplier', value: pack.rates.imeMultiplier }],
        })
        const l29 = ime.plus(e0('028.00'))
        putCms('E', 'A', '029.00', '001.00', l29, { formula: 'L22 IME + L28 IME adjustment', deps: [eW('022.00')] })
      }
      const mcSim = eGet('003.00')
      if (mcSim && mcSim.gt(0) && eHas('022.01')) {
        const imeMc = round0(mcSim.times(imeFactor))
        putCms('E', 'A', '022.01', '001.00', imeMc, {
          formula: 'round(L3 managed care simulated × imeMultiplier × ((1 + L21)^0.405 − 1))',
          deps: [eW('003.00'), eW('021.00')],
          rates: [{ name: 'imeMultiplier', value: pack.rates.imeMultiplier }],
        })
        const l2901 = imeMc.plus(e0('028.01'))
        putCms('E', 'A', '029.01', '001.00', l2901, { formula: 'L22.01 Managed Care IME + L28.01', deps: [eW('022.01')] })
      }
    }

    // DSH & Uncompensated Care (42 CFR §412.106, IPPS Final Rule Factor 1 × Factor 2 × Factor 3)
    const ssi = eGet('030.00'), mcdPct = eGet('031.00')
    if (ssi !== null || mcdPct !== null) {
      putCms('E', 'A', '032.00', '001.00', (ssi ?? ZERO).plus(mcdPct ?? ZERO), {
        formula: 'L30 SSI percentage + L31 Medicaid percentage',
        deps: [eW('030.00'), eW('031.00')],
      })
    }
    const dshPct = eGet('033.00')
    if (dshPct && dshPct.gt(0) && eHas('034.00')) {
      putCms('E', 'A', '034.00', '001.00', round0(drgBase.times(dshPct).times(rate('traditionalDshShare'))), {
        formula: 'round(DRG × L33 DSH adjustment × traditionalDshShare)',
        deps: [...drgLines.map(eW), eW('033.00')],
        rates: [{ name: 'traditionalDshShare', value: pack.rates.traditionalDshShare }],
      })
    }
    const ucF3 = eGet('035.01')
    if (ucF3 && ucF3.gt(0) && (dshPct?.gt(0) || eHas('035.02') || eHas('036.00'))) {
      const ucPay = round0(rate('ucPool').times(rate('ucFactor2')).times(ucF3))
      if (eHas('035.02')) {
        putCms('E', 'A', '035.02', '001.00', ucPay, {
          formula: 'round(Factor 1 × Factor 2 × L35.01 Factor 3)',
          deps: [eW('035.01')],
          rates: [{ name: 'ucPool', value: pack.rates.ucPool }, { name: 'ucFactor2', value: pack.rates.ucFactor2 }],
        })
      }
      if (eHas('036.00')) {
        putCms('E', 'A', '036.00', '001.00', ucPay, {
          formula: 'Uncompensated care payment (Factor 1 × Factor 2 × Factor 3)',
          deps: [eW('035.01')],
          rates: [{ name: 'ucPool', value: pack.rates.ucPool }, { name: 'ucFactor2', value: pack.rates.ucFactor2 }],
        })
      }
    }

    // L47 Subtotal: DRG + outliers + L29 IME + L34 DSH + L36 UC + any additional add-ons (L37..L46)
    const addOnLines = cms.cells('E', 'A').map(([l]) => l).filter((l) => isLineInRange(l, 37, 47))
    const l47Deps = [...drgLines, ...outlierLines, ...(eHas('029.00') || eGet('029.00') ? ['029.00'] : []), ...(eHas('034.00') ? ['034.00'] : []), ...(eHas('036.00') ? ['036.00'] : []), ...addOnLines]
    const l47 = drgBase.plus(outliers).plus(e0('029.00')).plus(e0('034.00')).plus(e0('036.00')).plus(sum(addOnLines.map(e0)))
    putCms('E', 'A', '047.00', '001.00', l47, { formula: 'DRG + Outliers + IME (L29) + DSH (L34) + UC (L36) + other add-ons', deps: l47Deps.map(eW) })

    // L49 Total payment for inpatient operating costs = L47 + L29.01 + L48
    const l49 = l47.plus(e0('029.01')).plus(e0('048.00'))
    putCms('E', 'A', '049.00', '001.00', l49, { formula: 'L47 Subtotal + L29.01 Managed Care IME + L48', deps: [eW('047.00'), ...(eHas('029.01') ? [eW('029.01')] : [])] })

    // L59 Total = L49 + Σ(L50..L58.99)
    const l50s = [...new Set(cms.cells('E', 'A').map(([l]) => l).filter((l) => isLineInRange(l, 50, 59)))]
    const l59 = l49.plus(sum(l50s.map(e0)))
    putCms('E', 'A', '059.00', '001.00', l59, { formula: 'L49 + Σ lines 50–58 (capital, DGME, add-ons)', deps: [eW('049.00'), ...l50s.map(eW)] })

    // L61 Total amount payable = L59 - L60 primary payer
    const l61 = l59.minus(e0('060.00'))
    putCms('E', 'A', '061.00', '001.00', l61, { formula: 'L59 Total − L60 Primary payer payments', deps: [eW('059.00'), ...(eHas('060.00') ? [eW('060.00')] : [])] })

    // L65 Adjusted reimbursable bad debts = round(L64 × badDebtRate) (42 CFR §413.89)
    const l64 = eGet('064.00')
    if (l64 !== null) {
      const l65 = round0(l64.times(rate('badDebtRate')))
      putCms('E', 'A', '065.00', '001.00', l65, {
        formula: 'round(L64 Allowable bad debts × badDebtRate)',
        deps: [eW('064.00')],
        rates: [{ name: 'badDebtRate', value: pack.rates.badDebtRate }],
      }, '', [k('E', 'A', 3, 1)])
    }

    // L67 Subtotal = L61 - L62 deductibles - L63 coinsurance + L65 bad debts + L65.01
    const l67 = l61.minus(e0('062.00')).minus(e0('063.00')).plus(e0('065.00')).plus(e0('065.01'))
    putCms('E', 'A', '067.00', '001.00', l67, {
      formula: 'L61 − L62 Deductibles − L63 Coinsurance + L65 Reimbursable bad debts',
      deps: [eW('061.00'), ...(eHas('062.00') ? [eW('062.00')] : []), ...(eHas('063.00') ? [eW('063.00')] : []), ...(l64 !== null ? [eW('065.00')] : [])],
    })

    // L71 Amount due provider = L67 + L68 + L69 + Σ(L70..L70.99)
    const l68to70 = [...new Set(cms.cells('E', 'A').map(([l]) => l).filter((l) => isLineInRange(l, 68, 71)))]
    const l71 = l67.plus(sum(l68to70.map(e0)))
    putCms('E', 'A', '071.00', '001.00', l71, { formula: 'L67 + L68–L70.99 adjustments (HVBP, HRR, etc.)', deps: [eW('067.00'), ...l68to70.map(eW)] })

    // L71.01 Sequestration (2 USC §901a): round(max(0, L71) × sequestrationRate)
    let l7101 = ZERO
    if (eHas('071.01') || l71.gt(0)) {
      l7101 = l71.gt(0) ? round0(l71.times(rate('sequestrationRate'))) : ZERO
      putCms('E', 'A', '071.01', '001.00', l7101, {
        formula: 'round(L71 × sequestrationRate) (2 USC §901a)',
        deps: [eW('071.00')],
        rates: [{ name: 'sequestrationRate', value: pack.rates.sequestrationRate }],
      })
    }

    // L74 Balance due provider / (program) = L71 - L71.01 - L71.02 - L71.03 - L72 - L73
    const l74 = l71.minus(l7101).minus(e0('071.02')).minus(e0('071.03')).minus(e0('072.00')).minus(e0('073.00'))
    putCms('E', 'A', '074.00', '001.00', l74, {
      formula: 'L71 Amount due provider − L71.01 Sequestration − L72 Interim payments − L73 Tentative settlement',
      deps: [eW('071.00'), eW('071.01'), ...(eHas('072.00') ? [eW('072.00')] : [])],
    }, '', [k('E', 'A', 15, 1), k('S', 'I', 1, 2)])
    fullSettlement = canonical(l74)

    if (eHas('090.00') || outlierLines.length > 0) {
      putCms('E', 'A', '090.00', '001.00', outliers, { formula: 'Operating outlier amount (L2.00 + L2.03 + L2.04)', deps: outlierLines.map(eW) })
    }

    // Worksheet S Part III: L1 C2 carried from E Part A L74, L200 = Σ L1..L199 per column
    if (cms.cells('S', 'III').length > 0) {
      putCms('S', 'III', '001.00', '002.00', l74, { formula: 'Carried from Worksheet E Part A L74', deps: [eW('074.00')] })
      const s3Cols = [...new Set(cms.cells('S', 'III').map(([, c]) => c))]
      const s3Lines = [...new Set(cms.cells('S', 'III').map(([l]) => l).filter((l) => l !== '200.00'))]
      for (const col of s3Cols) {
        const tot = sum(s3Lines.map((l) => read('S', 'III', l, col) ?? ZERO))
        putCms('S', 'III', '200.00', col, tot, { formula: `Σ S Part III C${Number(col)} settlement lines`, deps: s3Lines.map((l) => where('S', 'III', l, col)) })
      }
    }
  }

  // ---- 9. Worksheet G (Balance Sheet), G-2 (Revenue & Expenses), G-3 (Statement of Revenues and Expenses)
  const gCells = cms.cells('G', '0')
  const isFullG = gCells.some(([l]) => Number(l) >= 11)
  if (isFullG) {
    const gCols = [...new Set(gCells.map(([, c]) => c))]
    for (const col of gCols) {
      const sumRange = (min: number, max: number) => {
        const lines = [...new Set(gCells.filter(([l, c]) => c === col && isLineInRange(l, min, max)).map(([l]) => l))]
        return { total: sum(lines.map((l) => read('G', '0', l, col) ?? ZERO)), deps: lines.map((l) => where('G', '0', l, col)) }
      }
      const curA = sumRange(1, 11)
      const fixA = sumRange(12, 30)
      const othA = sumRange(31, 35)
      const totA = curA.total.plus(fixA.total).plus(othA.total)
      const curL = sumRange(37, 45)
      const ltL = sumRange(46, 50)
      const totL = curL.total.plus(ltL.total)
      const totF = sumRange(52, 59)
      const totLF = totL.plus(totF.total)

      putCms('G', '0', '011.00', col, curA.total, { formula: 'Σ Current assets (L1–L10)', deps: curA.deps })
      putCms('G', '0', '030.00', col, fixA.total, { formula: 'Σ Fixed assets (L12–L29)', deps: fixA.deps })
      putCms('G', '0', '035.00', col, othA.total, { formula: 'Σ Other assets (L31–L34)', deps: othA.deps })
      putCms('G', '0', '036.00', col, totA, { formula: 'Total assets (L11 + L30 + L35)', deps: [where('G', '0', '011.00', col), where('G', '0', '030.00', col), where('G', '0', '035.00', col)] })
      putCms('G', '0', '045.00', col, curL.total, { formula: 'Σ Current liabilities (L37–L44)', deps: curL.deps })
      putCms('G', '0', '050.00', col, ltL.total, { formula: 'Σ Long-term liabilities (L46–L49)', deps: ltL.deps })
      putCms('G', '0', '051.00', col, totL, { formula: 'Total liabilities (L45 + L50)', deps: [where('G', '0', '045.00', col), where('G', '0', '050.00', col)] })
      putCms('G', '0', '059.00', col, totF.total, { formula: 'Σ Fund balances (L52–L58)', deps: totF.deps })
      putCms('G', '0', '060.00', col, totLF, { formula: 'Total liabilities & fund balances (L51 + L59)', deps: [where('G', '0', '051.00', col), where('G', '0', '059.00', col)] })
    }
  }

  // G-2 Part I & Part II
  const g2iCells = cms.cells('G-2', 'I')
  if (g2iCells.length > 0) {
    const g2iSubtotals = new Set(['010.00', '016.00', '017.00', '028.00'])
    const g2iLines = [...new Set(g2iCells.map(([l]) => l).filter((l) => !g2iSubtotals.has(l)))].sort()
    for (const line of g2iLines) {
      const c1 = read('G-2', 'I', line, '001.00') ?? ZERO
      const c2 = read('G-2', 'I', line, '002.00') ?? ZERO
      putCms('G-2', 'I', line, '003.00', c1.plus(c2), { formula: 'Inpatient (C1) + Outpatient (C2)', deps: [where('G-2', 'I', line, '001.00'), where('G-2', 'I', line, '002.00')] })
    }
    for (const col of ['001.00', '002.00', '003.00']) {
      const l10Lines = g2iLines.filter((l) => isLineInRange(l, 1, 10))
      const l16Lines = g2iLines.filter((l) => isLineInRange(l, 11, 16))
      const lOtherLines = g2iLines.filter((l) => isLineInRange(l, 18, 28))
      const s10 = sum(l10Lines.map((l) => read('G-2', 'I', l, col) ?? ZERO))
      const s16 = sum(l16Lines.map((l) => read('G-2', 'I', l, col) ?? ZERO))
      const s17 = s10.plus(s16)
      const sOther = sum(lOtherLines.map((l) => read('G-2', 'I', l, col) ?? ZERO))
      const s28 = s17.plus(sOther)
      if (!s10.isZero() || hasRaw('G-2', 'I', '010.00', col)) putCms('G-2', 'I', '010.00', col, s10, { formula: `Subtotal general inpatient routine (L1–L9 C${Number(col)})`, deps: l10Lines.map((l) => where('G-2', 'I', l, col)) })
      if (!s16.isZero() || hasRaw('G-2', 'I', '016.00', col)) putCms('G-2', 'I', '016.00', col, s16, { formula: `Subtotal intensive care (L11–L15 C${Number(col)})`, deps: l16Lines.map((l) => where('G-2', 'I', l, col)) })
      if (!s17.isZero() || hasRaw('G-2', 'I', '017.00', col)) putCms('G-2', 'I', '017.00', col, s17, { formula: `Total inpatient routine (L10 + L16 C${Number(col)})`, deps: [where('G-2', 'I', '010.00', col), where('G-2', 'I', '016.00', col)] })
      if (!s28.isZero() || hasRaw('G-2', 'I', '028.00', col)) putCms('G-2', 'I', '028.00', col, s28, { formula: `Total patient revenues (L17 + L18–L27 C${Number(col)})`, deps: [where('G-2', 'I', '017.00', col), ...lOtherLines.map((l) => where('G-2', 'I', l, col))] })
    }
  }
  const g2iiCells = cms.cells('G-2', 'II')
  if (g2iiCells.length > 0 && isFullA) {
    putCms('G-2', 'II', '029.00', '002.00', aColsTotals.c3, { formula: 'Carried from Worksheet A L200 C3', deps: [where('A', '0', '200.00', '003.00')] })
    const adds = sum(g2iiCells.filter(([l, c]) => c === '001.00' && isLineInRange(l, 30, 36)).map(([, , v]) => num(v) ?? ZERO))
    const deds = sum(g2iiCells.filter(([l, c]) => c === '001.00' && isLineInRange(l, 37, 43)).map(([, , v]) => num(v) ?? ZERO))
    putCms('G-2', 'II', '043.00', '002.00', aColsTotals.c3.plus(adds).minus(deds), {
      formula: 'L29 Operating expenses + Additions (L30–L35) − Deductions (L37–L42)',
      deps: [where('G-2', 'II', '029.00', '002.00')],
    })
  }

  // G-3 Statement of Revenues and Expenses
  const g3Cells = cms.cells('G-3', '0')
  const isFullG3 = g3Cells.some(([l]) => Number(l) >= 5)
  if (isFullG3) {
    const g2Rev = read('G-2', 'I', '028.00', '003.00')
    if (g2Rev !== null) {
      putCms('G-3', '0', '001.00', '001.00', g2Rev, { formula: 'Carried from Worksheet G-2 Part I L28 C3', deps: [where('G-2', 'I', '028.00', '003.00')] })
    }
    const g3L1 = read('G-3', '0', '001.00', '001.00') ?? ZERO
    const g3L2 = read('G-3', '0', '002.00', '001.00') ?? ZERO
    const g3L3 = g3L1.minus(g3L2)
    putCms('G-3', '0', '003.00', '001.00', g3L3, { formula: 'Total patient revenues (L1) − Contractual allowances (L2)', deps: [where('G-3', '0', '001.00', '001.00'), where('G-3', '0', '002.00', '001.00')] }, '', [k('G-3', '0', 1, 1)])
    const g3L4 = read('G-2', 'II', '043.00', '002.00') ?? (isFullA ? aColsTotals.c3 : (read('G-3', '0', '004.00', '001.00') ?? ZERO))
    const g3L4Dep = g2iiCells.length > 0 && isFullA ? where('G-2', 'II', '043.00', '002.00') : where('A', '0', '200.00', '003.00')
    putCms('G-3', '0', '004.00', '001.00', g3L4, { formula: 'Total operating expenses (from G-2 Part II L43 / Wkst A L200 C3)', deps: [g3L4Dep] }, '', [k('G-3', '0', 2, 1)])
    const g3L5 = g3L3.minus(g3L4)
    putCms('G-3', '0', '005.00', '001.00', g3L5, { formula: 'Net patient revenues (L3) − Total operating expenses (L4)', deps: [where('G-3', '0', '003.00', '001.00'), where('G-3', '0', '004.00', '001.00')] })
    const otherIncLines = [...new Set(g3Cells.filter(([l, c]) => c === '001.00' && isLineInRange(l, 6, 25)).map(([l]) => l))]
    const g3L25 = sum(otherIncLines.map((l) => read('G-3', '0', l, '001.00') ?? ZERO))
    putCms('G-3', '0', '025.00', '001.00', g3L25, { formula: 'Σ Other income (L6–L24.99)', deps: otherIncLines.map((l) => where('G-3', '0', l, '001.00')) })
    const g3L26 = g3L5.plus(g3L25)
    putCms('G-3', '0', '026.00', '001.00', g3L26, { formula: 'Net income from service to patients (L5) + Total other income (L25)', deps: [where('G-3', '0', '005.00', '001.00'), where('G-3', '0', '025.00', '001.00')] })
    const g3L28 = read('G-3', '0', '028.00', '001.00') ?? ZERO
    const g3L29 = g3L26.minus(g3L28)
    putCms('G-3', '0', '029.00', '001.00', g3L29, { formula: 'Total income (L26) − Total other expenses (L28)', deps: [where('G-3', '0', '026.00', '001.00')] }, '', [k('G-3', '0', 4, 1)])
  }

  return {
    ...(fullSettlement !== undefined ? { settlement: fullSettlement } : {}),
    ...(isFullA
      ? {
          totals: {
            aPre: canonical(aColsTotals.c3),
            aAdjusted: canonical(aColsTotals.c7),
            bAllocated: canonical(bTot24),
          },
        }
      : {}),
  }
}

export { ln, pad }
