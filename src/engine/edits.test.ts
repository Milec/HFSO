import { describe, expect, it } from 'vitest'
import { k } from './address'
import { ackHash, EDIT_CATALOG, isAcknowledged, normalizeSheetPart, pruneAcks, runEdits, summarizeBySheet } from './edits'
import { setCell, setHeader } from './report'
import { calc, HOSP, load, pack, SNF } from '../test/fixtures'
import type { CostReport } from './types'

const edits = (r: CostReport, id = r.header.rulePack) => runEdits(r, calc(r, id), pack(id))
const codes = (r: CostReport, id?: string) => edits(r, id).map((f) => `${f.level}:${f.code}`).sort()

describe('CMS regulation-only edit catalog', () => {
  it('uses only CMS Table 6, CFR or chapter-gate edit codes', () => {
    expect(EDIT_CATALOG.every((e) => /^(?:[12][0-9]{4}[A-Z]?|4[0-9]{2}\.[0-9]+-[A-Z]+|CH49-.+)$/.test(e.code))).toBe(true)
  })
  it('hospital fixture ships with officer certification (413.24-CERT) and balance sheet (20000G)', () => {
    expect(codes(load(HOSP).parsed.report)).toEqual(['I:413.24-CERT', 'II:20000G'])
  })
  it('confirming certification and setting G L3 = 13000000 clears both', () => {
    let r = load(HOSP).parsed.report
    r = setCell(r, k('S', 'I', 1, 1), 'true')
    r = setCell(r, k('G', '0', 3, 1), '13000000')
    expect(codes(r)).toEqual([])
  })
  it('SNF fixture raises Chapter 49 CMS-2540-24 filing gate across all fiscal-year packs', () => {
    const r = load(SNF).parsed.report
    expect(codes(r)).toEqual(['GATE:CH49-2540-24'])
    expect(codes(setHeader(r, { rulePack: 'FY2026' }), 'FY2026')).toEqual(['GATE:CH49-2540-24'])
    expect(codes(setHeader(r, { rulePack: 'FY2027' }), 'FY2027')).toEqual(['GATE:CH49-2540-24'])
  })
})

describe('individual CMS regulatory edits', () => {
  const base = load(HOSP).parsed.report
  const has = (r: CostReport, code: string, id?: string) => edits(r, id).find((f) => f.code === code)

  it('10200S FYB ≥ FYE (hospital)', () => {
    const f = has(setHeader(base, { fyb: '2026-01-01' }), '10200S')
    expect(f?.level).toBe('I')
    expect(f?.address).toBe(k('S-2', 'I', 20, 1))
  })
  it('10250S identification & REH FYB ≥ 2023-01-01 gating (Ch. 40 T20)', () => {
    expect(has(setCell(base, k('S-2', 'I', 3, 7), 'X'), '10250S')?.address).toBe(k('S-2', 'I', 3, 7))
    expect(has(setCell(base, k('S-2', 'I', 3, 3), '417'), '10250S')).toBeTruthy()
    const reh = setCell(base, k('S-2', 'I', 3, 4), '12')
    expect(has(reh, '10250S', 'FY2025')).toBeUndefined()
    const rehPre2023 = setCell(reh, k('S-2', 'I', 20, 1), '2022-01-01')
    expect(has(rehPre2023, '10250S', 'FY2025')).toBeTruthy()
  })
  it('413.24-SYNC header differs from S-2 projection', () => {
    const r = { ...base, header: { ...base.header, providerName: 'Other' } }
    expect(has(r, '413.24-SYNC')?.address).toBe(k('S-2', 'I', 3, 1))
  })
  it('412.106-DSH payer days exceed total and DSH ratios outside [0, 1]', () => {
    expect(has(setCell(base, k('S-3', 'I', 1, 4), '30000'), '412.106-DSH')?.level).toBe('I')
    expect(has(setCell(base, k('E', 'A', 7, 1), '1.5'), '412.106-DSH')?.address).toBe(k('E', 'A', 7, 1))
  })
  it('10400A invalid A-6 transfer', () => {
    expect(has(setCell(base, k('A-6', '0', 1, 3), '-5'), '10400A')?.address).toBe(k('A-6', '0', 1, 3))
    expect(has(setCell(base, k('A-6', '0', 1, 2), '099.00'), '10400A')).toBeTruthy()
  })
  it('20000A A-8 without basis', () => {
    expect(has(setCell(base, k('A-8', '0', 1, 3), ''), '20000A')?.level).toBe('II')
  })
  it('10000B negative B-1 statistic', () => {
    expect(has(setCell(base, k('B-1', '0', 30, 1), '-1'), '10000B')?.address).toBe(k('B-1', '0', 30, 1))
  })
  it('413.53-CCR zero gross charges with positive cost', () => {
    expect(has(setCell(base, k('C', 'I', 60, 2), '0'), '413.53-CCR')).toBeTruthy()
  })
  it('413.89-BD negative bad debt & 412.105-IME FTE with zero beds', () => {
    expect(has(setCell(base, k('E', 'A', 2, 1), '-1'), '413.89-BD')).toBeTruthy()
    expect(has(setCell(base, k('E', 'A', 11, 1), '0'), '412.105-IME')?.address).toBe(k('E', 'A', 11, 1))
  })
  it('447.272-UPL Medicaid UPL headroom & DSH third-party payer documentation', () => {
    expect(has(setCell(base, k('MEDICAID', 'STATE', 8, 1), '2000000'), '447.272-UPL')).toBeTruthy()
    const noSrc = setCell(base, k('MEDICAID', 'STATE', 13, 1), '')
    expect(has(noSrc, '447.272-UPL', 'FY2026')?.address).toBe(k('MEDICAID', 'STATE', 13, 1))
  })
})

describe('sheet badge normalization & hash-bound Level II acknowledgments', () => {
  it('maps -CMS findings to their Navigator worksheet entries while keeping component instances separate', () => {
    expect(normalizeSheetPart('0-CMS')).toBe('0')
    expect(normalizeSheetPart('I-CMS')).toBe('I')
    expect(normalizeSheetPart('0-CMS-A6000E0')).toBe('0-CMS-A6000E0')
    const summary = summarizeBySheet([
      { code: '10000C', level: 'I', address: 'C/I-CMS/030.00/006.00', values: {}, source: 'Table 6', message: 'neg', remediation: '' },
      { code: '20000G', level: 'II', address: 'G/0-CMS/036.00/001.00', values: {}, source: 'Table 6', message: 'bal', remediation: '' },
    ])
    expect(summary.get('C/I')).toEqual({ I: 1, II: 0 })
    expect(summary.get('G/0')).toEqual({ I: 0, II: 1 })
  })
  it('acknowledgment is invalidated when offending values change on recalculation', () => {
    const r = load(HOSP).parsed.report
    const f = edits(r).find((x) => x.code === '20000G')!
    const acks = { [ackHash('FY2025', f)]: { hash: ackHash('FY2025', f), reason: 'Reviewed', at: 'now' } }
    expect(isAcknowledged(acks, 'FY2025', f)).toBe(true)
    const r2 = setCell(r, k('G', '0', 1, 1), '22000100')
    const f2 = edits(r2).find((x) => x.code === '20000G')!
    expect(isAcknowledged(acks, 'FY2025', f2)).toBe(false)
    expect(pruneAcks(acks, 'FY2025', edits(r2))).toEqual({})
    expect(isAcknowledged(acks, 'FY2026', f)).toBe(false)
  })
})
