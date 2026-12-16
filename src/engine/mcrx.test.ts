import { zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { k } from './address'
import { calculate, withDerived } from './calc'
import { exportPortableCsv, inspectEcr, parsePortableCsv } from './fallback'
import { loadBytes, parseFileName, serializeReport, suggestFileName } from './mcrx'
import { inputCells, setCell } from './report'
import { FormatError } from './xml'
import { extractSingleXml, ZipError } from './zip'
import { calc, HOSP, load, pack, sampleBytes, sampleText, SNF } from '../test/fixtures'

const enc = (s: string) => new TextEncoder().encode(s)
const norm = (cells: { sheet: string; part: string; line: string; col: string; value: string | null }[]) =>
  cells.map((c) => `${c.sheet}/${c.part}/${c.line}/${c.col}=${c.value}`).sort()

describe('MCRX parsing', () => {
  it('parses both fixtures with header and catalog validation', () => {
    for (const n of [HOSP, SNF]) {
      const l = load(n)
      expect(l.parsed.report.header.status).toBe('A0')
      expect(l.parsed.unknownCells).toEqual([])
      expect(l.nameInfo?.ccn).toBe(l.parsed.report.header.ccn)
      expect(l.parsed.issues.filter((i) => i.level !== 'info')).toEqual([])
    }
  })
  it('recognizes workstation file names case-insensitively', () => {
    expect(parseFileName('a0_100001_12312025.mcrx')).toEqual({ status: 'A0', ccn: '100001', fye: '2025-12-31', sequence: undefined })
    expect(parseFileName('F0_100001_12312025.000001.mcrx')?.sequence).toBe('000001')
    expect(parseFileName('report.mcrx')).toBeNull()
    expect(suggestFileName(load(HOSP).parsed.report.header)).toBe(HOSP)
  })
  it('warns on a matching basename with conflicting header', () => {
    const l = loadBytes('A0_999999_12312025.mcrx', sampleBytes(HOSP))
    expect(l.type === 'cost-report' && l.parsed.issues.some((i) => i.level === 'warning' && /conflicts/.test(i.message))).toBe(true)
  })
  it('rejects DTDs, parser errors, duplicate addresses and bad lexical values', () => {
    const t = sampleText(HOSP)
    expect(() => loadBytes('x.mcrx', enc(t.replace('<CostReport', '<!DOCTYPE x [<!ENTITY a "b">]><CostReport')))).toThrow(FormatError)
    expect(() => loadBytes('x.mcrx', enc(t.replace('</CostReport>', '')))).toThrow(FormatError)
    const dup = t.replace('<Cell line="005.00" col="002.00" kind="decimal" role="input">600000</Cell>', '<Cell line="005.00" col="002.00" kind="decimal" role="input">600000</Cell><Cell line="005.00" col="002.00" kind="decimal" role="input">1</Cell>')
    expect(() => loadBytes('x.mcrx', enc(dup))).toThrow(/schema error/)
    expect(() => loadBytes('x.mcrx', enc(t.replace('>600000<', '>0600000<')))).toThrow(FormatError)
    expect(() => loadBytes('x.mcrx', enc(t.replace('ccn="100001"', 'ccn="10001"')))).toThrow(FormatError)
  })
  it('decodes UTF-8 BOM and BOM-marked UTF-16LE; rejects declaration conflicts', () => {
    const t = sampleText(SNF)
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...enc(t)])
    expect(loadBytes('s.mcrx', bom).type).toBe('cost-report')
    const u16 = t.replace("encoding='utf-8'", "encoding='utf-16'")
    const buf = new Uint8Array(2 + u16.length * 2)
    buf[0] = 0xff
    buf[1] = 0xfe
    for (let i = 0; i < u16.length; i++) {
      buf[2 + i * 2] = u16.charCodeAt(i) & 0xff
      buf[3 + i * 2] = u16.charCodeAt(i) >> 8
    }
    expect(loadBytes('s.mcrx', buf).type).toBe('cost-report')
    expect(() => loadBytes('s.mcrx', enc(u16))).toThrow(/conflicts/)
  })
  it('routes unknown roots to escaped inspection', () => {
    const l = loadBytes('vendor.xml', enc('<?xml version="1.0"?><ExternalReport xmlns="urn:vendor:x" version="9"><a/></ExternalReport>'))
    expect(l.type).toBe('unsupported')
  })
})

describe('MCRX round-trip export', () => {
  it('unchanged export re-parses to equal inputs and recomputed outputs', () => {
    const l = load(HOSP)
    const xml = serializeReport(l.parsed.report, l.dom)
    const again = loadBytes(HOSP, enc(xml))
    if (again.type !== 'cost-report') throw new Error()
    expect(norm(inputCells(again.parsed.report))).toEqual(norm(inputCells(l.parsed.report)))
    expect(calc(again.parsed.report).settlement).toBe('172225.91')
  })
  it('preserves extensions, unknown nodes, comments and unknown cells', () => {
    let t = sampleText(HOSP)
    t = t.replace('<CostReport xmlns="urn:mcrw:cost-report:1" version="1">', '<CostReport xmlns="urn:mcrw:cost-report:1" xmlns:v="urn:vendor:ext" version="1">\n  <!-- vendor comment -->\n  <v:Meta build="42">keep me</v:Meta>')
    t = t.replace('<Worksheet id="G" part="0">', '<Worksheet id="G" part="0" v:tag="x">\n    <Cell line="099.00" col="001.00" kind="decimal" role="input">7</Cell>')
    const l = loadBytes(HOSP, enc(t))
    if (l.type !== 'cost-report') throw new Error()
    expect(l.parsed.unknownCells).toEqual([k('G', '0', 99, 1)])
    const edited = setCell(l.parsed.report, k('A', '0', 60, 3), '340000')
    const out = serializeReport(withDerived(edited, calculate(edited, pack('FY2025'))), l.dom)
    expect(out).toContain('vendor comment')
    expect(out).toContain('keep me')
    expect(out).toMatch(/v:tag="x"/)
    expect(out).toContain('line="099.00"')
    const back = loadBytes(HOSP, enc(out))
    if (back.type !== 'cost-report') throw new Error()
    expect(back.parsed.report.cells.find((c) => c.sheet === 'A' && c.line === '060.00' && c.col === '003.00')?.value).toBe('340000')
    // derived snapshots updated on workspace export
    expect(back.parsed.report.cells.find((c) => c.sheet === 'C' && c.col === '003.00')?.value).toBe('0.5')
  })
  it('appends new cells and keeps deleted cells with extensions as explicit nil', () => {
    let t = sampleText(HOSP)
    t = t.replace('<CostReport xmlns="urn:mcrw:cost-report:1" version="1">', '<CostReport xmlns="urn:mcrw:cost-report:1" xmlns:v="urn:vendor:ext" version="1">')
    t = t.replace('<Cell line="003.00" col="001.00" kind="decimal" role="input">80000</Cell>', '<Cell line="003.00" col="001.00" kind="decimal" role="input" v:note="n">80000</Cell>')
    const l = loadBytes(HOSP, enc(t))
    if (l.type !== 'cost-report') throw new Error()
    let r = setCell(l.parsed.report, k('G-3', '0', 3, 1), undefined)
    r = setCell(r, k('A-8', '0', 2, 1), '030.00')
    r = setCell(r, k('A-8', '0', 2, 2), '-1000')
    const out = serializeReport(r, l.dom)
    expect(out).toMatch(/line="003\.00" col="001\.00" kind="decimal" role="input" v:note="n" nil="true"/)
    const back = loadBytes(HOSP, enc(out))
    if (back.type !== 'cost-report') throw new Error()
    expect(back.parsed.report.cells.filter((c) => c.sheet === 'A-8').length).toBe(5)
  })
  it('fresh serialization round-trips', () => {
    const r = load(SNF).parsed.report
    const back = loadBytes(SNF, enc(serializeReport(r, null)))
    if (back.type !== 'cost-report') throw new Error()
    expect(norm(back.parsed.report.cells)).toEqual(norm(r.cells.map((c) => ({ ...c, value: c.value === null ? null : c.kind === 'decimal' ? String(Number(c.value)) : c.value }))))
    expect(calc(back.parsed.report).settlement).toBe('15999.96')
  })
})

describe('ZIP-wrapped XML', () => {
  it('detects and extracts a single deflated XML entry with CRC verification', () => {
    const z = zipSync({ 'A0_105001_12312025.mcrx': sampleBytes(SNF), 'readme.txt': enc('hi') })
    const l = loadBytes('report.zip', z)
    expect(l.type).toBe('cost-report')
    expect(l.zipped).toBe(true)
    expect(l.notices.join(' ')).toMatch(/Ignored non-XML entry "readme.txt"/)
  })
  it('rejects ambiguous candidates, nested archives, traversal and corrupt CRC', () => {
    expect(() => extractSingleXml(zipSync({ 'a.xml': enc('<a/>'), 'b.mcrx': enc('<b/>') }))).toThrow(/Ambiguous/)
    expect(() => extractSingleXml(zipSync({ 'inner.zip': zipSync({ 'a.xml': enc('<a/>') }) }))).toThrow(ZipError)
    expect(() => extractSingleXml(zipSync({ '../evil.xml': enc('<a/>') }))).toThrow(/traversal/)
    const z = zipSync({ 'a.xml': [enc('<a>hello hello</a>'), { level: 0 }] })
    const dataStart = 30 + (z[26] | (z[27] << 8)) + (z[28] | (z[29] << 8)) // stored entry payload
    z[dataStart + 3] ^= 0x20
    expect(() => extractSingleXml(z)).toThrow(/CRC/)
  })
})

describe('portable CSV & ECR fallback', () => {
  it('portable CSV round-trips with separately supplied metadata', () => {
    const r = load(HOSP).parsed.report
    const csv = exportPortableCsv(r)
    const back = parsePortableCsv(csv, r.header)
    expect(back.errors).toEqual([])
    expect(calc(back.report!).settlement).toBe('172225.91')
  })
  it('portable CSV batch validation rejects bad rows without partial import', () => {
    const r = load(HOSP).parsed.report
    const back = parsePortableCsv('sheet,part,line,col,kind,role,value\nA,0,005.00,002.00,decimal,input,abc\n', r.header)
    expect(back.report).toBeNull()
    expect(back.errors.length).toBe(1)
  })
  it('ECR is raw-inspected only', () => {
    const e = inspectEcr('1 100001 header\n2 A000000 00500 00200 600000\n')
    expect(e.lines.length).toBe(2)
    expect(e.message).toMatch(/raw inspection/)
  })
})
