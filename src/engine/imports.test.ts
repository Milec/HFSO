import { describe, expect, it } from 'vitest'
import { k } from './address'
import { applyAai, applyPsr, previewAai, previewPsr } from './imports'
import { applyOverlay, baseDigest, newOverlay, parseOverlayDom, serializeOverlay } from './mcax'
import { loadBytes } from './mcrx'
import { getValue, setCell } from './report'
import { BUNDLED_PACKS, diffPacks, latestForScenario, validatePack, validatePackSet } from './rulepack'
import { parseXml } from './xml'
import { calc, HOSP, load, pack, sampleText, SNF } from '../test/fixtures'

const TB = sampleText('sample_trial_balance.csv')
const PSR = sampleText('sample_psr_summary.csv')

describe('AAI trial balance import', () => {
  it('hospital: zero deltas, ignores other provider, balanced control total', () => {
    const r = load(HOSP).parsed.report
    const p = previewAai(TB, r)
    expect(p.headerError).toBeNull()
    expect(p.errors).toEqual([])
    expect(p.ignoredProviders).toEqual([{ ccn: '105001', count: 6 }])
    expect(p.deltas.every((d) => d.delta === '0')).toBe(true)
    expect(p.control).toEqual({ fileNet: '4000000', mappedTotal: '4000000', balanced: true })
    expect(p.identical).toBe(true)
    const applied = applyAai(r, p)
    expect(calc(applied).settlement).toBe('172225.91')
    // idempotent reimport
    expect(previewAai(TB, applied).identical).toBe(true)
  })
  it('SNF: zero deltas', () => {
    const p = previewAai(TB, load(SNF).parsed.report)
    expect(p.deltas.every((d) => d.delta === '0')).toBe(true)
    expect(p.canApply).toBe(true)
  })
  it('apply replaces the full bucket and shows per-center deltas', () => {
    const r = load(HOSP).parsed.report
    const tb = TB.replace('100001,6160,ANC,Ancillary supplies and contracted services,other,320000.00,0.00', '100001,6160,ANC,Ancillary supplies and contracted services,other,340000.00,0.00')
    const p = previewAai(tb, r)
    expect(p.deltas.find((d) => d.key === k('A', '0', 60, 3))?.delta).toBe('20000')
    const a = applyAai(r, p)
    expect(getValue(a, k('A', '0', 60, 3))).toBe('340000')
    expect(calc(a).derived.get(k('C', 'I', 60, 3))).toBe('0.5')
  })
  it('rejects >2 fractional digits, negatives, duplicates and unmapped values', () => {
    const r = load(HOSP).parsed.report
    const bad = 'ccn,account,department,description,expense_type,debit,credit\n100001,1,ADM,x,salary,1.001,0\n100001,2,ADM,x,salary,-1,0\n100001,3,ADM,x,salary,1,0\n100001,3,ADM,x,salary,1,0\n100001,4,XYZ,x,salary,1,0\n'
    const p = previewAai(bad, r)
    expect(p.errors.length).toBe(3)
    expect(p.unmapped).toEqual(['department "XYZ"'])
    expect(p.canApply).toBe(false)
    expect(() => applyAai(r, p)).toThrow()
    expect(previewAai('a,b\n1,2', r).headerError).toMatch(/Expected header/)
  })
})

describe('PS&R summary import', () => {
  it('hospital: charges +10000 and payments +5000 before apply; atomic selected apply', () => {
    const r = load(HOSP).parsed.report
    const p = previewPsr(PSR, r)
    expect(p.selectedReportId).toBe('PSR-DEMO-HOSP-20260220')
    const v = Object.fromEntries(p.lines.map((l) => [l.metric, l.variance]))
    expect(v).toEqual({ medicare_days: '0', part_b_ancillary_charges: '10000', interim_payments: '5000' })
    expect(p.unmatched.length).toBe(3)
    const a = applyPsr(r, p, ['interim_payments'])
    expect(getValue(a, k('E', 'A', 13, 1))).toBe('1895000')
    expect(getValue(a, k('D', 'I', 60, 1))).toBe('600000')
    expect(calc(a).settlement).toBe('167225.91')
  })
  it('SNF: zero variance', () => {
    const p = previewPsr(PSR, load(SNF).parsed.report)
    expect(p.lines.map((l) => l.variance)).toEqual(['0', '0', '0'])
  })
  it('requires selection among multiple report IDs and rejects duplicate metrics', () => {
    const r = load(HOSP).parsed.report
    const multi = PSR + '100001,2025-01-01,2025-12-31,PSR-B,HOSP,medicare_days,1\n'
    const p = previewPsr(multi, r)
    expect(p.selectedReportId).toBeNull()
    expect(p.canApply).toBe(false)
    expect(previewPsr(multi, r, 'PSR-B').lines.length).toBe(1)
    const dup = PSR + '100001,2025-01-01,2025-12-31,PSR-DEMO-HOSP-20260220,HOSP,medicare_days,1\n'
    expect(previewPsr(dup, r).errors.length).toBe(1)
  })
})

describe('.mcax audit overlay', () => {
  const r = load(HOSP).parsed.report
  it('digest is stable, excludes derived cells and normalizes decimals', () => {
    const d = baseDigest(r)
    expect(d).toMatch(/^[0-9a-f]{64}$/)
    expect(baseDigest(setCell(r, k('E', 'A', 15, 1), '1'))).toBe(d)
    expect(baseDigest(setCell(r, k('E', 'A', 13, 1), '1890000.00'))).toBe(d)
    expect(baseDigest(setCell(r, k('E', 'A', 13, 1), '1890001'))).not.toBe(d)
  })
  it('serializes, parses and applies ordered changes atomically with recalculation', () => {
    const o = newOverlay(r)
    o.changes.push(
      { address: { sheet: 'A', part: '0', line: '060.00', col: '003.00' }, expected: '320000', replacement: '330000', reason: 'Auditor: unrecorded supplies' },
      { address: { sheet: 'A', part: '0', line: '060.00', col: '003.00' }, expected: '330000', replacement: '340000', reason: 'Auditor: second invoice' },
    )
    const xml = serializeOverlay(o)
    expect(xml).toContain('urn:mcrw:audit:1')
    const l = loadBytes('audit.mcax', new TextEncoder().encode(xml))
    expect(l.type).toBe('audit')
    const parsed = parseOverlayDom(parseXml(xml))
    expect(parsed).toEqual(o)
    const res = applyOverlay(r, parsed)
    expect(res.conflicts).toEqual([])
    expect(calc(res.adjusted!).settlement).toBe('176226.11')
    expect(getValue(r, k('A', '0', 60, 3))).toBe('320000') // base untouched
  })
  it('reports diverged baselines, digest mismatch and derived targets as conflicts', () => {
    const o = newOverlay(r)
    o.changes.push({ address: { sheet: 'A', part: '0', line: '060.00', col: '003.00' }, expected: '1', replacement: '2', reason: 'x' })
    o.changes.push({ address: { sheet: 'E', part: 'A', line: '015.00', col: '001.00' }, expected: null, replacement: '2', reason: 'x' })
    const res = applyOverlay(r, o)
    expect(res.adjusted).toBeNull()
    expect(res.conflicts.length).toBe(2)
    const other = applyOverlay(setCell(r, k('E', 'A', 13, 1), '1'), newOverlay(r))
    expect(other.conflicts.some((c) => /digest/.test(c.message))).toBe(true)
  })
})

describe('rule packs', () => {
  it('bundled packs validate as a set covering FY 2025 – FY 2027 CMS Final Rules', () => {
    const v = validatePackSet(BUNDLED_PACKS)
    expect(v.errors).toEqual([])
    expect(v.packs.map((p) => p.id)).toEqual(['FY2025', 'FY2026', 'FY2027'])
    expect(v.packs.every((p) => p.mode === 'cms-regulation')).toBe(true)
  })
  it('custom pack validation: exact keys, ranges, targets, sources, same-ID digest', () => {
    const good = { ...pack('FY2027'), id: 'custom.1', supersedes: 'FY2027' }
    expect(validatePack(good).ok).toBe(true)
    expect(validatePack({ ...good, extra: 1 }).errors.join()).toMatch(/unknown key "extra"/)
    expect(validatePack({ ...good, mode: 'demo' }).errors.join()).toMatch(/cms-regulation/)
    expect(validatePack({ ...good, rates: { ...good.rates, fmap: '1.5' } }).errors.join()).toMatch(/fmap/)
    expect(validatePack({ ...good, rates: { ...good.rates, imeMultiplier: '0' } }).errors.join()).toMatch(/positive/)
    expect(validatePack({ ...good, formulaChanges: [{ target: 'EVAL', summary: 'x', sources: ['MD'] }] }).ok).toBe(false)
    expect(validatePack({ ...good, sources: ['NOPE'] }).ok).toBe(false)
    expect(validatePack({ ...good, rates: { ...good.rates, ucPool: '1e10' } }).ok).toBe(false)
    expect(validatePackSet([...BUNDLED_PACKS, { ...pack('FY2025'), title: 'changed' }]).errors.join()).toMatch(/digest mismatch/)
    expect(validatePackSet([...BUNDLED_PACKS, pack('FY2025')]).ok).toBe(true)
  })
  it('scenario selection and diff across FY2025, FY2026, FY2027', () => {
    expect(latestForScenario(BUNDLED_PACKS, '2025-06-30')?.id).toBe('FY2025')
    expect(latestForScenario(BUNDLED_PACKS, '2025-10-01')?.id).toBe('FY2026')
    expect(latestForScenario(BUNDLED_PACKS, '2026-10-01')?.id).toBe('FY2027')
    const d = diffPacks(pack('FY2025'), pack('FY2026'))
    expect(d.rates.filter((x) => x.changed).map((x) => x.key)).toEqual(['ucPool', 'ucFactor2', 'snfPpsUpdateFactor', 'snfLaborShare'])
    expect(d.flags.filter((x) => x.changed)).toEqual([])
  })
})
