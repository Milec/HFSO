import { describe, expect, it } from 'vitest'
import { k } from './address'
import { ackHash, isAcknowledged, pruneAcks, runEdits } from './edits'
import { setCell, setHeader } from './report'
import { calc, HOSP, load, pack, SNF } from '../test/fixtures'
import type { CostReport } from './types'

const edits = (r: CostReport, id = r.header.rulePack) => runEdits(r, calc(r, id), pack(id))
const codes = (r: CostReport, id?: string) => edits(r, id).map((f) => `${f.level}:${f.code}`).sort()

describe('Level I / II edits on fixtures', () => {
  it('hospital ships with exactly the two documented local edits', () => {
    expect(codes(load(HOSP).parsed.report)).toEqual(['I:HFSO-1000S', 'II:HFSO-2050G'])
  })
  it('confirming certification and setting G L3 = 13000000 clears both', () => {
    let r = load(HOSP).parsed.report
    r = setCell(r, k('S', 'I', 1, 1), 'true')
    r = setCell(r, k('G', '0', 3, 1), '13000000')
    expect(codes(r)).toEqual([])
  })
  it('SNF fixture: no Level I/II, but the Chapter 49 filing gate is raised independent of pack', () => {
    const r = load(SNF).parsed.report
    expect(codes(r)).toEqual(['GATE:GATE-CH49'])
    expect(codes(setHeader(r, { rulePack: 'v2026.1' }), 'v2026.1')).toEqual(['GATE:GATE-CH49'])
  })
})

describe('individual edits', () => {
  const base = load(HOSP).parsed.report
  const has = (r: CostReport, code: string, id?: string) => edits(r, id).find((f) => f.code === code)
  it('10200S FYB ≥ FYE (hospital)', () => {
    const f = has(setHeader(base, { fyb: '2026-01-01' }), '10200S')
    expect(f?.level).toBe('I')
    expect(f?.address).toBe(k('S-2', 'I', 20, 1))
  })
  it('10250S identification subset incl. REH flag gating', () => {
    expect(has(setCell(base, k('S-2', 'I', 3, 7), 'X'), '10250S')?.address).toBe(k('S-2', 'I', 3, 7))
    expect(has(setCell(base, k('S-2', 'I', 3, 3), '417'), '10250S')).toBeTruthy()
    const reh = setCell(base, k('S-2', 'I', 3, 4), '12')
    expect(has(reh, '10250S', 'v2025.1')).toBeTruthy()
    expect(has(setHeader(reh, { rulePack: 'v2025.2' }), '10250S', 'v2025.2')).toBeUndefined()
  })
  it('HFSO-1015S header differs from S-2 projection', () => {
    const r = { ...base, header: { ...base.header, providerName: 'Other' } }
    expect(has(r, 'HFSO-1015S')?.address).toBe(k('S-2', 'I', 3, 1))
  })
  it('HFSO-1020S days exceed total (Level II)', () => {
    expect(has(setCell(base, k('S-3', 'I', 1, 4), '30000'), 'HFSO-1020S')?.level).toBe('II')
  })
  it('HFSO-1050A invalid A-6 transfer', () => {
    expect(has(setCell(base, k('A-6', '0', 1, 3), '-5'), 'HFSO-1050A')?.address).toBe(k('A-6', '0', 1, 3))
    expect(has(setCell(base, k('A-6', '0', 1, 2), '099.00'), 'HFSO-1050A')).toBeTruthy()
  })
  it('HFSO-2010A A-8 without basis', () => {
    expect(has(setCell(base, k('A-8', '0', 1, 3), ''), 'HFSO-2010A')?.level).toBe('II')
  })
  it('HFSO-1100B negative statistic', () => {
    expect(has(setCell(base, k('B-1', '0', 30, 1), '-1'), 'HFSO-1100B')?.address).toBe(k('B-1', '0', 30, 1))
  })
  it('HFSO-1200C zero gross charges with positive cost; HFSO-2020C CCR > 1', () => {
    expect(has(setCell(base, k('C', 'I', 60, 2), '0'), 'HFSO-1200C')).toBeTruthy()
    expect(has(setCell(base, k('C', 'I', 60, 2), '1000000'), 'HFSO-2020C')?.level).toBe('II')
  })
  it('HFSO-1300E negative bad debt; FTE with zero beds', () => {
    expect(has(setCell(base, k('E', 'A', 2, 1), '-1'), 'HFSO-1300E')).toBeTruthy()
    expect(has(setCell(base, k('E', 'A', 11, 1), '0'), 'HFSO-1300E')?.address).toBe(k('E', 'A', 11, 1))
  })
  it('HFSO-1310E reports only the first invalid address', () => {
    const r = setCell(setCell(base, k('E', 'A', 13, 1), null), k('E', 'A', 1, 1), null)
    const f = edits(r).filter((x) => x.code === 'HFSO-1310E')
    expect(f.length).toBe(1)
    expect(f[0].address).toBe(k('E', 'A', 1, 1))
    expect(has(setCell(base, k('E', 'A', 7, 1), '1.5'), 'HFSO-1310E')?.address).toBe(k('E', 'A', 7, 1))
  })
  it('HFSO-2100M UPL proposal over headroom; payer review flag under FY2026', () => {
    expect(has(setCell(base, k('MEDICAID', 'STATE', 8, 1), '2000000'), 'HFSO-2100M')).toBeTruthy()
    const noSrc = setHeader(setCell(base, k('MEDICAID', 'STATE', 13, 1), ''), { rulePack: 'v2026.1' })
    expect(has(noSrc, 'HFSO-2100M', 'v2026.1')?.address).toBe(k('MEDICAID', 'STATE', 13, 1))
    expect(has(setHeader(setCell(base, k('MEDICAID', 'STATE', 13, 1), ''), {}), 'HFSO-2100M', 'v2025.1')).toBeUndefined()
  })
})

describe('hash-bound Level II acknowledgments', () => {
  it('acknowledgment is invalidated when offending values change on recalculation', () => {
    const r = load(HOSP).parsed.report
    const f = edits(r).find((x) => x.code === 'HFSO-2050G')!
    const acks = { [ackHash('v2025.1', f)]: { hash: ackHash('v2025.1', f), reason: 'Reviewed', at: 'now' } }
    expect(isAcknowledged(acks, 'v2025.1', f)).toBe(true)
    const r2 = setCell(r, k('G', '0', 1, 1), '22000100')
    const f2 = edits(r2).find((x) => x.code === 'HFSO-2050G')!
    expect(isAcknowledged(acks, 'v2025.1', f2)).toBe(false)
    expect(pruneAcks(acks, 'v2025.1', edits(r2))).toEqual({})
    // pack change also invalidates
    expect(isAcknowledged(acks, 'v2026.1', f)).toBe(false)
  })
})
