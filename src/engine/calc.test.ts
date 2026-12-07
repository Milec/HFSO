import { describe, expect, it } from 'vitest'
import { k } from './address'
import { calculate, detectDrift } from './calc'
import { round2, round6, D } from './decimal'
import { setCell } from './report'
import { simulateImpact } from './updates'
import { calc, HOSP, load, pack, SNF } from '../test/fixtures'

describe('decimal rounding', () => {
  it('rounds half away from zero', () => {
    expect(round2(new D('1.005')).toFixed(2)).toBe('1.01')
    expect(round2(new D('-1.005')).toFixed(2)).toBe('-1.01')
    expect(round6(new D('0.4933335')).toFixed(6)).toBe('0.493334')
  })
})

describe('hospital fixture A0_100001_12312025.mcrx — smoke benchmarks', () => {
  const { parsed } = load(HOSP)
  const r = parsed.report
  const c = calc(r)
  const v = (key: string) => c.derived.get(key)
  it('A pre-adjustment 4000000, adjusted/B allocated 3950000', () => {
    expect(c.totals.aPre).toBe('4000000')
    expect(c.totals.aAdjusted).toBe('3950000')
    expect(c.totals.bAllocated).toBe('3950000')
  })
  it('B routine / ancillary 2470000 / 1480000; A&G pool closes at zero', () => {
    expect(v(k('B', 'I', 30, 3))).toBe('2470000')
    expect(v(k('B', 'I', 60, 3))).toBe('1480000')
    expect(v(k('B', 'I', 5, 3))).toBe('0')
  })
  it('C ratio 0.493333, D payable 295999.80', () => {
    expect(v(k('C', 'I', 60, 3))).toBe('0.493333')
    expect(v(k('D', 'I', 60, 3))).toBe('295999.8')
  })
  it('E line items and net settlement 175168.48', () => {
    expect(v(k('E', 'A', 3, 1))).toBe('26000')
    expect(v(k('E', 'A', 6, 1))).toBe('0.251875')
    expect(v(k('E', 'A', 8, 1))).toBe('12000')
    expect(v(k('E', 'A', 9, 1))).toBe('60000')
    expect(v(k('E', 'A', 12, 1))).toBe('71168.68')
    expect(v(k('E', 'A', 14, 1))).toBe('2065168.48')
    expect(v(k('E', 'A', 15, 1))).toBe('175168.48')
    expect(c.settlement).toBe('175168.48')
    expect(v(k('S', 'I', 1, 2))).toBe('175168.48')
  })
  it('G and Medicaid', () => {
    expect(v(k('G', '0', 4, 1))).toBe('50000')
    expect(v(k('G-3', '0', 4, 1))).toBe('580000')
    expect(v(k('MEDICAID', 'STATE', 9, 1))).toBe('605333.1')
    expect(v(k('MEDICAID', 'STATE', 10, 1))).toBe('1000000')
    expect(v(k('MEDICAID', 'STATE', 11, 1))).toBe('100000')
    expect(v(k('MEDICAID', 'STATE', 12, 1))).toBe('345333.1')
  })
  it('recomputation matches every imported derived snapshot (no drift)', () => {
    expect(detectDrift(r, c)).toEqual([])
  })
  it('audit exercise: +20000 ancillary other → B 1500000, CCR 0.5, payable +4000.20', () => {
    const r2 = setCell(r, k('A', '0', 60, 3), '340000')
    const c2 = calc(r2)
    expect(c2.derived.get(k('B', 'I', 60, 3))).toBe('1500000')
    expect(c2.derived.get(k('C', 'I', 60, 3))).toBe('0.5')
    expect(new D(c2.derived.get(k('D', 'I', 60, 3))!).minus(v(k('D', 'I', 60, 3))!).toFixed(2)).toBe('4000.20')
    expect(new D(c2.settlement!).minus(c.settlement!).toFixed(2)).toBe('4000.20')
  })
})

describe('SNF fixture A0_105001_12312025.mcrx — smoke benchmarks', () => {
  const r = load(SNF).parsed.report
  const c = calc(r)
  it('totals, B, C, D, E', () => {
    expect(c.totals.aPre).toBe('1700000')
    expect(c.totals.aAdjusted).toBe('1690000')
    expect(c.totals.bAllocated).toBe('1690000')
    expect(c.derived.get(k('B', 'I', 30, 3))).toBe('1412000')
    expect(c.derived.get(k('B', 'I', 44, 3))).toBe('278000')
    expect(c.derived.get(k('C', '0', 44, 3))).toBe('0.463333')
    expect(c.derived.get(k('D', 'I', 44, 3))).toBe('55599.96')
    expect(c.derived.get(k('E', 'II', 15, 1))).toBe('15999.96')
    expect(c.settlement).toBe('15999.96')
  })
  it('no drift against imported snapshots', () => {
    expect(detectDrift(r, c)).toEqual([])
  })
  it('SNF sensitivity is separate and never added to E1', () => {
    const s = calculate(r, pack('v2025.1'), { snfSensitivity: { base: '1000000', laborShare: '0.7' } })
    // 1000000 × 1.042 × (0.3 + 0.7 × 1.02) = 1056588.00
    expect(s.snfSensitivity?.value).toBe('1056588')
    expect(s.settlement).toBe('15999.96')
  })
})

describe('FY2026 rule pack impact', () => {
  it('hospital: E9 and E15 rise by exactly +11500.00; rollback restores baseline', () => {
    const r = load(HOSP).parsed.report
    const imp = simulateImpact(r, pack('v2025.1'), pack('v2026.1'))
    expect(imp.settlementDelta).toBe('11500')
    const e9 = imp.lines.find((l) => l.key === k('E', 'A', 9, 1))!
    expect(e9.before).toBe('60000')
    expect(e9.after).toBe('71500')
    expect(e9.delta).toBe('11500')
    expect(imp.after.settlement).toBe('186668.48')
    const back = simulateImpact(r, pack('v2026.1'), pack('v2025.1'))
    expect(back.after.settlement).toBe('175168.48')
    expect(back.after.derived.get(k('E', 'A', 9, 1))).toBe('60000')
  })
  it('hospital: v2025.2 (T20 REH demo) has no financial delta', () => {
    const r = load(HOSP).parsed.report
    expect(simulateImpact(r, pack('v2025.1'), pack('v2025.2')).settlementDelta).toBe('0')
  })
  it('SNF: no settlement delta under FY2026; sensitivity refreshes', () => {
    const r = load(SNF).parsed.report
    const imp = simulateImpact(r, pack('v2025.1'), pack('v2026.1'), { snfSensitivity: { base: '1000000', laborShare: '0.7' } })
    expect(imp.settlementDelta).toBe('0')
    // 1000000 × 1.032 × (0.3 + 0.7 × 1.04) = 1060896.00
    expect(imp.snfSensitivity?.after).toBe('1060896')
  })
  it('REH type 12 stops PPS projection only when the pack allows it', () => {
    const r = setCell(load(HOSP).parsed.report, k('S-2', 'I', 3, 4), '12')
    expect(calc(r, 'v2025.1').reh).toBe(false)
    const c2 = calc(r, 'v2025.2')
    expect(c2.reh).toBe(true)
    expect(c2.settlement).toBeNull()
  })
})

describe('calculation guards', () => {
  const r = load(HOSP).parsed.report
  it('missing required input propagates null', () => {
    const c = calc(setCell(r, k('E', 'A', 13, 1), null))
    expect(c.settlement).toBeNull()
  })
  it('zero total statistic with nonzero pool is unresolved', () => {
    const r2 = setCell(setCell(r, k('B-1', '0', 30, 1), '0'), k('B-1', '0', 60, 1), '0')
    const c = calc(r2)
    expect(c.structural.some((s) => s.code === 'B_UNRESOLVED')).toBe(true)
    expect(c.derived.get(k('B', 'I', 60, 3))).toBeNull()
    expect(c.settlement).toBeNull()
  })
  it('rounding residual goes to the last positive-statistic recipient and totals conserve', () => {
    const r2 = setCell(setCell(r, k('B-1', '0', 30, 1), '1'), k('B-1', '0', 60, 1), '2')
    const c = calc(r2)
    expect(c.derived.get(k('B', 'I', 30, 2))).toBe('316666.67')
    expect(c.derived.get(k('B', 'I', 60, 2))).toBe('633333.33')
    expect(c.totals.bAllocated).toBe(c.totals.aAdjusted)
  })
  it('self-transfer A-6 rows are rejected', () => {
    const c = calc(setCell(r, k('A-6', '0', 1, 2), '030.00'))
    expect(c.structural.some((s) => s.code === 'A6_INVALID')).toBe(true)
  })
})
