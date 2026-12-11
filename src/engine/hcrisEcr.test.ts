// @vitest-environment node
import { Blob as NodeBlob } from 'node:buffer'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { SAMPLES } from '../data/samples'
import { sampleText } from '../test/fixtures'
import { k } from './address'
import { ecrToReport, parseEcr } from './ecr'
import { byteLineSplitter, ecrNumericField, hasLinePrefix, hcrisToEcr, isoToJulian, parseHcrisItemLine, parseHcrisRpt, type HcrisItem } from './hcrisEcr'
import { readHcrisCatalog, readHcrisReport, type HcrisSource } from './hcrisStream'
import { getValue } from './report'

// A miniature HCRIS release in the public layout: two reports, CRLF rows, no header line.
const RPT = [
  '900001,2,310111,,1,01/01/2025,12/31/2025,05/28/2026,N,N,W,12001,4,05/27/2026,F,,,05/21/2026',
  '900002,4,050002,,2,07/01/2024,06/30/2025,01/10/2026,N,Y,W,01112,3,01/09/2026,L,,,12/30/2025',
].join('\r\n')
const NMRC = [
  '900001,A000000,00500,00100,600000',
  '900001,A000000,00500,00200,400000',
  '900001,A000000,03000,00100,1450000',
  '900001,B000001,00100,02A00,12138956',
  '900001,E00A18A,03000,00100,0.08',
  '900001,E00A18A,03500,00100,-0.25',
  '900001,S300001,00100,00200,120',
  '900001,A6000A0,00100,00400,100000',
  '900001,A6000A0,00200,00400,50000',
  '900001,A6000A0,00100,00800,150000',
  '900002,A000000,00500,00100,999',
].join('\r\n')
const ALPHA = [
  '900001,A000000,00500,00000,00500ADMINISTRATIVE & GENERAL',
  '900001,A000000,03000,00000,03000ADULTS & PEDIATRICS',
  '900001,B10000*,00100,00100,CAP',
  '900001,S200001,00300,00100,Example Medical Center, Inc',
  '900001,S200001,00100,00200,NJ',
  '900001,A6000A0,00100,00000,MOVE SALARIES',
  '900002,S200001,00300,00100,OTHER HOSPITAL',
].join('\r\n')

const blob = (s: string | Uint8Array) => new NodeBlob([s]) as unknown as Blob
const csvSource = (): HcrisSource => ({ kind: 'csv', files: { rpt: blob(RPT), nmrc: blob(NMRC), alpha: blob(ALPHA) } })
const zipSource = (): HcrisSource => ({
  kind: 'zip', name: 'HOSP10FY2025.ZIP',
  zip: blob(zipSync({ 'HOSP10_2025_alpha.csv': strToU8(ALPHA), 'HOSP10_2025_nmrc.csv': strToU8(NMRC), 'HOSP10_2025_rpt.csv': strToU8(RPT) })),
})

describe('HCRIS table parsing', () => {
  it('reads RPT rows with ISO dates, vendor and receipt fields', () => {
    const [r] = parseHcrisRpt(RPT)
    expect(r).toMatchObject({ recNum: '900001', ccn: '310111', status: '1', fyb: '2025-01-01', fye: '2025-12-31', vendorCode: '4', utilization: 'F', received: '2026-05-21', last: false })
  })
  it('keeps commas inside alpha values and rejects malformed rows', () => {
    expect(parseHcrisItemLine('1,S200001,00300,00100,A, B\r')).toEqual(['1', { wkshtCd: 'S200001', line: '00300', col: '00100', value: 'A, B' }])
    expect(parseHcrisItemLine('RPT_REC_NUM,WKSHT_CD,LINE_NUM,CLMN_NUM,ITM_VAL_NUM')).toBeNull()
  })
  it('formats numerics the CMS way and Julian dates', () => {
    expect(ecrNumericField('0.08')).toBe('             .08')
    expect(ecrNumericField('-0.25')).toBe('            -.25')
    expect(ecrNumericField('1450000')).toBe('         1450000')
    expect(ecrNumericField('12345678901234567')).toBeNull()
    expect(isoToJulian('2025-12-31')).toBe('2025365')
    expect(isoToJulian('2024-12-31')).toBe('2024366')
  })
})

describe('HCRIS → ECR conversion', () => {
  it.each([
    ['CSV tables', csvSource, undefined],
    ['release ZIP (native DecompressionStream)', zipSource, true],
    ['release ZIP (fflate fallback)', zipSource, false],
  ] as const)('streams the %s and lists reports with provider names', async (_n, src, native) => {
    const cat = await readHcrisCatalog(src(), { native })
    expect(cat.reports.map((r) => r.recNum)).toEqual(['900001', '900002'])
    expect(cat.names.get('900001')).toBe('Example Medical Center, Inc')
    const data = await readHcrisReport(src(), cat.reports[0], { native })
    expect(data.nmrc).toHaveLength(10)
    expect(data.alpha).toHaveLength(6)
  })

  it('rebuilds a fixed-width ECR that parses cleanly and round-trips every coordinate and value', async () => {
    const src = csvSource()
    const cat = await readHcrisCatalog(src)
    const data = await readHcrisReport(src, cat.reports[0])
    const ecr = hcrisToEcr(data)
    expect(ecr.name).toBe('HCRIS_310111_12312025_900001.ecr')
    const lines = ecr.text.split('\r\n').slice(0, -1)
    expect(lines[0]).toBe('10000000000 1   310111202500120253651004P00120261412025365')
    expect(lines.every((l) => l.length <= 60)).toBe(true)
    const file = parseEcr(ecr.text, ecr.name)
    expect(file.diagnostics.filter((d) => d.level !== 'info')).toEqual([])
    expect(file.counts).toEqual({ type1: 1, type2: 3, type3: 13, type4: 0, other: 0 })
    expect(file.header).toMatchObject({ ccn: '310111', fyb: '2025-01-01', fye: '2025-12-31', form: 'CMS-2552-10', created: '2026-05-21' })
    const seen = (it: HcrisItem) => [...file.labels, ...file.data].find((r) => r.wkshtCd === it.wkshtCd && r.line === `${it.line.slice(0, 3)}.${it.line.slice(3)}`
      && r.colKey === (/^\d+$/.test(it.col) ? `${it.col.slice(0, 3)}.${it.col.slice(3)}` : `${it.col.slice(0, 3).replace(/^0+/, '')}.${it.col.slice(3)}`))
    for (const it of data.nmrc) expect(Number(seen(it)?.value), `${it.wkshtCd} ${it.line}/${it.col}`).toBe(Number(it.value))
    for (const it of data.alpha) expect(seen(it), `${it.wkshtCd} ${it.line}/${it.col}`).toBeDefined()
    expect(file.labels.find((r) => r.wkshtCd === 'A000000' && r.line === '030.00')).toMatchObject({ costCenterCode: '03000', value: 'ADULTS & PEDIATRICS' })
    // Multi-line A-6 reclassification balances on its totals: no false cross-check error.
    expect(ecrToReport(file, { fullGrid: true }).diagnostics.filter((d) => d.level === 'error')).toEqual([])
  })

  it('opens filed values that collide in the analytical projection or exceed its precision', () => {
    const [rpt] = parseHcrisRpt(RPT)
    const { text } = hcrisToEcr({ rpt, alpha: [], nmrc: [
      { wkshtCd: 'A800000', line: '00100', col: '00200', value: '-36401' },
      { wkshtCd: 'A800000', line: '03300', col: '00200', value: '-45080' },
      { wkshtCd: 'E00A18A', line: '03501', col: '00100', value: '0.000000278' },
    ] })
    const imported = ecrToReport(parseEcr(text), { fullGrid: true })
    expect(imported.diagnostics.map((d) => d.level)).toEqual(['warning', 'warning'])
    expect(imported.unmapped).toEqual([])
    expect(imported.mapped.map((m) => m.value)).toEqual(['-36401', '-45080', '0.000000278'])
    expect(imported.report!.cells.find((c) => c.value === '0.000000278')?.kind).toBe('text')
  })

  it.each([true, false])('reports an archive that is not an HCRIS release (native=%s)', async (native) => {
    const src: HcrisSource = { kind: 'zip', name: 'other.zip', zip: blob(zipSync({ 'readme.txt': strToU8('x') })) }
    await expect(readHcrisCatalog(src, { native })).rejects.toThrow(/no RPT\/ALPHA table/)
  })

  it('prefilters chunks by line-start report number, bare or quoted', () => {
    const enc = (s: string) => strToU8(s)
    const field = strToU8('900001')
    expect(hasLinePrefix(enc('900001,A'), field, true)).toBe(true)
    expect(hasLinePrefix(enc('x\n"900001",A'), field, false)).toBe(true)
    expect(hasLinePrefix(enc('9000011,A\n1,900001,'), field, true)).toBe(false)
    const lines: string[] = []
    const push = byteLineSplitter(Object.assign((l: string) => lines.push(l), { linePrefix: '900001' }))
    push(enc('900002,a\r\n9000')) // the matching line straddles the chunk boundary
    push(enc('01,b\r\n900003,c\r\n'))
    push(enc('900001,d'), true)
    expect(lines).not.toContain('900002,a\r') // chunk without a matching line start: skipped undecoded
    expect(lines.filter((l) => l.startsWith('900001,'))).toEqual(['900001,b\r', '900001,d'])
  })
})

describe('bundled real hospital — CentraState Medical Center (HCRIS FY2025 RPT_REC_NUM 836258)', () => {
  const name = 'HCRIS_310111_12312025_836258.ecr'
  const file = parseEcr(sampleText(name), name)
  const imp = ecrToReport(file, { fullGrid: true })

  it('is registered as a one-click sample', () => {
    expect(SAMPLES.find((s) => s.id === 'real-hospital')?.name).toBe(name)
  })
  it('parses the full filed report without errors or warnings', () => {
    expect(file.counts).toEqual({ type1: 1, type2: 206, type3: 5302, type4: 0, other: 0 })
    expect(file.diagnostics.filter((d) => d.level !== 'info')).toEqual([])
    expect(imp.diagnostics.filter((d) => d.level === 'error')).toEqual([])
    expect(imp.headerErrors).toEqual([])
  })
  it('projects the real provider identity and worksheet values', () => {
    const r = imp.report!
    expect(r.header).toMatchObject({ ccn: '310111', providerName: 'CENTRASTATE MEDICAL CENTER', state: 'NJ', mac: '12001', fyb: '2025-01-01', fye: '2025-12-31' })
    expect(r.cells.length).toBeGreaterThan(4000)
    expect(getValue(r, k('S-2', 'I', 3, 1))).toBe('CENTRASTATE MEDICAL CENTER')
  })
  it('places every filed record in the expanded CMS worksheet grid', () => {
    expect(imp.unmapped).toEqual([])
    expect(imp.mapped).toHaveLength(file.labels.length + file.data.length)
  })
})
