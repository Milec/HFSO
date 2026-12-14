// Edits on real filings: the bundled CentraState report (HCRIS FY2025) is an accepted filing, so all CMS Table 6
// and regulatory edits pass on it (except the wet-signature officer certification); mutating CMS inputs trips each rule.
import { describe, expect, it } from 'vitest'
import { calc, pack, sampleText } from '../test/fixtures'
import { cmsView, lineRef } from './cmsView'
import { ecrToReport, parseEcr } from './ecr'
import { runEdits, summarizeBySheet } from './edits'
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

describe('real filing passes all CMS regulatory rules', () => {
  it('only the off-file officer certification (413.24-CERT) remains on the accepted CentraState report', () => {
    expect(codes(real)).toEqual(['I:413.24-CERT'])
    expect(find(real, '413.24-CERT')[0].message).toMatch(/MAC received 05\/21\/2026/)
    expect(calc(real).structural).toEqual([])
  })
  it('a confirmed certification clears every edit finding', () => {
    expect(codes(setCell(real, 'S/I/001.00/001.00', 'true'))).toEqual([])
  })
  it('the synthetic ECR fixture reports certification and balance sheet edits only', () => {
    expect(codes(fixture)).toEqual(['I:413.24-CERT', 'II:20000G'])
  })
})

describe('CMS Table 6 acceptance edits on live + filed CMS coordinates', () => {
  it('10000S S-2/I L1–L2 address completeness', () => {
    const r = set(real, 'S-2', 'I', '001.00', '001.00', '')
    expect(find(r, '10000S')).toHaveLength(1)
    expect(summarizeBySheet(edits(r)).get('S-2/I')?.I).toBeGreaterThan(0)
  })
  it('10025S CBSA format on S-2/I lines 4–19', () => {
    const r = setCell(real, 'S-2/I-CMS/004.00/003.00', '1234')
    expect(find(r, '10025S')[0]).toMatchObject({ level: 'I', address: 'S-2/I-CMS/004.00/003.00' })
    expect(summarizeBySheet(edits(r)).get('S-2/I')?.I).toBe(1)
  })
  it('10050S FYB before the form effective date', () => {
    expect(find(setHeader(real, { fyb: '2009-12-31' }), '10050S').length + find(setCell(real, 'S-2/I/020.00/001.00', '2009-12-31'), '10050S').length).toBeGreaterThan(0)
  })
  it('10100S type of control outside 1–13', () => {
    const r = set(real, 'S-2', 'I', '021.00', '001.00', '14')
    expect(find(r, '10100S')).toHaveLength(1)
    expect(summarizeBySheet(edits(r)).get('S-2/I')?.I).toBe(1)
    expect(find(set(real, 'S-2', 'I', '021.00', '001.00', undefined), '10100S')[0].message).toMatch(/blank/)
  })
  it('10300S PPS hospital without wage data; REH (type 12) is exempt', () => {
    let r = real
    for (const [line, col] of v.cells('S-3', 'II').map(([l, c]) => [l, c])) if (col === '002.00' && line >= '002.00' && line < '044.00') r = set(r, 'S-3', 'II', line, col, undefined)
    expect(find(r, '10300S')).toHaveLength(1)
    expect(find(setCell(r, 'S-2/I/003.00/004.00', '12'), '10300S')).toHaveLength(0)
  })
  it('10000A Worksheet A line 200 not positive when all salaries & other inputs are zeroed', () => {
    let r = real
    for (const [line, col] of v.cells('A', '0')) if (col === '001.00' || col === '002.00') r = set(r, 'A', '0', line, col, '0')
    expect(find(r, '10000A')).toHaveLength(1)
    expect(summarizeBySheet(edits(r)).get('A/0')?.I).toBe(1)
  })
  it('10200A A-6 increases ≠ decreases beyond $1 rounding', () => {
    const inc = v.get('A-6', '0', '002.00', '004.00')!
    expect(find(set(real, 'A-6', '0', '002.00', '004.00', String(Number(inc) + 1)), '10200A')).toHaveLength(0)
    expect(find(set(real, 'A-6', '0', '002.00', '004.00', String(Number(inc) + 500)), '10200A')).toHaveLength(1)
  })
  it('10400A A-6 / A-8 reference to a line not reported on Worksheet A', () => {
    const f = find(set(real, 'A-8', '0', '007.00', '004.00', '999'), '10400A')
    expect(f[0].message).toMatch(/A-8 line 7: Worksheet A line 999/)
    expect(find(set(real, 'A-6', '0', '001.00', '003.00', '98', 'A6000E0'), '10400A')[0].message).toMatch(/A6000E0 line 1: increase line 98/)
  })
  it('10425A incomplete A-8 capital line', () => {
    expect(find(set(real, 'A-8', '0', '001.00', '005.00', undefined), '10425A')[0].values.missing).toBe('005.00')
  })
  it('10450A A-8-1 Part A amount without Worksheet A line in C1', () => {
    const r = set(real, 'A-8-1', '0', '001.00', '001.00', undefined)
    expect(find(r, '10450A')).toHaveLength(1)
  })
  it('10000B negative B-1 allocation statistic', () => {
    const r = set(real, 'B-1', '0', '030.00', '001.00', '-10')
    expect(find(r, '10000B')).toHaveLength(1)
    expect(summarizeBySheet(edits(r)).get('B-1/0')?.I).toBe(1)
  })
  it('10050B B/I line 202 column 26 not positive when wiped out by post step-down adjustments', () => {
    const r = set(real, 'B', 'I', '030.00', '025.00', '-400000000')
    expect(find(r, '10050B')).toHaveLength(1)
    expect(summarizeBySheet(edits(r)).get('B/I')?.I).toBe(1)
  })
  it('10100B allocated pool with no total statistic', () => {
    expect(find(set(real, 'B-1', '0', '005.00', '005.00', '0'), '10100B')[0].message).toMatch(/column 5/)
  })
  it('10000C negative C/I gross charges trips immediately and appears under C/I in Navigator', () => {
    const r = set(real, 'C', 'I', '030.00', '006.00', '-5')
    expect(find(r, '10000C')).toHaveLength(1)
    expect(summarizeBySheet(edits(r)).get('C/I')?.I).toBe(1)
  })
  it('20000A basis code and reference, except supporting-worksheet lines', () => {
    expect(find(set(real, 'A-8', '0', '007.00', '001.00', 'C'), '20000A')[0]).toMatchObject({ level: 'II' })
    expect(find(set(real, 'A-8', '0', '014.00', '004.00', undefined), '20000A')[0].message).toMatch(/no Worksheet A line or A-7 reference/)
    expect(v.get('A-8', '0', '010.00', '001.00')).toBeNull()
    expect(find(real, '20000A')).toHaveLength(0)
  })
  it('20000G editing Worksheet G cash breaks balance sheet equality live', () => {
    const r = set(real, 'G', '0', '001.00', '001.00', '7012445')
    expect(find(r, '20000G')).toHaveLength(1)
    expect(find(r, '20000G')[0].values.difference).toBe('1000')
    expect(summarizeBySheet(edits(r)).get('G/0')?.II).toBe(1)
  })
  it('abbreviated no-utilization filing without worksheet data skips the financial checks', () => {
    let r = set(real, 'S', 'I', '004.00', '001.00', 'N')
    for (const c of r.cells.filter((c) => c.sheet === 'A' && c.col !== '000.00' && c.part !== '0-LABEL')) r = setCell(r, `${c.sheet}/${c.part}/${c.line}/${c.col}`, undefined)
    expect(find(r, '10000A')).toHaveLength(0)
    expect(find(r, '10050B')).toHaveLength(0)
  })
})
