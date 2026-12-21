import { unzipSync, strToU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { sampleText } from '../test/fixtures'
import { BUNDLED_PACKS } from './rulepack'
import { calculate } from './calc'
import { ecrToReport, parseEcr } from './ecr'
import { collectFilingRecords, filingNames, recordId, recordText } from './ecrWriter'
import { parseType4, SHA256_SEAL, stampOf } from './ecrSeal'
import { filingZip, generateFilingPackage, verifyFilingPair } from './filing'
import type { CostReport } from './types'

const AT = new Date(2026, 11, 16, 14, 30, 5)
const sample = sampleText('HCRIS_310111_12312025_836258.ecr')

function realReport(): CostReport {
  const imported = ecrToReport(parseEcr(sample), { fullGrid: true })
  return imported.report!
}

describe('CMS ECR writer (Ch. 40 §4095 Table 1)', () => {
  const report = realReport()

  it('round-trips every filed Type 2 and Type 3 record of a real hospital report', () => {
    const { records, issues } = collectFilingRecords(report, null)
    expect(issues.filter((i) => i.level === 'error')).toEqual([])
    const written = new Map(records.map((r) => [recordId(r), r]))
    const original = parseEcr(sample)
    let compared = 0
    const mismatches: string[] = []
    for (const rec of [...original.labels, ...original.data]) {
      if (rec.wkshtCd === 'S000001' && rec.line >= '005.00' && rec.line <= '012.00') continue // contractor-use lines
      compared++
      const id = rec.raw.slice(0, 20)
      const out = written.get(id)
      if (!out) mismatches.push(`missing ${id}`)
      // HCRIS stores line numbers used as data without their subline ("30"); Table 1 writes them uniformly ("30.00").
      else if (out.payload.trim() !== rec.raw.slice(20).trim() && Number(out.payload) !== Number(rec.raw.slice(20))) mismatches.push(`${id}: "${rec.raw.slice(20).trim()}" → "${out.payload.trim()}"`)
    }
    expect(compared).toBeGreaterThan(5400)
    expect(mismatches).toEqual([])
    // Nothing extra beyond the filed records (the S Part I line 1 checkbox is already filed).
    expect(records.length).toBe(compared)
  })

  it('omits contractor-use Worksheet S Part I lines 5–12 from a provider file', () => {
    const { records } = collectFilingRecords(report, null)
    expect(records.filter((r) => r.wkshtCd === 'S000001').map((r) => r.line)).toEqual(['001.00', '004.00'])
  })

  it('names files ECNNNNNN.YYLC and PINNNNNN.YYLC', () => {
    expect(filingNames('310111', '2025-12-31')).toEqual({ ecr: 'EC310111.25A1', pi: 'PI310111.25A1' })
    expect(filingNames('310111', '2025-12-31', 'b', 2)).toEqual({ ecr: 'EC310111.25B2', pi: 'PI310111.25B2' })
  })

  it('formats numeric, alpha, line-number and label records exactly', () => {
    const { records } = collectFilingRecords(report, null)
    const text = records.map(recordText)
    expect(text).toContain('2A000000   30    0  03000ADULTS & PEDIATRICS')
    expect(text.every((l) => l.length <= 60)).toBe(true)
    const numeric = records.filter((r) => r.valueType === 'numeric')
    expect(numeric.every((r) => r.payload.length === 16 && !r.payload.includes('+'))).toBe(true)
    expect(numeric.some((r) => /^ *-?\.[0-9]/.test(r.payload))).toBe(true) // leading zero suppressed
    expect(numeric.every((r) => !/^ *-?0*\.?0*$/.test(r.payload))).toBe(true) // zero values dropped
    const lineRefs = records.filter((r) => /^A600/.test(r.wkshtCd) && (r.colToken === '3' || r.colToken === '7'))
    expect(lineRefs.length).toBeGreaterThan(0)
    expect(lineRefs.every((r) => /^[0-9]{1,3}\.[0-9]{2}$/.test(r.value))).toBe(true)
  })
})

describe('CMS filing package: ECR + Print Image + Worksheet S synchronization', () => {
  const report = realReport()
  const calc = calculate(report, BUNDLED_PACKS[0])

  it('produces an ECR that has exactly four record types', () => {
    const pkg = generateFilingPackage(report, calc, [], { at: AT })
    expect(pkg.issues.filter(i => i.level === 'error').map(i => i.message.split(':')[0])).toEqual(Array(6).fill('12930S'))
    const rows = pkg.ecr.text.split('\r\n')
    expect(rows.pop()).toBe('')
    expect(pkg.ecr.text.includes('\n') && !/[^\r]\n/.test(pkg.ecr.text)).toBe(true)
    expect(rows.every((r) => r.length <= 60)).toBe(true)
    expect(new Set(rows.map((r) => r[0]))).toEqual(new Set(['1', '2', '3', '4']))
    const upperExempt = (r: string) => r.startsWith('4') || (r.startsWith('1') && r.slice(11, 13) === ' 3')
    expect(rows.filter((r) => !upperExempt(r)).every((r) => r === r.toUpperCase())).toBe(true)
    expect(rows[0]).toBe('10000000000 1   310111' + '2025001' + '2025365' + '1' + '000' + 'P' + '001' + '2026350' + '2025365')
    expect(rows[1]).toBe('1           4       14:30')
    expect(rows.slice(-3).every((r) => r.startsWith('4'))).toBe(true)
    const ids = rows.filter((r) => r[0] === '2' || r[0] === '3').map((r) => r.slice(0, 20))
    expect(new Set(ids).size).toBe(ids.length) // edit 10500
    const reparsed = parseEcr(pkg.ecr.text)
    expect(reparsed.diagnostics.filter((d) => d.level === 'error')).toEqual([])
    expect(reparsed.header).toMatchObject({ ccn: '310111', fyb: '2025-01-01', fye: '2025-12-31', created: '2026-12-16', creationTime: '14:30' })
    expect(pkg.ecr.name).toBe('DRAFT_EC310111.25A1.txt')
    expect(pkg.pi.name).toBe('DRAFT_PI310111.25A1.txt')
  })

  it('packs the exact pair under matching Table 1 filenames', () => {
    const pkg = generateFilingPackage(report, calc, [], { at: AT, letter: 'B', sequence: 2 })
    const archive = filingZip(pkg)
    expect(archive.name).toBe('DRAFT_EC310111.25B2.zip')
    const files = unzipSync(archive.bytes)
    expect(Object.keys(files).sort()).toEqual(['EC310111.25B2', 'PI310111.25B2'])
    expect(files['EC310111.25B2']).toEqual(new Uint8Array(strToU8(pkg.ecr.text)))
    expect(files['PI310111.25B2']).toEqual(new Uint8Array(strToU8(pkg.pi.text)))
  })

  it('synchronizes encryption codes, dates and times across the ECR Type 1/4 records and Worksheet S of the PI', () => {
    const pkg = generateFilingPackage(report, calc, [], { at: AT })
    const t4 = parseType4(pkg.ecr.text.split('\r\n').filter((r) => r.startsWith('4')))
    expect(t4.errors).toEqual([])
    expect(t4).toMatchObject({ ecrCode: pkg.seal.ecrCode, piCode: pkg.seal.piCode, stamp: stampOf(AT), providerId: 'MCRW-SHA256' })
    expect(pkg.pi.text).toContain('1. [X] ELECTRONICALLY PREPARED COST REPORT')
    expect(pkg.pi.text).toContain(`ECR:                            12/16/2026  14:30:05   ${pkg.seal.ecrCode}`)
    expect(pkg.pi.text).toContain(`PI:                             12/16/2026  14:30:05   ${pkg.seal.piCode}`)
    const checks = verifyFilingPair(pkg.ecr.text, pkg.pi.text)
    expect(checks.filter((c) => !c.ok)).toEqual([])
    expect(checks.length).toBeGreaterThanOrEqual(10)
  })

  it('prints the same amounts in the PI as the ECR carries', () => {
    const pkg = generateFilingPackage(report, calc, [], { at: AT })
    const a = pkg.records.find((r) => r.wkshtCd === 'A000000' && r.line === '030.00' && r.colToken === '1')!
    const formatted = a.value.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    expect(pkg.pi.text).toContain(formatted)
    expect(pkg.pi.text.split('\f').length).toBeGreaterThan(50)
    expect(pkg.pi.text.split('\r\n').every((l) => l.replace('\f', '').length <= 132)).toBe(true)
  })

  it('detects tampering with either file', () => {
    const pkg = generateFilingPackage(report, calc, [], { at: AT })
    const ecr = pkg.ecr.text.replace('03000ADULTS & PEDIATRICS', '03000ADULTS & PEDIATRICZ')
    expect(verifyFilingPair(ecr, pkg.pi.text).find((c) => c.id === 'ecrCode')!.ok).toBe(false)
    const pi = pkg.pi.text.replace('PART III - SETTLEMENT SUMMARY', 'PART III - SETTLEMENT SUMMARX')
    expect(verifyFilingPair(pkg.ecr.text, pi).find((c) => c.id === 'piCode')!.ok).toBe(false)
  })

  it('blocks a fileable package while Level 1 edits remain and names the outputs as drafts', () => {
    const pkg = generateFilingPackage(report, calc, [{ code: '10350', level: 'I', message: 'FYB must precede FYE' }], { at: AT })
    expect(pkg.fileable).toBe(false)
    expect(pkg.blockers[0]).toContain('10350')
    expect(pkg.ecr.name).toBe('DRAFT_EC310111.25A1.txt')
    expect(pkg.pi.name).toBe('DRAFT_PI310111.25A1.txt')
  })

  it('labels the bundled seal as not CMS-issued', () => {
    expect(SHA256_SEAL.cmsIssued).toBe(false)
    const pkg = generateFilingPackage(report, calc, [], { at: AT })
    expect(pkg.issues.some((i) => i.level === 'info' && i.message.includes('CMS-issued encryption module'))).toBe(true)
  })
})

describe('Independent checks on serialized drafts', () => {
  const pkg = generateFilingPackage(realReport(), null, [], { at: AT, vendorInfo: 'Mixed case' })
  const { text } = pkg.ecr
  const fails = (input: string) => verifyFilingPair(input, pkg.pi.text).filter(x => !x.ok).map(x => x.id)
  it('rejects malformed trailer order, dates and provider even if content hashes agree', () => {
    expect(fails(text.replace('MCRW-SHA256', 'OTHER'))).toContain('provider')
    expect(fails(text.replace('14:30:05', '14:30:99'))).toContain('type4')
    const rows = text.trimEnd().split('\r\n')
    const trailers = rows.splice(-3).reverse()
    expect(fails([...rows, ...trailers].join('\r\n') + '\r\n')).toContain('type4')
    expect(fails(text.slice(0, -2))).toContain('lines')
  })
  it('uses the period specification and blocks unapproved output without any worksheet findings', () => {
    expect(pkg.fileable).toBe(false)
    expect(pkg.ecr.name).toMatch(/^DRAFT_/)
    expect(pkg.pi.text).toContain('DRAFT - MCR WORKSTATION')
    expect(fails(text)).toEqual([])
  })
})
