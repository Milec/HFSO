// Full-chain recalculation — docs/FEATURES_SPEC.md "Cell catalog and calculation order".
// Pure function of (report inputs, rule pack): A → B → C/D → E/S, with G and Medicaid on their own upstream cells.
import { k, LINECOL_RE, pad, shortAddress } from './address'
import { catalogFor, lookupCell, profileOf } from './catalog'
import { canonical, D, dec, type Dec, round2, round6, sum, ZERO } from './decimal'
import { rowLines } from './report'
import type { RulePack, RateKey } from './rulepack'
import { cmsView } from './cmsView'
import { calculateFullCms2552 } from './cmsCalc'
import type { Cell, CostReport } from './types'

export interface Provenance {
  formula: string
  deps: string[]
  rates?: { name: RateKey; value: string }[]
  note?: string
}

export interface StructuralIssue {
  code: 'A6_INVALID' | 'A8_ORPHAN' | 'B_NEG_STAT' | 'B_UNRESOLVED' | 'B_TOTAL' | 'C_ZERO_DENOM' | 'C_NEG_CHARGES' | 'IME_BEDS' | 'REH'
  address: string
  message: string
  values: Record<string, string | null>
}

export interface SnfSensitivityInput {
  base: string
  laborShare: string
}

export interface CalcResult {
  packId: string
  derived: Map<string, string | null>
  prov: Map<string, Provenance>
  structural: StructuralIssue[]
  settlement: string | null
  reh: boolean
  snfSensitivity: { value: string | null; formula: string } | null
  totals: { aPre: string | null; aAdjusted: string | null; bAllocated: string | null }
}

type NN<T> = { [K in keyof T]: NonNullable<T[K]> }
/** Apply f only when every operand is populated; missing inputs propagate null. */
function ap<T extends (Dec | null)[]>(xs: [...T], f: (...a: NN<T>) => Dec | null): Dec | null {
  return xs.every((x) => x !== null) ? f(...(xs as unknown as NN<T>)) : null
}

export interface CalcOptions {
  snfSensitivity?: SnfSensitivityInput | null
}

export function calculate(report: CostReport, pack: RulePack, opts: CalcOptions = {}): CalcResult {
  const form = report.header.form
  const p = profileOf(form)
  const H = p.isHospital
  const derived = new Map<string, string | null>()
  const prov = new Map<string, Provenance>()
  const structural: StructuralIssue[] = []
  const rate = (r: RateKey) => new D(pack.rates[r])

  // Raw values for every cell (catalog role decides editability; derived snapshots are ignored as inputs).
  const raw = new Map<string, string | null>()
  const cellAt = new Map<string, Cell>()
  for (const c of report.cells) {
    const key = k(c.sheet, c.part, c.line, c.col)
    raw.set(key, c.value)
    cellAt.set(key, c)
  }
  const inputDec = (key: string): Dec | null => {
    const def = lookupCell(form, key)
    if (def && def.role !== 'input') return null
    return dec(raw.get(key) ?? null)
  }
  const inputText = (key: string): string | null => raw.get(key) ?? null
  const vals = new Map<string, Dec | null>()
  const get = (key: string): Dec | null => (vals.has(key) ? (vals.get(key) as Dec | null) : inputDec(key))
  const put = (key: string, v: Dec | null, pv: Provenance) => {
    vals.set(key, v)
    derived.set(key, v === null ? null : canonical(v))
    prov.set(key, pv)
  }
  const sumAll = (xs: (Dec | null)[]): Dec | null => (xs.every((x) => x !== null) ? sum(xs as Dec[]) : null)
  const A = (line: string, col: number) => k('A', '0', line, col)
  const centerLines = p.centers.map((c) => c.line)
  const normLine = (s: string | null): string | null => {
    if (s === null) return null
    const t = s.trim()
    if (LINECOL_RE.test(t)) return t
    if (/^\d{1,3}(\.\d{1,2})?$/.test(t)) return pad(t)
    return t
  }

  // ---- A: trial balance → reclass → adjustments
  for (const line of centerLines) {
    const s = get(A(line, 2)), o = get(A(line, 3))
    put(A(line, 4), ap([s, o], (s, o) => s.plus(o)), { formula: 'Salaries + Other', deps: [A(line, 2), A(line, 3)] })
  }
  const incoming = new Map<string, Dec[]>(), outgoing = new Map<string, Dec[]>()
  const a6Deps = new Map<string, string[]>()
  // Rows projected from a CMS filing may reference any Worksheet A line the filing reports. Those outside the
  // engine's cost center model are out of scope for this calculation, not defects; CMS rules validate them.
  const filedALines = cmsView(report).aLines
  const projected = (key: string) => !!cellAt.get(key)?.cmsKey
  const outOfScope = (line: string | null) => !!line && !centerLines.includes(line) && filedALines.has(line)
  for (const ln of rowLines(report, 'A-6', '0')) {
    const fromKey = k('A-6', '0', ln, 1), toKey = k('A-6', '0', ln, 2), amtKey = k('A-6', '0', ln, 3)
    const from = normLine(inputText(fromKey)), to = normLine(inputText(toKey)), amt = inputDec(amtKey)
    if (projected(fromKey) || projected(toKey) || projected(amtKey)) {
      // A filed reclassification line may carry only "other" cost (no salary amount) or out-of-model centers.
      if (amt === null || amt.lte(0) || outOfScope(from) || outOfScope(to)) continue
    }
    const problems: string[] = []
    if (amt === null || amt.lte(0)) problems.push('amount must be positive')
    if (from !== null && from === to) problems.push('self-transfer')
    if (!from || !centerLines.includes(from)) problems.push(`from center "${from ?? ''}" absent`)
    if (!to || !centerLines.includes(to)) problems.push(`to center "${to ?? ''}" absent`)
    if (problems.length) {
      structural.push({
        code: 'A6_INVALID', address: problems[0].startsWith('amount') ? amtKey : problems[0] === 'self-transfer' || problems[0].startsWith('from') ? fromKey : toKey,
        message: `A-6 line ${Number(ln)} rejected: ${problems.join('; ')}`,
        values: { from: inputText(fromKey), to: inputText(toKey), amount: raw.get(amtKey) ?? null },
      })
      continue
    }
    incoming.set(to!, [...(incoming.get(to!) ?? []), amt!])
    outgoing.set(from!, [...(outgoing.get(from!) ?? []), amt!])
    for (const c of [from!, to!]) a6Deps.set(c, [...(a6Deps.get(c) ?? []), amtKey])
  }
  const adj = new Map<string, Dec[]>()
  const a8Deps = new Map<string, string[]>()
  for (const ln of rowLines(report, 'A-8', '0')) {
    const cKey = k('A-8', '0', ln, 1), amtKey = k('A-8', '0', ln, 2)
    const c = normLine(inputText(cKey)), amt = inputDec(amtKey)
    // Filed A-8 lines without a Worksheet A reference (A-7 capital, A-8-1/A-8-2/A-8-3 transfers) or with an
    // out-of-model reference are validated by the CMS rules in edits.ts.
    if ((projected(amtKey) || projected(cKey)) && (!c || !centerLines.includes(c))) continue
    if (!c || !centerLines.includes(c)) {
      structural.push({ code: 'A8_ORPHAN', address: cKey, message: `A-8 line ${Number(ln)} references absent center "${c ?? ''}"`, values: { center: c } })
      continue
    }
    if (amt === null) continue
    adj.set(c, [...(adj.get(c) ?? []), amt])
    a8Deps.set(c, [...(a8Deps.get(c) ?? []), amtKey])
  }
  for (const line of centerLines) {
    const net = sum(incoming.get(line) ?? []).minus(sum(outgoing.get(line) ?? []))
    put(A(line, 5), net, { formula: 'Σ incoming A-6 − Σ outgoing A-6 (empty set = 0)', deps: a6Deps.get(line) ?? [] })
    const c4 = get(A(line, 4))
    put(A(line, 6), c4 === null ? null : c4.plus(net), { formula: 'Unadjusted (C4) + Net reclass (C5)', deps: [A(line, 4), A(line, 5)] })
    const a8 = sum(adj.get(line) ?? [])
    put(A(line, 7), a8, { formula: 'Σ signed A-8 adjustments for center (empty set = 0)', deps: a8Deps.get(line) ?? [] })
    const c6 = get(A(line, 6))
    put(A(line, 8), c6 === null ? null : c6.plus(a8), { formula: 'Post-reclass (C6) + Net adjustment (C7)', deps: [A(line, 6), A(line, 7)] })
  }

  // ---- B / B-1 step-down
  const B = (line: string, col: number) => k('B', 'I', line, col)
  const cost = new Map<string, Dec | null>()
  for (const line of centerLines) {
    const v = get(A(line, 8))
    cost.set(line, v)
    put(B(line, 1), v, { formula: 'A C8 adjusted expense', deps: [A(line, 8)] })
  }
  const transfer = new Map<string, Dec>(centerLines.map((l) => [l, ZERO]))
  const transferDeps = new Map<string, string[]>()
  const unresolved = new Set<string>()
  const pools = [p.agLine]
  for (const pool of pools) {
    const poolCost = cost.get(pool) ?? null
    const recipients = centerLines.slice(centerLines.indexOf(pool) + 1)
    const stats: { line: string; stat: Dec }[] = []
    let blocked = poolCost === null
    for (const r of recipients) {
      const sKey = k('B-1', '0', r, 1)
      const st = inputDec(sKey)
      if (st === null) continue
      if (st.isNegative()) {
        structural.push({ code: 'B_NEG_STAT', address: sKey, message: `Negative allocation statistic on B-1 line ${Number(r)}`, values: { statistic: canonical(st) } })
        blocked = true
        continue
      }
      stats.push({ line: r, stat: st })
    }
    const total = sum(stats.map((s) => s.stat))
    if (!blocked && poolCost !== null && total.isZero()) {
      if (!poolCost.isZero()) {
        structural.push({ code: 'B_UNRESOLVED', address: k('B-1', '0', recipients[0] ?? pool, 1), message: `Pool at line ${Number(pool)} has cost ${canonical(poolCost)} but zero total statistic`, values: { cost: canonical(poolCost), statistic: '0' } })
        blocked = true
      }
    }
    if (blocked) {
      unresolved.add(pool)
      for (const r of recipients) unresolved.add(r)
      continue
    }
    if (poolCost === null || total.isZero()) continue
    const positive = stats.filter((s) => s.stat.gt(0)).sort((a, b) => (a.line < b.line ? -1 : 1))
    const lastLine = positive[positive.length - 1]?.line
    let allocated = ZERO
    for (const s of positive) {
      if (s.line === lastLine) continue
      const a = round2(poolCost.times(s.stat).div(total))
      allocated = allocated.plus(a)
      transfer.set(s.line, transfer.get(s.line)!.plus(a))
      cost.set(s.line, cost.get(s.line)?.plus(a) ?? null)
    }
    if (lastLine) {
      const residual = poolCost.minus(allocated)
      transfer.set(lastLine, transfer.get(lastLine)!.plus(residual))
      cost.set(lastLine, cost.get(lastLine)?.plus(residual) ?? null)
      allocated = poolCost
    }
    transfer.set(pool, transfer.get(pool)!.minus(allocated))
    cost.set(pool, poolCost.minus(allocated))
    for (const s of stats) transferDeps.set(s.line, [k('B-1', '0', s.line, 1), B(pool, 1)])
    transferDeps.set(pool, stats.map((s) => k('B-1', '0', s.line, 1)))
  }
  for (const line of centerLines) {
    const isU = unresolved.has(line)
    const c1 = get(B(line, 1))
    put(B(line, 2), isU || c1 === null ? null : transfer.get(line)!, {
      formula: line === p.agLine
        ? '−Σ allocations out of A&G pool (pool closes at zero)'
        : 'round2(A&G pool × statistic ÷ Σ statistics); rounding residual to last positive-statistic recipient',
      deps: transferDeps.get(line) ?? [], note: isU ? 'Unresolved pool — blocks dependent calculations' : undefined,
    })
    put(B(line, 3), isU ? null : cost.get(line) ?? null, { formula: 'Adjusted direct (C1) + A&G transfer (C2)', deps: [B(line, 1), B(line, 2)] })
  }
  const aAdjTotal = centerLines.map((l) => get(A(l, 8)))
  const bTotal = centerLines.map((l) => get(B(l, 3)))
  const aAdjusted = sumAll(aAdjTotal)
  const bAllocated = sumAll(bTotal)
  if (aAdjusted && bAllocated && !aAdjusted.eq(bAllocated))
    structural.push({ code: 'B_TOTAL', address: B(p.ancillaryLine, 3), message: 'Allocated total differs from adjusted A total', values: { a: canonical(aAdjusted), b: canonical(bAllocated) } })
  const aPreVals = centerLines.map((l) => get(A(l, 4)))

  // ---- C cost-to-charge ratio
  const anc = p.ancillaryLine
  const C = (col: number) => k('C', p.cPart, anc, col)
  const bAnc = get(B(anc, 3))
  const c1 = bAnc === null ? null : D.max(ZERO, bAnc)
  put(C(1), c1, {
    formula: 'max(0, B C3 ancillary post-allocation cost)', deps: [B(anc, 3)],
    note: bAnc !== null && bAnc.isNegative() ? `Excluded credit cost ${canonical(bAnc)} reported separately` : undefined,
  })
  const charges = inputDec(C(2))
  let ccr: Dec | null = null
  let ccrNote: string | undefined
  if (c1 !== null && charges !== null) {
    if (charges.isNegative()) {
      structural.push({ code: 'C_NEG_CHARGES', address: C(2), message: 'Gross charges are negative', values: { charges: canonical(charges) } })
    } else if (charges.gt(0)) ccr = round6(c1.div(charges))
    else if (c1.isZero()) ccrNote = 'Cost and charges both zero — ratio undefined (no division edit)'
    else structural.push({ code: 'C_ZERO_DENOM', address: C(2), message: 'Positive allocated cost with zero gross charges', values: { cost: canonical(c1), charges: '0' } })
  }
  put(C(3), ccr, { formula: 'round6(C1 ÷ C2) when C2 > 0', deps: [C(1), C(2)], note: ccrNote })

  // ---- D apportionment
  const Dk = (col: number) => k('D', 'I', anc, col)
  const progCharges = inputDec(Dk(1))
  let dCost: Dec | null = null
  if (progCharges !== null) {
    if (ccr !== null) dCost = round2(progCharges.times(ccr))
    else if (progCharges.isZero() && c1 !== null && c1.isZero() && charges !== null && charges.isZero()) dCost = ZERO
    else if (progCharges.gt(0) && charges !== null && charges.isZero() && c1 !== null)
      structural.push({ code: 'C_ZERO_DENOM', address: C(2), message: 'Program ancillary charges positive with zero gross charges', values: { programCharges: canonical(progCharges), charges: '0' } })
  }
  put(Dk(2), dCost, { formula: 'round2(Program charges (D C1) × saved CCR (C C3))', deps: [Dk(1), C(3)] })
  put(Dk(3), dCost === null || progCharges === null ? null : D.min(dCost, progCharges), { formula: 'min(Apportioned cost, Program charges)', deps: [Dk(2), Dk(1)] })

  // ---- E settlement
  const E = (line: number) => k('E', p.ePart, line, 1)
  const e1 = get(E(1)), e2 = get(E(2)), e13 = get(E(13))
  put(E(3), e2 === null ? null : round2(e2.times(rate('badDebtRate'))), { formula: 'round2(E2 × badDebtRate)', deps: [E(2)], rates: [{ name: 'badDebtRate', value: pack.rates.badDebtRate }] })
  const dPay = get(Dk(3))
  put(E(16), dPay, { formula: 'Σ D C3 payable', deps: [Dk(3)] })
  let addOns: Dec | null = ZERO
  let reh = false
  if (H) {
    const ptype = (inputText(k('S-2', 'I', 3, 4)) ?? '').trim()
    const fyb = inputText(k('S-2', 'I', 20, 1)) ?? report.header.fyb
    reh = ptype === '12' && pack.flags.allowReh && !!pack.contexts.rehFybFrom && fyb >= pack.contexts.rehFybFrom
    const e4 = get(E(4)), e5 = get(E(5)), e7 = get(E(7)), e10 = get(E(10)), e11 = get(E(11)), e17 = get(E(17))
    const days = inputDec(k('S-3', 'I', 1, 2))
    put(E(6), ap([e4, e5, days], (e4, e5, days) => (days.gt(0) ? e4.plus(e5.div(days)) : null)), {
      formula: 'E4 SSI fraction + E5 ÷ S-3 C2 total days (diagnostic; does not alter E7)', deps: [E(4), E(5), k('S-3', 'I', 1, 2)],
    })
    const eligible = e7 !== null && e7.gt(0)
    const rehNote = reh ? 'PPS settlement unavailable for REH (provider type 12)' : undefined
    put(E(8), reh ? null : ap([e1, e7], (e1, e7) => (eligible ? round2(e1.times(e7).times(rate('traditionalDshShare'))) : ZERO)), {
      formula: 'round2(E1 × E7 × traditionalDshShare) when E7 > 0, else 0', deps: [E(1), E(7)],
      rates: [{ name: 'traditionalDshShare', value: pack.rates.traditionalDshShare }], note: rehNote,
    })
    put(E(9), reh ? null : e7 !== null && e17 !== null ? (eligible ? round2(rate('ucPool').times(rate('ucFactor2')).times(e17)) : ZERO) : null, {
      formula: 'round2(ucPool × ucFactor2 × E17) for eligible hospital (E7 > 0), else 0', deps: [E(17), E(7)],
      rates: [{ name: 'ucPool', value: pack.rates.ucPool }, { name: 'ucFactor2', value: pack.rates.ucFactor2 }], note: rehNote,
    })
    let ime: Dec | null = null
    if (!reh && e1 !== null && e10 !== null) {
      if (e10.isZero()) ime = ZERO
      else if (e11 !== null && e11.gt(0))
        ime = round2(e1.times(rate('imeMultiplier')).times(new D(1).plus(e10.div(e11)).pow(new D('0.405')).minus(1)))
      else if (e10.gt(0))
        structural.push({ code: 'IME_BEDS', address: E(11), message: 'Resident FTEs positive with nonpositive available beds', values: { fte: canonical(e10), beds: e11 === null ? null : canonical(e11) } })
    }
    put(E(12), ime, {
      formula: 'round2(E1 × imeMultiplier × ((1 + E10 ÷ E11)^0.405 − 1)); 0 when FTE = 0', deps: [E(1), E(10), E(11)],
      rates: [{ name: 'imeMultiplier', value: pack.rates.imeMultiplier }], note: rehNote,
    })
    const e8 = get(E(8)), e9 = get(E(9)), e12 = get(E(12))
    addOns = ap([e8, e9, e12], (e8, e9, e12) => e8.plus(e9).plus(e12))
    if (reh) structural.push({ code: 'REH', address: k('S-2', 'I', 3, 4), message: 'REH provider type: PPS settlement projection unavailable', values: { type: ptype } })
  }
  const e3 = get(E(3))
  const e14 = reh ? null : ap([e1, e3, dPay, addOns], (e1, e3, dPay, addOns) => e1.plus(e3).plus(dPay).plus(addOns))
  put(E(14), e14, {
    formula: H ? 'E1 + E3 + E16 + E8 + E9 + E12' : 'E1 + E3 + E16', deps: H ? [E(1), E(3), E(16), E(8), E(9), E(12)] : [E(1), E(3), E(16)],
    note: reh ? 'PPS settlement unavailable for REH' : undefined,
  })
  const e15 = e14 !== null && e13 !== null ? e14.minus(e13) : null
  put(E(15), e15, { formula: 'Included gross payable (E14) − Interim payments (E13)', deps: [E(14), E(13)] })
  put(k('S', 'I', 1, 2), e15, { formula: 'Carried from E L15 balance due', deps: [E(15)] })

  let snfSensitivity: CalcResult['snfSensitivity'] = null
  if (!H) {
    const base = dec(opts.snfSensitivity?.base), ls = dec(opts.snfSensitivity?.laborShare) ?? rate('snfLaborShare')
    const formula = `round2(base × ${pack.rates.snfPpsUpdateFactor} × ((1 − laborShare) + laborShare × ${pack.rates.snfWageIndex}))`
    snfSensitivity = {
      formula,
      value: base && ls ? canonical(round2(base.times(rate('snfPpsUpdateFactor')).times(new D(1).minus(ls).plus(ls.times(rate('snfWageIndex')))))) : null,
    }
  }

  // ---- G financial statements
  const G = (l: number) => k('G', '0', l, 1)
  const g1 = get(G(1)), g2 = get(G(2)), g3 = get(G(3))
  put(G(4), ap([g1, g2, g3], (g1, g2, g3) => g1.minus(g2).minus(g3)), { formula: 'Assets − Liabilities − Equity', deps: [G(1), G(2), G(3)] })
  const r1 = get(k('G-2', '0', 1, 1)), r2 = get(k('G-2', '0', 1, 2))
  const G3 = (l: number) => k('G-3', '0', l, 1)
  put(G3(1), ap([r1, r2], (r1, r2) => r1.minus(r2)), { formula: 'G-2 gross revenue − contractual deductions', deps: [k('G-2', '0', 1, 1), k('G-2', '0', 1, 2)] })
  put(G3(2), sumAll(aPreVals), { formula: 'Σ A C4 unadjusted expense (pre-Medicare-adjustment basis)', deps: centerLines.map((l) => A(l, 4)) })
  const n1 = get(G3(1)), n2 = get(G3(2)), n3 = get(G3(3))
  put(G3(4), ap([n1, n2, n3], (n1, n2, n3) => n1.minus(n2).plus(n3)), { formula: 'Net patient revenue − Operating expense + Other net income', deps: [G3(1), G3(2), G3(3)] })

  // ---- Medicaid
  const M = (l: number) => k('MEDICAID', 'STATE', l, 1)
  const m3 = get(M(3))
  put(M(12), m3 !== null && ccr !== null ? round2(m3.times(ccr)) : null, { formula: 'round2(L3 Medicaid ancillary charges × saved CCR)', deps: [M(3), C(3)] })
  if (H) {
    const m12 = get(M(12)), m14 = get(M(14)), m4 = get(M(4)), m15 = get(M(15)), m5 = get(M(5))
    put(M(9), ap([m12, m14, m4, m15, m5], (m12, m14, m4, m15, m5) => D.max(ZERO, m12.plus(m14).minus(m4).minus(m15).plus(m5))), {
      formula: 'max(0, L12 + L14 − L4 − L15 + L5)', deps: [M(12), M(14), M(4), M(15), M(5)],
    })
  }
  const m6 = get(M(6)), m7 = get(M(7)), m8 = get(M(8))
  put(M(10), ap([m6, m7], (m6, m7) => D.max(ZERO, m6.times(rate('uplCapFactor')).minus(m7))), {
    formula: 'max(0, L6 × uplCapFactor − L7)', deps: [M(6), M(7)], rates: [{ name: 'uplCapFactor', value: pack.rates.uplCapFactor }],
  })
  const m10 = get(M(10))
  put(M(11), ap([m8, m10], (m8, m10) => round2(D.min(m8, m10).times(rate('fmap')))), {
    formula: 'round2(min(L8, L10) × fmap)', deps: [M(8), M(10)], rates: [{ name: 'fmap', value: pack.rates.fmap }],
  })

  // Ensure every derived catalog cell has an entry.
  for (const def of catalogFor(form).cells.values()) if (def.role === 'derived' && !derived.has(def.key)) derived.set(def.key, null)

  // Full CMS-2552-10 calculation over all CMS coordinates when CMS filing data is present.
  const full = calculateFullCms2552(report, pack, derived, prov, structural)

  return {
    packId: pack.id, derived, prov, structural, reh, snfSensitivity,
    settlement: full.settlement !== undefined ? full.settlement : (e15 === null ? null : canonical(e15)),
    totals: full.totals ?? {
      aPre: sumAll(aPreVals) ? canonical(sumAll(aPreVals)!) : null,
      aAdjusted: aAdjusted ? canonical(aAdjusted) : null,
      bAllocated: bAllocated ? canonical(bAllocated) : null,
    },
  }
}

/** Value of any cell for display: derived from calc, else the stored input. */
export function cellValue(report: CostReport, calc: CalcResult, key: string): string | null {
  if (calc.derived.has(key)) return calc.derived.get(key) ?? null
  const c = report.cells.find((x) => k(x.sheet, x.part, x.line, x.col) === key)
  return c ? c.value : null
}

/** All calc keys that share the exact same Provenance object (e.g. CMS + engine mirror keys). */
export function cellAliases(calc: CalcResult, key: string): Set<string> {
  const aliases = new Set<string>([key])
  const selfProv = calc.prov.get(key)
  if (selfProv) {
    for (const [k2, p] of calc.prov.entries()) {
      if (p === selfProv) aliases.add(k2)
    }
  }
  return aliases
}

/** Direct upstream (fedBy) and downstream (feedsInto) formula lineage for any cell. */
export function cellLineage(calc: CalcResult, key: string): { fedBy: string[]; feedsInto: string[] } {
  const selfProv = calc.prov.get(key)
  const aliases = cellAliases(calc, key)
  const fedBy = [...new Set(selfProv?.deps ?? [])].filter((d) => !aliases.has(d))
  const seenProv = new Set<Provenance>()
  if (selfProv) seenProv.add(selfProv)
  const feedsInto: string[] = []
  for (const [target, p] of calc.prov.entries()) {
    if (aliases.has(target) || seenProv.has(p)) continue
    if (!p.deps.some((d) => aliases.has(d))) continue
    seenProv.add(p)
    feedsInto.push(target)
  }
  return { fedBy, feedsInto }
}

/** Imported derived snapshots that disagree with recomputation (inspector drift). */
export function detectDrift(report: CostReport, calc: CalcResult): { key: string; label: string; imported: string | null; computed: string | null }[] {
  const out: { key: string; label: string; imported: string | null; computed: string | null }[] = []
  for (const c of report.cells) {
    const key = k(c.sheet, c.part, c.line, c.col)
    const def = lookupCell(report.header.form, key)
    if (!def || def.role !== 'derived' || def.kind !== 'decimal') continue
    const computed = calc.derived.get(key) ?? null
    const imported = c.value === null ? null : (dec(c.value) ? canonical(dec(c.value)!) : c.value)
    if (imported !== computed) out.push({ key, label: `${shortAddress(key)} ${def.label}`, imported: c.value, computed })
  }
  return out
}

/** Report with known derived cells updated from the calculation (used on workspace export). */
export function withDerived(report: CostReport, calc: CalcResult): CostReport {
  const seen = new Set<string>()
  const cells = report.cells.map((c) => {
    const key = k(c.sheet, c.part, c.line, c.col)
    const def = lookupCell(report.header.form, key)
    if (def?.role === 'derived' && calc.derived.has(key)) {
      seen.add(key)
      return { ...c, kind: def.kind, role: def.role, value: calc.derived.get(key) ?? null }
    }
    return c
  })
  for (const [key, v] of calc.derived) {
    if (seen.has(key)) continue
    if (v === null) continue
    const def = lookupCell(report.header.form, key)
    if (!def) continue
    const [sheet, part, line, col] = key.split('/')
    cells.push({ sheet, part, line, col, kind: def.kind, role: 'derived', value: v })
  }
  cells.sort((a, b) => (k(a.sheet, a.part, a.line, a.col) < k(b.sheet, b.part, b.line, b.col) ? -1 : 1))
  return { ...report, cells }
}
