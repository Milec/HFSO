// Worksheets B-1, B Part I, B Part II and B-2 — the full CMS-2552-10 step-down (PRM-II §4020-§4022).
//  • every general service column 1–23 and its subscripts (fragmented A&G 5.01-5.xx with 'A' reconciliation columns)
//  • B-1 accumulated-cost statistics for A&G (C4A + reconciliation), totals (first line), L202 cost, L203 UCM,
//    L204 capital cost, L205 capital UCM, L206/L207 NAHE post step-down amounts
//  • unit-cost-multiplier allocation with the residual to the highest share (§4000.1)
//  • negative general service pools left unallocated on line 201
//  • C25 (I&R elimination of columns 21/22 + B-2 code 1), C26, L118 / L200 / L201 / L202
//  • B Part II capital allocation (C0 direct capital, C1/C2 from Part I, C2A, columns 4+, education columns 19-23 via
//    line 200, C24/C25 (B-2 code 2)/C26)
import { k } from '../address'
import type { Dec } from '../decimal'
import { D, ZERO } from '../decimal'
import { allocateUcm, type CmsCtx, inRange, instancesOf, r6, rowsOf, total, yes } from './ctx'

const TOTAL_LINES = new Set(['118.00', '200.00', '201.00', '202.00', '203.00', '204.00', '205.00', '206.00', '207.00'])
const MODEL_CENTERS = new Set(['005.00', '030.00', '060.00'])

/** General service column codes on B-1 (1-23 and subscripts), in step-down order. */
const isPoolCol = (c: string) => /^\d{3}\.\d{2}$/.test(c) && Number(c) >= 1 && Number(c) < 24
const isAgCol = (c: string) => Number(c) >= 5 && Number(c) < 6
const reconCol = (c: string) => `05A.${c.slice(4)}`

export interface StepdownInput {
  /** Worksheet A column 7 net expenses by line (all cost centers). */
  aNet: Map<string, Dec>
  isFullA: boolean
}

export interface StepdownResult {
  lines: string[]
  bTot24: Dec
  /** Final B Part I column 26 by line. */
  c26: Map<string, Dec>
}

interface B2Adj { code: string; line: string; amount: Dec; dep: string }

function b2Adjustments(ctx: CmsCtx): B2Adj[] {
  const out: B2Adj[] = []
  for (const inst of instancesOf(ctx, 'B-2', '0')) {
    for (const [line, cols] of rowsOf(ctx, 'B-2', '0', inst)) {
      if (line === '200.00' || line === '201.00') continue
      const code = (cols.get('002.00') ?? '').trim()
      const target = (cols.get('003.00') ?? '').trim()
      const amount = ctx.read('B-2', '0', line, '004.00', inst)
      if (!code || !/^\d{1,3}(\.\d{1,2})?$/.test(target) || amount === null) continue
      const [i, f = ''] = target.split('.')
      out.push({ code, line: `${i.padStart(3, '0')}.${(f + '00').slice(0, 2)}`, amount, dep: ctx.where('B-2', '0', line, '004.00', inst) })
    }
  }
  return out
}

export function computeStepdown(ctx: CmsCtx, { aNet, isFullA }: StepdownInput): StepdownResult {
  const { read, hasRaw, where } = ctx
  const lineSet = new Set<string>(aNet.keys())
  for (const [line] of ctx.cms.cells('B', 'I')) if (!TOTAL_LINES.has(line)) lineSet.add(line)
  const lines = [...lineSet].sort()

  // ---- Column 0: Worksheet A column 7
  const running = new Map<string, Dec>()
  const received = new Map<string, string[]>()
  const cellsByCol = new Map<string, Map<string, Dec>>() // B Part I col → line → amount (excluding pool diagonal)
  const setCell = (col: string, line: string, v: Dec) => {
    if (!cellsByCol.has(col)) cellsByCol.set(col, new Map())
    cellsByCol.get(col)!.set(line, v)
  }
  for (const line of lines) {
    const c0 = aNet.get(line) ?? ZERO
    running.set(line, c0)
    setCell('000.00', line, c0)
    if (aNet.has(line) || hasRaw('B', 'I', line, '000.00')) {
      ctx.put('B', 'I', line, '000.00', c0, { formula: 'Carried from Worksheet A C7 net expenses', deps: [where('A', '0', line, '007.00')] }, '', MODEL_CENTERS.has(line) ? [k('B', 'I', line, 1)] : [])
    }
  }

  // ---- Pools in step-down order
  const poolCols = new Set<string>()
  for (const [, col] of ctx.cms.cells('B-1', '0')) if (isPoolCol(col)) poolCols.add(col)
  for (const [, col] of ctx.cms.cells('B', 'I')) if (isPoolCol(col)) poolCols.add(col)
  const pools = [...poolCols].sort()

  const b1Total = new Map<string, Dec>() // B-1 first-line statistic per pool
  const b1Stats = new Map<string, { line: string; stat: Dec; dep: string }[]>()
  const negativePools = new Set<string>()
  let c4aDone = false
  const c4a = new Map<string, Dec>()

  const emitC4A = () => {
    if (c4aDone) return
    c4aDone = true
    for (const line of lines) {
      const v = running.get(line) ?? ZERO
      c4a.set(line, v)
      setCell('04A.00', line, v)
      if (isFullA) ctx.emit('B', 'I', line, '04A.00', v, { formula: 'Subtotal after capital & employee benefits (C0 + C1 … C4)', deps: [where('B', 'I', line, '000.00'), ...(received.get(line) ?? [])] })
    }
  }

  for (const P of pools) {
    if (Number(P) >= 5) emitC4A()
    const poolCost = running.get(P) ?? ZERO
    const stats: { line: string; stat: Dec; dep: string }[] = []
    let blocked = false

    if (isAgCol(P)) {
      // B-1 accumulated-cost statistic = B Part I C4A + reconciliation column 5A (entered negative); −1 excludes.
      const rc = reconCol(P)
      const ownC4A = c4a.get(P) ?? ZERO
      if (isFullA && (hasRaw('B-1', '0', P, rc) || !ownC4A.isZero())) {
        ctx.put('B-1', '0', P, rc, ownC4A.neg(), { formula: `A&G costs not used as a statistic (−B Part I C4A line ${Number(P)})`, deps: [where('B', 'I', P, '04A.00')] })
      }
      let reconSum = ownC4A.neg()
      for (const line of lines) {
        if (line <= P || TOTAL_LINES.has(line)) continue
        const marker = read('B-1', '0', line, P)
        if (marker !== null && marker.eq(-1)) continue
        const recon = read('B-1', '0', line, rc) ?? ZERO
        if (inRange(line, 0, 118)) reconSum = reconSum.plus(recon)
        const acc = (c4a.get(line) ?? ZERO).plus(recon)
        const stat = acc.gt(0) ? acc : ZERO
        const deps = [where('B', 'I', line, '04A.00'), ...(hasRaw('B-1', '0', line, rc) ? [where('B-1', '0', line, rc)] : [])]
        if (isFullA) ctx.emit('B-1', '0', line, P, stat, { formula: `Accumulated cost: B Part I C4A + B-1 C${rc.replace(/^0+/, '')} reconciliation`, deps })
        if (stat.gt(0)) stats.push({ line, stat, dep: where('B-1', '0', line, P) })
      }
      if (isFullA && (hasRaw('B-1', '0', '118.00', rc) || !reconSum.isZero())) {
        ctx.put('B-1', '0', '118.00', rc, reconSum, { formula: `Σ B-1 C${rc.replace(/^0+/, '')} lines 1–117`, deps: [] })
      }
    } else {
      for (const line of lines) {
        if (line <= P || TOTAL_LINES.has(line)) continue
        const st = read('B-1', '0', line, P)
        if (st === null || st.isZero()) continue
        if (st.isNegative()) {
          ctx.structural.push({ code: 'B_NEG_STAT', address: where('B-1', '0', line, P), message: `Negative allocation statistic on B-1 line ${Number(line)} column ${Number(P)}`, values: { statistic: st.toString() } })
          blocked = true
          continue
        }
        stats.push({ line, stat: st, dep: where('B-1', '0', line, P) })
      }
    }
    b1Stats.set(P, stats)
    const totalStat = total(stats.map((s) => s.stat))
    b1Total.set(P, totalStat)
    if (isFullA && stats.length > 0) ctx.put('B-1', '0', P, P, totalStat, { formula: `Σ B-1 C${Number(P)} recipient statistics (total statistical base)`, deps: stats.map((s) => s.dep) })
    if (isFullA) {
      const s118 = total(stats.filter((s) => s.line < '118.00').map((s) => s.stat))
      ctx.emit('B-1', '0', '118.00', P, s118, { formula: `Σ B-1 C${Number(P)} statistics lines 1–117`, deps: stats.filter((s) => s.line < '118.00').map((s) => s.dep) })
    }

    const poolDeps = [where('B', 'I', P, '000.00'), ...(received.get(P) ?? [])]
    if (isFullA) ctx.put('B-1', '0', '202.00', P, poolCost, { formula: `Cost to allocate: B Part I line ${Number(P)} accumulated cost`, deps: poolDeps })

    if (poolCost.isNegative()) {
      // §4020: a general service center with a credit balance at the point it is allocated is not allocated.
      negativePools.add(P)
      running.set(P, ZERO)
      running.set('201.00', (running.get('201.00') ?? ZERO).plus(poolCost))
      setCell(P, '201.00', poolCost)
      ctx.put('B', 'I', P, P, poolCost, { formula: `Credit balance of line ${Number(P)} — not allocated`, deps: poolDeps })
      ctx.put('B', 'I', '201.00', P, poolCost, { formula: `Negative cost center line ${Number(P)} carried to line 201`, deps: [where('B', 'I', P, P)] })
      ctx.put('B', 'I', '202.00', P, poolCost, { formula: `Total of column ${Number(P)} (credit balance)`, deps: [where('B', 'I', '201.00', P)] })
      continue
    }
    if (blocked || poolCost.isZero() || totalStat.isZero()) {
      if (!poolCost.isZero() && totalStat.isZero() && !blocked) {
        ctx.structural.push({ code: 'B_UNRESOLVED', address: where('B-1', '0', P, P), message: `Pool line ${Number(P)} has cost ${poolCost.toString()} but no allocation statistics`, values: { cost: poolCost.toString(), statistic: '0' } })
      }
      continue
    }
    const ucm = r6(poolCost.div(totalStat))
    if (isFullA) ctx.put('B-1', '0', '203.00', P, ucm, { formula: `Unit cost multiplier round6(L202 ÷ L${Number(P)})`, deps: [where('B-1', '0', '202.00', P), where('B-1', '0', P, P)] })
    const amts = isFullA ? allocateUcm(poolCost, ucm, stats.map((s) => s.stat)) : allocateUcm(poolCost, poolCost.div(totalStat), stats.map((s) => s.stat))
    stats.forEach((s, i) => {
      const amt = amts[i]
      running.set(s.line, (running.get(s.line) ?? ZERO).plus(amt))
      setCell(P, s.line, amt)
      const key = where('B', 'I', s.line, P)
      received.set(s.line, [...(received.get(s.line) ?? []), key])
      ctx.put('B', 'I', s.line, P, amt, {
        formula: `round(B-1 C${Number(P)} statistic × L203 unit cost multiplier) (residual to highest share)`,
        deps: [s.dep, where('B-1', '0', '203.00', P)],
      }, '', P === '005.00' && (s.line === '030.00' || s.line === '060.00') ? [k('B', 'I', s.line, 2)] : [])
    })
    running.set(P, ZERO)
    ctx.put('B', 'I', P, P, poolCost, { formula: `Accumulated cost of line ${Number(P)} allocated in column ${Number(P)}`, deps: poolDeps })
    if (P === '005.00') ctx.mirror(k('B', 'I', P, 2), poolCost.neg(), { formula: `−Σ allocations out of pool L${Number(P)} (closes at zero)`, deps: [where('B', 'I', P, P)] })
    if (isFullA) ctx.put('B', 'I', '202.00', P, poolCost, { formula: `Total allocated from pool line ${Number(P)}`, deps: stats.map((s) => where('B', 'I', s.line, P)) })
  }
  emitC4A()

  // ---- Column 24 / 25 / 26
  const allLines = [...lines, ...(running.has('201.00') && !lines.includes('201.00') ? ['201.00'] : [])]
  const cah = yes(ctx.text('S-2', 'I', '105.00', '001.00'))
  const praLegacy = yes(ctx.text('S-2', 'I', '057.00', '001.00')) && !yes(ctx.text('S-2', 'I', '057.00', '002.00')) && !yes(ctx.text('S-2', 'I', '056.00', '001.00'))
  const eliminateIR = !cah && !praLegacy
  const b2 = b2Adjustments(ctx)
  const c26 = new Map<string, Dec>()
  const col24 = new Map<string, Dec>(), col25 = new Map<string, Dec>()
  for (const line of allLines) {
    if (TOTAL_LINES.has(line) && line !== '201.00') continue
    const c24 = running.get(line) ?? ZERO
    col24.set(line, c24)
    const ir = eliminateIR && Number(line) >= 24 ? (cellsByCol.get('021.00')?.get(line) ?? ZERO).plus(cellsByCol.get('022.00')?.get(line) ?? ZERO) : ZERO
    const adj = b2.filter((a) => a.code === '1' && a.line === line)
    // Filed C25 amounts not explained by the I&R elimination or B-2 (supporting-worksheet adjustments, or a direct
    // edit) are carried as an other post step-down adjustment so the column stays live as columns 21/22 change.
    const rawNum = (col: string) => { const t = ctx.text('B', 'I', line, col); return t !== null && /^-?\d*\.?\d+$/.test(t.trim()) ? new D(t.trim()) : ZERO }
    const explained = (eliminateIR && Number(line) >= 24 ? rawNum('021.00').plus(rawNum('022.00')).neg() : ZERO).plus(total(adj.map((a) => a.amount)))
    const other = !adj.length && ctx.hasRaw('B', 'I', line, '025.00') ? rawNum('025.00').minus(explained) : ZERO
    const c25 = ir.neg().plus(total(adj.map((a) => a.amount))).plus(other)
    col25.set(line, c25)
    const v26 = c24.plus(c25)
    c26.set(line, v26)
    if (!isFullA) continue
    ctx.emit('B', 'I', line, '024.00', c24, { formula: 'Subtotal: C4A + Σ step-down allocations C5–C23', deps: [where('B', 'I', line, '000.00'), ...(received.get(line) ?? [])] })
    const deps25 = [...(ir.isZero() ? [] : [where('B', 'I', line, '021.00'), where('B', 'I', line, '022.00')].filter((_, i) => cellsByCol.get(i ? '022.00' : '021.00')?.has(line))), ...adj.map((a) => a.dep)]
    ctx.emit('B', 'I', line, '025.00', c25, { formula: '−(I&R C21 + C22) + B-2 code 1 post step-down adjustments' + (other.isZero() ? '' : ' + other filed adjustment'), deps: deps25 })
    const deps26 = [where('B', 'I', line, '024.00'), ...(c25.isZero() ? [] : [where('B', 'I', line, '025.00')])]
    ctx.emit('B', 'I', line, '026.00', v26, { formula: 'Subtotal (C24) + Interns & residents / post step-down adjustments (C25)', deps: deps26 }, '', MODEL_CENTERS.has(line) ? [k('B', 'I', line, 3)] : [])
    if (MODEL_CENTERS.has(line) && !ctx.hasRaw('B', 'I', line, '026.00') && v26.isZero()) ctx.put('B', 'I', line, '026.00', v26, { formula: 'Subtotal (C24) + C25', deps: deps26 }, '', [k('B', 'I', line, 3)])
  }
  setColumn(cellsByCol, '024.00', col24)
  setColumn(cellsByCol, '025.00', col25)
  setColumn(cellsByCol, '026.00', c26)

  // ---- Totals L118 (lines 1–117), L202 (all lines incl. 200/201), per column
  let bTot24 = ZERO
  if (isFullA) {
    for (const [col, byLine] of cellsByCol) {
      const sub = [...byLine].filter(([l]) => l < '118.00')
      const all = [...byLine].filter(([l]) => !TOTAL_LINES.has(l) || l === '200.00' || l === '201.00')
      const s118 = total(sub.map(([, v]) => v))
      const s202 = total(all.map(([, v]) => v))
      if (col === '024.00') bTot24 = s202
      if (isPoolCol(col)) {
        ctx.emit('B', 'I', '118.00', col, s118, { formula: `Subtotal lines 1–117 C${col}`, deps: sub.map(([l]) => where('B', 'I', l, col)) })
        continue
      }
      if (ctx.cms.cells('B', 'I').some(([l]) => l === '118.00') || !s118.isZero()) {
        ctx.emit('B', 'I', '118.00', col, s118, { formula: `Subtotal lines 1–117 C${col}`, deps: sub.map(([l]) => where('B', 'I', l, col)) })
      }
      if (col === '201.00') continue
      ctx.emit('B', 'I', '202.00', col, s202, { formula: `Total C${col} (all lines incl. 200, 201)`, deps: all.map(([l]) => where('B', 'I', l, col)) })
    }
  } else {
    bTot24 = total([...col24.values()])
  }

  computePartII(ctx, { lines, pools, b1Stats, b1Total, negativePools, isFullA, b2 })
  computeNahe(ctx, { b1Total, b2 })
  return { lines, bTot24, c26 }
}

function setColumn(cellsByCol: Map<string, Map<string, Dec>>, col: string, m: Map<string, Dec>) {
  cellsByCol.set(col, new Map(m))
}

/** Worksheet B Part II — allocation of capital-related costs (§4021). */
function computePartII(
  ctx: CmsCtx,
  { lines, pools, b1Stats, b1Total, negativePools, isFullA, b2 }: {
    lines: string[]; pools: string[]; b1Stats: Map<string, { line: string; stat: Dec; dep: string }[]>; b1Total: Map<string, Dec>
    negativePools: Set<string>; isFullA: boolean; b2: B2Adj[]
  },
) {
  const { read, hasRaw, where } = ctx
  const hasPartII = ctx.cms.cells('B', 'II').length > 0 || ctx.cms.cells('B-1', '0').some(([l]) => l === '204.00')
  if (!hasPartII || !isFullA) return
  const capPools = pools.filter((p) => Number(p) < 4)
  const allocPools = pools.filter((p) => Number(p) >= 4)
  const running = new Map<string, Dec>()
  const received = new Map<string, string[]>()
  const byCol = new Map<string, Map<string, Dec>>()
  const setCell = (col: string, line: string, v: Dec) => {
    if (!byCol.has(col)) byCol.set(col, new Map())
    byCol.get(col)!.set(line, v)
  }
  const isCapPoolLine = (l: string) => capPools.includes(l)
  for (const line of lines) {
    if (isCapPoolLine(line) || Number(line) < 4) continue
    const c0 = read('B', 'II', line, '000.00') ?? ZERO
    if (!c0.isZero()) setCell('000.00', line, c0)
    let c2a = c0
    const deps: string[] = hasRaw('B', 'II', line, '000.00') ? [where('B', 'II', line, '000.00')] : []
    for (const cp of capPools) {
      const v = read('B', 'I', line, cp)
      if (v === null) continue
      ctx.emit('B', 'II', line, cp, v, { formula: `Carried from Worksheet B Part I C${Number(cp)}`, deps: [where('B', 'I', line, cp)] })
      setCell(cp, line, v)
      c2a = c2a.plus(v)
      deps.push(where('B', 'II', line, cp))
    }
    running.set(line, c2a)
    setCell('02A.00', line, c2a)
    ctx.emit('B', 'II', line, '02A.00', c2a, { formula: 'Direct capital (C0) + capital allocated from B Part I (C1–C3)', deps })
  }
  // Statistic on line 200 for education columns 19–23: Σ B-1 lines 30–117 and 190–194.
  for (const P of allocPools) {
    const cost = running.get(P) ?? ZERO
    const deps204 = [where('B', 'II', P, '02A.00'), ...(received.get(P) ?? [])]
    if (negativePools.has(P)) {
      // §4021 exceptions: not allocated on Part I → capital not allocated; carry to line 201.
      running.set(P, ZERO)
      running.set('201.00', (running.get('201.00') ?? ZERO).plus(cost))
      setCell(P, '201.00', cost)
      ctx.emit('B', 'II', '201.00', P, cost, { formula: `Capital of unallocated (credit balance) line ${Number(P)}`, deps: deps204 })
      continue
    }
    const stats = b1Stats.get(P) ?? []
    const totalStat = b1Total.get(P) ?? ZERO
    ctx.emit('B-1', '0', '204.00', P, cost, { formula: `Capital-related cost of line ${Number(P)} (B Part II C2A + capital received)`, deps: deps204 })
    if (cost.isZero() || totalStat.isZero()) continue
    const ucm = r6(cost.div(totalStat))
    ctx.put('B-1', '0', '205.00', P, ucm, { formula: `Capital unit cost multiplier round6(L204 ÷ L${Number(P)})`, deps: [where('B-1', '0', '204.00', P), where('B-1', '0', P, P)] })
    let recips = stats
    if (Number(P) >= 19 && Number(P) < 24) {
      const edu = stats.filter((s) => Number(s.line) < 24)
      const l200 = total(stats.filter((s) => inRange(s.line, 30, 118) || inRange(s.line, 190, 195)).map((s) => s.stat))
      if (hasRaw('B-1', '0', '200.00', P)) ctx.put('B-1', '0', '200.00', P, l200, { formula: `Σ B-1 C${Number(P)} lines 30–117 and 190–194 (capital cross-foot statistic)`, deps: [] })
      recips = l200.isZero() ? edu : [...edu, { line: '200.00', stat: l200, dep: where('B-1', '0', '200.00', P) }]
    }
    const amts = allocateUcm(cost, ucm, recips.map((s) => s.stat))
    recips.forEach((s, i) => {
      running.set(s.line, (running.get(s.line) ?? ZERO).plus(amts[i]))
      setCell(P, s.line, amts[i])
      received.set(s.line, [...(received.get(s.line) ?? []), where('B', 'II', s.line, P)])
      ctx.put('B', 'II', s.line, P, amts[i], { formula: `round(B-1 C${Number(P)} statistic × L205 capital unit cost multiplier)`, deps: [s.dep, where('B-1', '0', '205.00', P)] })
    })
    running.set(P, ZERO)
    ctx.put('B', 'II', P, P, cost, { formula: `Capital-related cost of line ${Number(P)} allocated (= B-1 L204)`, deps: [where('B-1', '0', '204.00', P)] })
    ctx.put('B', 'II', '202.00', P, cost, { formula: `Total capital allocated from line ${Number(P)}`, deps: recips.map((s) => where('B', 'II', s.line, P)) })
  }
  const lines24 = [...new Set([...lines.filter((l) => Number(l) >= 24 && !TOTAL_LINES.has(l)), ...(running.has('200.00') ? ['200.00'] : []), ...(running.has('201.00') ? ['201.00'] : [])])].sort()
  for (const line of lines24) {
    const c24 = running.get(line) ?? ZERO
    const adj = b2.filter((a) => a.code === '2' && a.line === line)
    const t25 = ctx.text('B', 'II', line, '025.00')
    const b2Sum = total(adj.map((a) => a.amount))
    const other = !adj.length && t25 !== null && /^-?\d*\.?\d+$/.test(t25.trim()) ? new D(t25.trim()).minus(b2Sum) : ZERO
    const c25 = b2Sum.plus(other)
    const c26 = c24.plus(c25)
    setCell('024.00', line, c24)
    if (!c25.isZero()) setCell('025.00', line, c25)
    setCell('026.00', line, c26)
    ctx.emit('B', 'II', line, '024.00', c24, { formula: 'C2A + Σ capital allocations C4–C23', deps: [where('B', 'II', line, '02A.00'), ...(received.get(line) ?? [])] })
    ctx.emit('B', 'II', line, '025.00', c25, { formula: 'B-2 code 2 post step-down adjustments', deps: adj.map((a) => a.dep) })
    ctx.emit('B', 'II', line, '026.00', c26, { formula: 'C24 + C25', deps: [where('B', 'II', line, '024.00'), ...(c25.isZero() ? [] : [where('B', 'II', line, '025.00')])] })
  }
  for (const [col, m] of byCol) {
    const sub = [...m].filter(([l]) => l < '118.00')
    const all = [...m]
    ctx.emit('B', 'II', '118.00', col, total(sub.map(([, v]) => v)), { formula: `Subtotal lines 1–117 C${col}`, deps: sub.map(([l]) => where('B', 'II', l, col)) })
    if (allocPools.includes(col)) continue
    ctx.emit('B', 'II', '202.00', col, total(all.map(([, v]) => v)), { formula: `Total C${col} (incl. lines 200, 201)`, deps: all.map(([l]) => where('B', 'II', l, col)) })
  }
}

/** B-1 lines 206/207: NAHE post step-down adjustment amount and unit cost multiplier (B-2 code 4). */
function computeNahe(ctx: CmsCtx, { b1Total, b2 }: { b1Total: Map<string, Dec>; b2: B2Adj[] }) {
  const byCol = new Map<string, B2Adj[]>()
  for (const a of b2.filter((x) => x.code === '4')) byCol.set(a.line, [...(byCol.get(a.line) ?? []), a])
  for (const [col, adjs] of byCol) {
    const amt = total(adjs.map((a) => a.amount.abs()))
    ctx.put('B-1', '0', '206.00', col, amt, { formula: 'Σ B-2 code 4 NAHE adjustments (positive)', deps: adjs.map((a) => a.dep) })
    const st = b1Total.get(col)
    if (st && !st.isZero()) ctx.put('B-1', '0', '207.00', col, r6(amt.div(st)), { formula: `NAHE unit cost multiplier round6(L206 ÷ L${Number(col)})`, deps: [ctx.where('B-1', '0', '206.00', col), ctx.where('B-1', '0', col, col)] })
  }
}
