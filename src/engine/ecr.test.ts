import { describe, expect, it } from 'vitest'
import { k } from './address'
import { lookupWkshtCd } from './cmsWorksheets'
import { ecrToReport, julianToIso, looksLikeEcr, parseEcr, srcKey, wireNumeric } from './ecr'
import { getValue } from './report'
import { calc, HOSP, load, sampleText } from '../test/fixtures'
import { SAMPLES } from '../data/samples'

const ECR = sampleText('sample_hospital_2552_10.ecr')

/** Build a fixed-width Type 2/3 record from parts (one-based layout). */
function rec(type: '2' | '3', code: string, line: string, sub: string, col: string, subcol: string, payload: string) {
  return `${type}${code}  ${line.padStart(3)}${sub.padStart(2)}${col.padStart(3)}${subcol.padStart(2)}${payload}`
}
const num = (v: string) => v.padStart(16)
const alpha = (v: string) => v.padEnd(36)

describe('CMS ECR fixed-width parser — sample_hospital_2552_10.ecr', () => {
  const file = parseEcr(ECR, 'sample_hospital_2552_10.ecr')

  it('parses the Type 1 header with Julian dates, form digit and spec date', () => {
    const h = file.header!
    expect(file.crlf).toBe(true)
    expect(h.ccn).toBe('100001')
    expect(h.fybJulian).toBe('2025001')
    expect(h.fyb).toBe('2025-01-01')
    expect(h.fye).toBe('2025-12-31')
    expect(h.form).toBe('CMS-2552-10')
    expect(h.vendorCode).toBe('X00')
    expect(h.equipment).toBe('P')
    expect(h.softwareVersion).toBe('001')
    expect(h.created).toBe('2026-03-01')
    expect(h.specDate).toBe('2025365')
    expect(h.creationTime).toBe('14:30')
    expect(h.continuation.map((c) => c.recordNo)).toEqual(['4'])
  })

  it('counts Type 1–4 records and parses exact coordinates', () => {
    expect(file.counts).toEqual({ type1: 2, type2: 8, type3: 65, type4: 0, other: 0 })
    expect(file.diagnostics.filter((d) => d.level === 'error')).toEqual([])
    expect(file.diagnostics.some((d) => /No Type 4 integrity trailer/.test(d.message))).toBe(true)
    const sub = file.data.find((r) => r.wkshtCd === 'E00A18A' && r.lineBase === '035')!
    expect(sub.line).toBe('035.01')
    expect(sub.col).toBe('001.00')
    expect(sub.valueType).toBe('numeric')
    expect(sub.value).toBe('0.000010000')
    const neg = file.data.find((r) => r.wkshtCd === 'A800000' && r.col === '002.00')!
    expect(neg.value).toBe('-50000')
    const ccn = file.data.find((r) => r.wkshtCd === 'S200001' && r.line === '003.00' && r.col === '002.00')!
    expect(ccn.valueType).toBe('alpha') // numeric-looking identifier stays alpha
    expect(ccn.value).toBe('100001')
    const ptype = file.data.find((r) => r.wkshtCd === 'S200001' && r.line === '003.00' && r.col === '004.00')!
    expect(ptype.valueType).toBe('numeric')
    const label = file.labels.find((r) => r.wkshtCd === 'A000000' && r.lineBase === '030')!
    expect(label.costCenterCode).toBe('03000')
    expect(label.value).toBe('ADULTS & PEDIATRICS')
    expect(srcKey(label)).toBe('A000000 L030.00 C000.00')
  })

  it('imports into worksheets and reproduces the 172225.91 net Medicare settlement', () => {
    const imp = ecrToReport(file)
    expect(imp.headerErrors).toEqual([])
    expect(imp.diagnostics.filter((d) => d.level === 'error')).toEqual([])
    const r = imp.report!
    expect(r.header).toMatchObject({ ccn: '100001', form: 'CMS-2552-10', fyb: '2025-01-01', fye: '2025-12-31', mac: '01112', state: 'CA', providerName: 'CYPRESS VALLEY MEDICAL CENTER', status: 'A0', rulePack: 'FY2025' })
    expect(imp.sourceStatus).toBe('1')
    const c = calc(r, 'FY2025')
    expect(c.settlement).toBe('172225.91')
    expect(getValue(r, k('A-6', '0', 1, 1))).toBe('030.00')
    expect(getValue(r, k('A-6', '0', 1, 2))).toBe('060.00')
    expect(getValue(r, k('A-8', '0', 1, 1))).toBe('005.00')
    expect(getValue(r, k('E', 'A', 4, 1))).toBe('0.08')
    expect(getValue(r, k('E', 'A', 17, 1))).toBe('0.00001')
    expect(getValue(r, k('S-2', 'I', 3, 5))).toBe('2007-10-01')
    expect(getValue(r, k('S-2', 'I', 3, 4))).toBe('1')
    expect(getValue(r, k('S-3', 'I', 1, 2))).toBe('32000')
    expect(getValue(r, k('S', 'I', 1, 1))).toBe('false') // certification remains unconfirmed
    // Every input cell matches the XML fixture except the uppercase wire text.
    const xml = load(HOSP).parsed.report
    const xc = calc(xml)
    expect(c.settlement).toBe(xc.settlement)
    for (const cell of r.cells) {
      const key = `${cell.sheet}/${cell.part}/${cell.line}/${cell.col}`
      const want = getValue(xml, key)
      // Free-text labels differ by design (uppercase CMS wording); identifiers and amounts must agree.
      if (cell.kind === 'text' && !key.startsWith('S-2/')) continue
      expect(cell.value?.toUpperCase(), key).toBe(want?.toUpperCase())
    }
  })

  it('retains unmapped records and Type 2 labels for inspection', () => {
    const imp = ecrToReport(file)
    const reasons = imp.unmapped.map((u) => `${srcKey(u.record)} → ${u.reason}`)
    expect(reasons.some((s) => s.startsWith('B10000* ') && s.includes('Heading'))).toBe(true)
    expect(reasons.some((s) => s.startsWith('S000001 L001.00 C001.00'))).toBe(true)
    expect(reasons.some((s) => s.startsWith('A6000A0 L001.00 C001.00'))).toBe(true)
    expect(imp.labels).toHaveLength(8)
    expect(imp.mapped.length + imp.unmapped.length).toBe(73)
  })

  it('bundles real CMS HCRIS hospital filings for one-click loading and detects ECR by content', () => {
    expect(SAMPLES.every((x) => x.kind === 'ecr')).toBe(true)
    expect(SAMPLES.map((x) => x.name)).toEqual([
      'HCRIS_310111_12312025_836258.ecr',
      'HCRIS_361330_12312025_830204.ecr',
      'HCRIS_193090_12312025_835228.ecr',
    ])
    expect(looksLikeEcr(ECR)).toBe(true)
    expect(looksLikeEcr(SAMPLES[0].text)).toBe(true)
    expect(looksLikeEcr('<?xml version="1.0"?><x/>')).toBe(false)
  })
})

describe('ECR primitives and wire-format diagnostics', () => {
  it('decodes Julian dates and wire numerics', () => {
    expect(julianToIso('2024366')).toBe('2024-12-31')
    expect(julianToIso('2025366')).toBeNull()
    expect(julianToIso('2025000')).toBeNull()
    expect(wireNumeric('   .0800')).toBe('0.0800')
    expect(wireNumeric('-.5')).toBe('-0.5')
    expect(wireNumeric('1,000')).toBeNull()
  })

  it('retains Type 4 trailers as opaque and flags out-of-order records, LF-only and lowercase input', () => {
    const lines = ECR.split('\r\n').filter(Boolean)
    const t4 = ['4' + ' '.repeat(10) + '1  OPAQUE', '4' + ' '.repeat(10) + '1.01']
    const ok = parseEcr([...lines, ...t4].join('\r\n') + '\r\n')
    expect(ok.counts.type4).toBe(2)
    expect(ok.trailer.map((t) => t.raw)).toEqual(t4)
    expect(ok.diagnostics.some((d) => /unverified/.test(d.message))).toBe(true)
    expect(ok.diagnostics.filter((d) => d.level === 'error')).toEqual([])
    const bad = parseEcr([...lines, t4[0], lines[10]].join('\n').replace('CYPRESS', 'Cypress'))
    expect(bad.diagnostics.some((d) => /after the Type 4/.test(d.message) && d.row === lines.length + 2)).toBe(true)
    expect(bad.diagnostics.some((d) => /LF-only/.test(d.message))).toBe(true)
    expect(bad.diagnostics.some((d) => /lowercase/.test(d.message))).toBe(true)
  })

  it('keeps unsupported revisions inspectable without applying a coordinate crosswalk', () => {
    const file = parseEcr(ECR.replace('2025365\r\n', '2024366\r\n'))
    const imp = ecrToReport(file)
    expect(imp.report).toBeNull()
    expect(imp.unmapped).toHaveLength(file.labels.length + file.data.length)
    expect(imp.headerErrors).toEqual(['No verified projection for CMS-2552-10 specification 2024366'])
  })

  it('reports invalid widths and coordinates with row and byte positions', () => {
    const lines = ECR.split('\r\n').filter(Boolean)
    const f = parseEcr([lines[0], rec('3', 'A000000', 'X5', '', '1', '', num('5')), lines[2] + ' '.repeat(40)].join('\r\n'))
    expect(f.diagnostics).toContainEqual(expect.objectContaining({ level: 'error', row: 2, byte: 11 }))
    expect(f.diagnostics).toContainEqual(expect.objectContaining({ level: 'error', row: 3, byte: 61 }))
    const nohdr = parseEcr(rec('3', 'A000000', '5', '', '1', '', num('5')))
    expect(nohdr.header).toBeNull()
    expect(nohdr.diagnostics.some((d) => /must start with Type 1/.test(d.message))).toBe(true)
    expect(ecrToReport(nohdr).report).toBeNull()
  })
})

describe('CMS-2540-10 SNF crosswalk', () => {
  it('maps SNF WKSHT_CD indicators to workstation worksheets and keeps program variants separate', () => {
    expect(lookupWkshtCd('CMS-2540-10', 'D00A181')).toMatchObject({ sheet: 'D', part: 'I', inGrid: true })
    expect(lookupWkshtCd('CMS-2540-10', 'E00A181')).toMatchObject({ sheet: 'E', part: 'II', inGrid: true })
    expect(lookupWkshtCd('CMS-2540-10', 'E00A192')).toMatchObject({ sheet: 'E', part: 'II', inGrid: false })
    expect(lookupWkshtCd('CMS-2540-10', 'C000000')).toMatchObject({ sheet: 'C', part: '0' })
    expect(lookupWkshtCd('CMS-2540-10', 'C000001')).toBeNull() // hospital code is not an SNF code
    expect(lookupWkshtCd('CMS-2540-10', 'G200002')).toMatchObject({ sheet: 'G-2', part: '0' })
    expect(lookupWkshtCd('CMS-2540-10', 'A6000A0')).toMatchObject({ sheet: 'A-6', reclassCode: '0A' })
    expect(lookupWkshtCd('CMS-2552-10', 'A600ZZ0')).toMatchObject({ sheet: 'A-6', reclassCode: 'ZZ' })
    expect(lookupWkshtCd('CMS-2552-10', 'E00A18A')).toMatchObject({ sheet: 'E', part: 'A' })
    expect(lookupWkshtCd('CMS-2552-10', 'D000001')).toBeNull()
    expect(lookupWkshtCd('CMS-2552-10', 'A')).toBeNull() // never zero-pad a short name
  })

  it('parses a 2540-10 file (form digit 3, record 7 time) and projects by identity', () => {
    const hdr = '1' + '0'.repeat(10) + ' 1   ' + '105001' + '2025001' + '2025365' + '3' + 'X00' + 'P' + '001' + '2026060' + '2021090'
    const t7 = '1' + ' '.repeat(10) + ' 7' + ' '.repeat(7) + '09:15'
    const lines = [
      hdr, t7,
      rec('2', 'A000000', '5', '', '0', '', '05001ST LABEL'),
      rec('3', 'S000001', '4', '', '1', '', alpha('2')),
      rec('3', 'S200001', '3', '', '1', '', alpha('CYPRESS VALLEY SKILLED NURSING')),
      rec('3', 'S200001', '20', '', '1', '', alpha('01/01/2025')),
      rec('3', 'S200001', '20', '', '2', '', alpha('12/31/2025')),
      rec('3', 'D00A181', '44', '', '1', '', num('250000')),
      rec('3', 'D00A191', '44', '', '1', '', num('99')),
      rec('3', 'E00A181', '1', '', '1', '', num('900000')),
      rec('3', 'E00A192', '1', '', '1', '', num('7')),
      rec('3', 'C000000', '44', '', '2', '', num('800000')),
      rec('3', 'Z999999', '1', '', '1', '', num('1')),
    ]
    const f = parseEcr(lines.join('\r\n') + '\r\n')
    expect(f.header!.form).toBe('CMS-2540-10')
    expect(f.header!.creationTime).toBe('09:15')
    expect(f.labels[0]).toMatchObject({ costCenterCode: '0500', value: '1ST LABEL' })
    expect(f.diagnostics.filter((d) => d.level === 'error')).toEqual([])
    const imp = ecrToReport(f)
    const r = imp.report!
    expect(r.header.form).toBe('CMS-2540-10')
    expect(getValue(r, k('D', 'I', 44, 1))).toBe('250000')
    expect(getValue(r, k('E', 'II', 1, 1))).toBe('900000')
    expect(getValue(r, k('C', '0', 44, 2))).toBe('800000')
    expect(getValue(r, k('S-2', 'I', 20, 2))).toBe('2025-12-31')
    expect(r.header.providerName).toBe('CYPRESS VALLEY SKILLED NURSING')
    const why = Object.fromEntries(imp.unmapped.map((u) => [u.record.wkshtCd, u.reason]))
    expect(why.D00A191).toMatch(/program kept separate/)
    expect(why.E00A192).toMatch(/program kept separate/)
    expect(why.Z999999).toMatch(/Unknown WKSHT_CD/)
    expect(imp.sourceStatus).toBe('2')
    expect(imp.mapped.filter((m) => m.key).every((m) => m.provenance === 'identity')).toBe(true)
    expect(imp.headerErrors).toContain('Header mac "" must be five digits')
  })
})
