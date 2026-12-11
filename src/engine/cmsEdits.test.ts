// Edits on real filings: the bundled CentraState report (HCRIS FY2025) is an accepted filing, so the CMS Table 6
// and real-filing rules must pass on it; mutating one CMS field at a time must trip exactly the matching rule.
import { describe, expect, it } from 'vitest'
import { calc, pack, sampleText } from '../test/fixtures'
import { cmsView, lineRef } from './cmsView'
import { ecrToReport, parseEcr } from './ecr'
import { runEdits } from './edits'
import { setCell, setHeader } from './report'
import type { CostReport } from './types'

const REAL = 'HCRIS_310111_12312025_836258.ecr'
const real = ecrToReport(parseEcr(sampleText(REAL), REAL), { fullGrid: true }).report!
const fixture = ecrToReport(parseEcr(sampleText('sample_hospital_2552_10.ecr'), 'f.ecr'), { fullGrid: true }).report!
const edits = (r: CostReport) => runEdits(r, calc(r), pack(r.header.rulePack))
const codes = (r: CostReport) => edits(r).map((f) => `${f.level}:${f.code}`).sort()
const find = (r: CostReport, code: string) => edits(r).filter((f) => f.code === code)
const v = cmsView(real)
/** Set the workspace cell holding a CMS coordinate of the real report. */
const set = (r: CostReport, sheet: string, part: string, line: string, col: string, value: string | undefined, inst = '') =>
  setCell(r, v.where(sheet, part, line, col, inst), value)

describe('CMS coordinate view', () => {
  it('reads filed values, reclassification instances and Worksheet A lines', () => {
    expect(v.present).toBe(true)
    expect(v.get('S-2', 'I', '021.00', '001.00')).toBe('2')
    expect(v.instances('A-6', '0')).toContain('A6000E0')
    expect(v.aLines.has('030.00') && v.aLines.has('005.00')).toBe(true)
    expect(cmsView(setCell(real, 'S/I/001.00/001.00', 'true')).present).toBe(true)
    expect(lineRef('90.01')).toBe('090.01')
    expect(lineRef('052.00')).toBe('052.00')
  })
})

describe('real filing passes the filing rules', () => {
  it('only the preparer certification (Level I) and the settlement-model note (Level II) remain', () => {
    expect(codes(real)).toEqual(['I:HFSO-1000S', 'II:HFSO-2310E'])
    expect(find(real, 'HFSO-1000S')[0].message).toMatch(/MAC received this filing 05\/21\/2026/)
    expect(calc(real).structural).toEqual([])
  })
  it('a confirmed certification leaves no Level I finding', () => {
    expect(codes(setCell(real, 'S/I/001.00/001.00', 'true'))).toEqual(['II:HFSO-2310E'])
  })
  it('the synthetic ECR fixture is a complete filing too', () => {
    expect(codes(fixture)).toEqual(['I:HFSO-1000S', 'II:HFSO-2050G'])
  })
})

describe('CMS Table 6 acceptance edits on filed coordinates', () => {
  it('10025S CBSA format on S-2/I lines 4–19', () => {
    const r = setCell(real, 'S-2/I-CMS/004.00/003.00', '1234')
    expect(find(r, '10025S')[0]).toMatchObject({ level: 'I', address: 'S-2/I-CMS/004.00/003.00' })
  })
  it('10050S FYB before the form effective date', () => {
    expect(find(setHeader(real, { fyb: '2009-12-31' }), '10050S').length + find(setCell(real, 'S-2/I/020.00/001.00', '2009-12-31'), '10050S').length).toBeGreaterThan(0)
  })
  it('10100S type of control outside 1–13', () => {
    expect(find(set(real, 'S-2', 'I', '021.00', '001.00', '14'), '10100S')).toHaveLength(1)
    expect(find(set(real, 'S-2', 'I', '021.00', '001.00', undefined), '10100S')[0].message).toMatch(/blank/)
  })
  it('10300S PPS hospital without wage data; REH (type 12) is exempt', () => {
    let r = real
    for (const [line, col] of v.cells('S-3', 'II').map(([l, c]) => [l, c])) if (col === '002.00' && line >= '002.00' && line < '044.00') r = set(r, 'S-3', 'II', line, col, undefined)
    expect(find(r, '10300S')).toHaveLength(1)
    expect(find(setCell(r, 'S-2/I/003.00/004.00', '12'), '10300S')).toHaveLength(0)
  })
  it('10000A Worksheet A line 200 not positive', () => {
    const r = set(set(real, 'A', '0', '200.00', '001.00', '0'), 'A', '0', '200.00', '002.00', '0')
    expect(find(r, '10000A')).toHaveLength(1)
  })
  it('10200A A-6 increases ≠ decreases beyond $1 rounding', () => {
    const inc = v.get('A-6', '0', '002.00', '004.00')!
    expect(find(set(real, 'A-6', '0', '002.00', '004.00', String(Number(inc) + 1)), '10200A')).toHaveLength(0)
    expect(find(set(real, 'A-6', '0', '002.00', '004.00', String(Number(inc) + 500)), '10200A')).toHaveLength(1)
  })
  it('10425A incomplete A-8 capital line', () => {
    expect(find(set(real, 'A-8', '0', '001.00', '005.00', undefined), '10425A')[0].values.missing).toBe('005.00')
  })
  it('10050B B/I line 202 column 26 not positive', () => {
    expect(find(set(real, 'B', 'I', '202.00', '026.00', '0'), '10050B')).toHaveLength(1)
  })
  it('10100B allocated pool with no total statistic', () => {
    expect(find(set(real, 'B-1', '0', '005.00', '005.00', '0'), '10100B')[0].message).toMatch(/column 5/)
  })
  it('10000C negative C/I amount', () => {
    expect(find(set(real, 'C', 'I', '030.00', '001.00', '-5'), '10000C')).toHaveLength(1)
  })
})

describe('Worksheet A-6 / A-8 rules observed on every FY2025 filing', () => {
  it('HFSO-1050A reference to a line not reported on Worksheet A', () => {
    const f = find(set(real, 'A-8', '0', '007.00', '004.00', '999'), 'HFSO-1050A')
    expect(f[0].message).toMatch(/A-8 line 7: Worksheet A line 999/)
    expect(find(set(real, 'A-6', '0', '001.00', '003.00', '98', 'A6000E0'), 'HFSO-1050A')[0].message).toMatch(/A6000E0 line 1: increase line 98/)
  })
  it('HFSO-1060A printed totals disagree with detail lines', () => {
    expect(find(set(real, 'A-8', '0', '050.00', '002.00', '1'), 'HFSO-1060A')[0].address).toBe(v.where('A-8', '0', '050.00', '002.00'))
    expect(find(set(real, 'A-6', '0', '500.00', '004.00', '1'), 'HFSO-1060A')).toHaveLength(1)
  })
  it('HFSO-2010A basis code and reference, except supporting-worksheet lines', () => {
    expect(find(set(real, 'A-8', '0', '007.00', '001.00', 'C'), 'HFSO-2010A')[0]).toMatchObject({ level: 'II' })
    expect(find(set(real, 'A-8', '0', '014.00', '004.00', undefined), 'HFSO-2010A')[0].message).toMatch(/no Worksheet A line or A-7 reference/)
    // L10 (A-8-2) and L12 (A-8-1) carry neither basis nor reference on real filings.
    expect(v.get('A-8', '0', '010.00', '001.00')).toBeNull()
    expect(find(real, 'HFSO-2010A')).toHaveLength(0)
  })
  it('abbreviated no-utilization filing without worksheet data skips the financial checks', () => {
    let r = set(real, 'S', 'I', '004.00', '001.00', 'N')
    for (const c of r.cells.filter((c) => c.sheet === 'A' && c.col !== '000.00' && c.part !== '0-LABEL')) r = setCell(r, `${c.sheet}/${c.part}/${c.line}/${c.col}`, undefined)
    expect(find(r, '10000A')).toHaveLength(0)
    expect(find(r, '10050B')).toHaveLength(0)
  })
})
