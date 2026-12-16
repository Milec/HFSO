// Edits on real filings: the bundled CentraState report (HCRIS FY2025) is an accepted filing, so the implemented Level I CMS
// Table 6 edits pass on it (except the wet-signature officer certification), while Level II edits (such as 20300 for
// Worksheet C Part I column 11 CCR > 100%) flag items that require review/explanation; mutating CMS inputs trips each rule.
import { describe, expect, it } from 'vitest'
import { calc, pack, sampleText } from '../test/fixtures'
import { cmsView, lineRef } from './cmsView'
import { ecrToReport, parseEcr } from './ecr'
import { findingAddresses, runEdits, summarizeBySheet } from './edits'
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

describe('real filing CMS regulatory rules', () => {
  it('passes the implemented Level I Table 6 checks (only off-file 413.24-CERT remains) and flags Level II 20300 on C/I C11 > 100%', () => {
    expect(edits(real).filter((f) => f.level === 'I').map((f) => f.code)).toEqual(['413.24-CERT'])
    expect(find(real, '413.24-CERT')[0].message).toMatch(/MAC received 05\/21\/2026/)
    expect(calc(real).structural).toEqual([])
    const ccrEdits = find(real, '20300')
    expect(ccrEdits.map((f) => f.address)).toEqual([
      'C/I-CMS/051.00/011.00',
      'C/I-CMS/071.00/011.00',
      'C/I-CMS/075.00/011.00',
      'C/I-CMS/090.00/011.00',
      'C/I-CMS/090.04/011.00',
    ])
    expect(ccrEdits.every((f) => f.level === 'II')).toBe(true)
    expect(Number(ccrEdits[0].values.ratio)).toBeCloseTo(1.39143, 5)
    expect(summarizeBySheet(edits(real)).get('C/I')).toEqual({ I: 0, II: 5 })
  })
  it('a confirmed certification clears every Level I edit finding', () => {
    const certified = setCell(real, 'S/I/001.00/001.00', 'true')
    expect(edits(certified).filter((f) => f.level === 'I')).toEqual([])
    expect(codes(certified)).toEqual(['II:20300', 'II:20300', 'II:20300', 'II:20300', 'II:20300'])
  })
  it('the synthetic ECR fixture reports certification, outpatient charge alignment (10000D), and balance sheet edits', () => {
    expect(codes(fixture)).toEqual(['I:10000D', 'I:10000E', 'I:10000G', 'I:10100C', 'I:10500S', 'I:10550S', 'I:10650S', 'I:10700S', 'I:13250S', 'I:413.24-CERT', 'II:20200S', 'II:21000S', 'II:21000S', 'II:21000S', 'II:21100S'])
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
    expect(summarizeBySheet(edits(r)).get('S-2/I')?.I).toBe(2)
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
    expect(summarizeBySheet(edits(r)).get('A/0')?.I).toBeGreaterThanOrEqual(1)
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
  it('10000B negative B-1 allocation statistics flags every offending cell', () => {
    let r = set(real, 'B-1', '0', '030.00', '001.00', '-10')
    r = set(r, 'B-1', '0', '031.00', '001.00', '-20')
    expect(find(r, '10000B')).toHaveLength(2)
    expect(summarizeBySheet(edits(r)).get('B-1/0')?.I).toBe(2)
  })
  it('10050B B/I line 202 column 26 not positive when wiped out by post step-down adjustments', () => {
    const r = set(real, 'B', 'I', '030.00', '025.00', '-400000000')
    expect(find(r, '10050B')).toHaveLength(1)
    expect(summarizeBySheet(edits(r)).get('B/I')?.I).toBe(1)
  })
  it('10100B allocated pool with no total statistic', () => {
    expect(find(set(real, 'B-1', '0', '005.00', '005.00', '0'), '10100B')[0].message).toMatch(/column 5/)
  })
  it('10000C negative C/I gross charges flags every offending cell and every C/I instance', () => {
    let r = set(real, 'C', 'I', '030.00', '006.00', '-5')
    r = set(r, 'C', 'I', '031.00', '006.00', '-8')
    r = set(r, 'C', 'I', '030.00', '008.00', '-12', 'C000191')
    expect(find(r, '10000C').map((f) => f.address)).toEqual(expect.arrayContaining([
      'C/I-CMS/030.00/006.00',
      'C/I-CMS/031.00/006.00',
      'C/I-CMS-C000191/030.00/008.00',
    ]))
    const bySheet = summarizeBySheet(edits(r))
    expect(bySheet.get('C/I')?.I).toBeGreaterThanOrEqual(2)
    expect(bySheet.get('C/I-CMS-C000191')?.I).toBeGreaterThanOrEqual(1)
  })
  it('20300 C/I column 11 CCR reacts live: increasing line 51 charges clears it, extreme charges trip < 0.1%', () => {
    const cleared = set(real, 'C', 'I', '051.00', '007.00', '10000000')
    expect(find(cleared, '20300').some((f) => f.address === 'C/I-CMS/051.00/011.00')).toBe(false)
    const tooLow = set(real, 'C', 'I', '051.00', '007.00', '10000000000')
    const lowFinding = find(tooLow, '20300').find((f) => f.address === 'C/I-CMS/051.00/011.00')
    expect(lowFinding).toMatchObject({ level: 'II', values: { limit: '0.001' } })
    expect(lowFinding?.message).toMatch(/below 0\.1%/)
  })
  it('20000C C/I column 3 costs without column 8 charges', () => {
    let r = set(real, 'C', 'I', '051.00', '006.00', '0')
    r = set(r, 'C', 'I', '051.00', '007.00', '0')
    const f = find(r, '20000C').find((x) => x.address === 'C/I-CMS/051.00/008.00')
    expect(f).toMatchObject({ level: 'II' })
  })
  it('10000D Worksheet D Part V outpatient charges exceeding C/I C7 flags both C/I and D/V', () => {
    const r = set(real, 'C', 'I', '050.00', '007.00', '100')
    const f = find(r, '10000D').find((x) => x.address === 'C/I-CMS/050.00/007.00')
    expect(f).toMatchObject({ level: 'I' })
    expect(f?.relatedAddresses?.some((a) => a.startsWith('D/V-CMS/050.00/'))).toBe(true)
    const bySheet = summarizeBySheet(edits(r))
    expect(bySheet.get('D/V')?.I).toBeGreaterThanOrEqual(1)
  })
  it('10100D Worksheet D-3 inpatient charges exceeding C/I C6 flags both C/I and D-3', () => {
    const r = set(real, 'C', 'I', '050.00', '006.00', '100')
    const f = find(r, '10100D').find((x) => x.address === 'C/I-CMS/050.00/006.00')
    expect(f).toMatchObject({ level: 'I' })
    expect(f?.relatedAddresses?.some((a) => a.startsWith('D-3/0-CMS'))).toBe(true)
    const bySheet = summarizeBySheet(edits(r))
    expect(bySheet.get('C/I')?.I).toBeGreaterThanOrEqual(1)
    expect(bySheet.get('D-3/0')?.I).toBeGreaterThanOrEqual(1)
  })
  it('10400S S-2/I CCN without CBSA', () => {
    const r = setCell(real, 'S-2/I-CMS/004.00/002.00', '310112')
    expect(find(r, '10400S')).toHaveLength(1)
  })
  it('10350A & 20050A Worksheet A-7 Part III capital reconciliation flags both A-7/III and A/0', () => {
    const r1 = set(real, 'A-7', 'III', '001.00', '009.00', '10000000')
    const f = find(r1, '10350A')
    expect(f).toHaveLength(1)
    const bySheet = summarizeBySheet(edits(r1))
    expect(bySheet.get('A-7/III')?.I).toBe(1)
    expect(bySheet.get('A/0')?.I).toBe(1)
    const r2 = set(real, 'A-7', 'III', '001.00', '002.00', '999999999')
    expect(find(r2, '20050A')).toHaveLength(1)
  })
  it('10600A Worksheet A-6 capital line requires C10 in 9–14', () => {
    const r = set(real, 'A-6', '0', '001.00', '010.00', undefined, 'A6000N0')
    expect(find(r, '10600A')).toHaveLength(1)
  })
  it('10100E & 412.106-DSH on full CMS S-3/I and E/A', () => {
    const r1 = setCell(real, 'E/A-CMS/040.00/001.00', '999999')
    expect(find(r1, '10100E')).toHaveLength(1)
    const bySheet = summarizeBySheet(edits(r1))
    expect(bySheet.get('E/A')?.I).toBe(1)
    expect(bySheet.get('S-3/I')?.I).toBe(1)
    const r2 = set(real, 'S-3', 'I', '014.00', '006.00', '90000')
    expect(find(r2, '412.106-DSH')).toHaveLength(1)
  })
  it('413.89-BD negative Medicare Part B bad debts on E/B L34', () => {
    const r = set(real, 'E', 'B', '034.00', '001.00', '-100')
    expect(find(r, '413.89-BD')).toHaveLength(1)
    expect(summarizeBySheet(edits(r)).get('E/B')?.I).toBe(1)
  })
  it('10050G & 10100G Worksheet G-2 and G-3 edits', () => {
    // 10050G: G-2 Part I L28 C3 ≠ C1 + C2 (on a filing with G-2/0 summary totals)
    let r1 = setCell(fixture, 'G-2/0-CMS/028.00/001.00', '500000')
    r1 = setCell(r1, 'G-2/0-CMS/028.00/002.00', '300000')
    r1 = setCell(r1, 'G-2/0-CMS/028.00/003.00', '900000')
    expect(find(r1, '10050G')).toHaveLength(1)
    expect(summarizeBySheet(edits(r1)).get('G-2/0')?.I).toBe(1)
    // 10100G: G-3 L29 net income = 0 live when L28 other expenses equals L26 total income
    const l26 = calc(real).derived.get(v.where('G-3', '0', '026.00', '001.00'))!
    const r2 = set(real, 'G-3', '0', '028.00', '001.00', l26)
    expect(find(r2, '10100G')).toHaveLength(1)
    expect(summarizeBySheet(edits(r2)).get('G-3/0')?.I).toBe(1)
  })
  it('20050S Worksheet S Part III L200 combined settlement (C1–C5) zero', () => {
    // S/III L200 C2 is live-derived from E/A L74 (-2079345); offset via the interim payment on E-3 VII, which now feeds S line 1 C5
    const baseCalc = calc(real)
    const c2 = Number(baseCalc.derived.get(v.where('S', 'III', '200.00', '002.00')) ?? 0)
    const c3 = Number(baseCalc.derived.get(v.where('S', 'III', '200.00', '003.00')) ?? 0)
    const c5 = Number(baseCalc.derived.get(v.where('S', 'III', '200.00', '005.00')))
    const interim = Number(v.get('E-3', 'VII', '041.00', '001.00'))
    const r = set(real, 'E-3', 'VII', '041.00', '001.00', String(interim + c2 + c3 + c5))
    expect(find(r, '20050S')).toHaveLength(1)
  })
  it('20100S S-2/I L3 C5 certification date after FYB', () => {
    const r = setCell(real, 'S-2/I/003.00/005.00', '2025-06-01')
    expect(find(r, '20100S')).toHaveLength(1)
  })
  it('20000A basis code and reference, except supporting-worksheet lines', () => {
    expect(find(set(real, 'A-8', '0', '007.00', '001.00', 'C'), '20000A')[0]).toMatchObject({ level: 'II' })
    expect(find(set(real, 'A-8', '0', '014.00', '004.00', undefined), '20000A')[0].message).toMatch(/no Worksheet A line or A-7 reference/)
    expect(v.get('A-8', '0', '010.00', '001.00')).toBeNull()
    expect(find(real, '20000A')).toHaveLength(0)
  })
  it('10000G editing Worksheet G cash breaks balance sheet equality live and flags both L36 and L60', () => {
    const r = set(real, 'G', '0', '001.00', '001.00', '7012445')
    const f = find(r, '10000G')
    expect(f).toHaveLength(1)
    expect(f[0].values.difference).toBe('1000')
    expect(findingAddresses(f[0])).toEqual(['G/0-CMS/036.00/001.00', 'G/0-CMS/060.00/001.00'])
    expect(summarizeBySheet(edits(r)).get('G/0')?.I).toBe(1)
  })
  it('multi-cell edits flag every applicable cell via findingAddresses', () => {
    // 20000C flags both C3 and C8
    let rC = set(real, 'C', 'I', '051.00', '006.00', '0')
    rC = set(rC, 'C', 'I', '051.00', '007.00', '0')
    const fC = find(rC, '20000C').find((x) => x.address === 'C/I-CMS/051.00/008.00')!
    expect(findingAddresses(fC)).toEqual(['C/I-CMS/051.00/008.00', 'C/I-CMS/051.00/003.00'])
    // 20100S flags both L3 C5 (cert date) and L20 C1 (FYB)
    const fS = find(setCell(real, 'S-2/I/003.00/005.00', '2025-06-01'), '20100S')[0]
    expect(findingAddresses(fS)).toEqual(['S-2/I/003.00/005.00', 'S-2/I/020.00/001.00'])
    // 412.106-DSH on S-3/I flags C6, C7, and C8
    const fDsh = find(set(real, 'S-3', 'I', '014.00', '006.00', '90000'), '412.106-DSH')[0]
    expect(findingAddresses(fDsh)).toEqual(['S-3/I-CMS/014.00/006.00', 'S-3/I-CMS/014.00/007.00', 'S-3/I-CMS/014.00/008.00'])
    // 10350A flags A-7/III C15, populated C9–C14, and A/0 C7
    const fA7 = find(set(real, 'A-7', 'III', '001.00', '009.00', '10000000'), '10350A')[0]
    expect(findingAddresses(fA7)).toEqual(expect.arrayContaining([
      'A-7/III-CMS/001.00/015.00',
      'A-7/III-CMS/001.00/009.00',
      'A/0-CMS/001.00/007.00',
    ]))
  })
  it('abbreviated no-utilization filing without worksheet data skips the financial checks', () => {
    let r = set(real, 'S', 'I', '004.00', '001.00', 'N')
    for (const c of r.cells.filter((c) => c.sheet === 'A' && c.col !== '000.00' && c.part !== '0-LABEL')) r = setCell(r, `${c.sheet}/${c.part}/${c.line}/${c.col}`, undefined)
    expect(find(r, '10000A')).toHaveLength(0)
    expect(find(r, '10050B')).toHaveLength(0)
  })
})

describe('Transmittal 26 worksheet edits', () => {
  it.each([
    ['12350S', 'S-3', 'I', '001.00', '008.00', '-1'],
    ['12400S', 'S-3', 'I', '014.00', '006.00', '65000'],
    ['12500S', 'S-3', 'I', '014.00', '013.00', '12551'],
    ['14000S', 'S-10', 'I', '005.00', '001.00', '0'],
    ['14007S', 'S-10', 'II', '020.00', '002.00', '629301'],
    ['14013S', 'S-10', 'I', '024.00', '001.00', 'true'],
    ['14016S', 'S-10', 'II', '027.00', '001.00', '736513'],
    ['14020S', 'S-10', 'I', '026.00', '001.00', '0'],
    ['10830E', 'E-4', '0', '006.00', '001.00', '10'],
    ['10150G', 'G-3', '0', '002.00', '001.00', '-1'],
    ['21100S', 'S-3', 'I', '001.00', '003.00', '1'],
    ['21050S', 'S-3', 'I', '014.00', '010.00', '0'],
  ])('%s flags the relevant live worksheet coordinates', (code, sheet, part, l, c, value) => {
    const findings = find(set(real, sheet, part, l, c, value), code)
    expect(findings[0]?.level).toBe(code.startsWith('1') ? 'I' : 'II')
    expect(findings.flatMap(findingAddresses)).toContain(v.where(sheet, part, l, c))
  })
})

it('16500S requires a negotiated charge only for applicable non-exempt periods', () => {
  let r = set(real, 'S-2', 'I', '124.01', '001.00', 'N')
  expect(find(r, '16500S')).toEqual([])
  r = setHeader(r, { fyb: '2026-01-01', fye: '2026-12-31' })
  expect(find(r, '16500S')).toHaveLength(1)
  expect(find(set(r, 'S-12', '0', '123.00', '001.00', '7300'), '16500S')).toEqual([])
  expect(find(set(r, 'S-2', 'I', '124.01', '001.00', 'Y'), '16500S')).toEqual([])
})
