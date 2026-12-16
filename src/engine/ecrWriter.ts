import { isIsoDate } from './rulepack'
// CMS-2552-10 Electronic Cost Report (ECR) writer — PRM-II Ch. 40 §4095 Table 1 record specifications.
// Builds the fixed-width file from the workspace at its CMS coordinates (ECR/HCRIS imports and Full CMS Grid entries),
// with live calculated values, so the ECR, the Print Image (printImage.ts) and Worksheet S share one record set.
//
// Record layout (one-based, inclusive). Every record ≤ 60 bytes, upper case, CRLF terminated (Table 1 rules 1–3).
//   Type 1 #1  1 '1' | 2-11 future use | 12 ' ' | 13 '1' | 14-16 spaces | 17-22 CCN | 23-29 FYB | 30-36 FYE | 37 '1'
//              | 38-40 vendor code | 41 P/M | 42-44 software version | 45-51 creation date | 52-58 ECR spec date
//   Type 1 #3  vendor information, left-justified 21-60 (optional; exempt from the upper-case rule)
//   Type 1 #4  creation time HH:MM in 21-25
//   Type 2     1 '2' | 2-8 worksheet indicator | 9-10 spaces | 11-13 line | 14-15 subline | 16-18 column | 19-20 subcolumn
//              | Worksheet A labels: 21-25 cost center code + 26-60 label; B-1 style headings: 21-30; I-1 statistics: 21-56
//   Type 3     same identifier | numeric 21-36 right-justified (no '+', leading zero suppressed, zero values dropped)
//              | alpha 21-56 left-justified (Y/N answers, MM/DD/YYYY dates)
//   Type 4     records 1, 1.01, 1.02 — encryption code and date/time stamp (ecrSeal.ts)
// Table 1 defines exactly four record types; Table 6 edit 10000 rejects any other first digit, so no Type 5 is written.
import { cmsCatalogFor, type CmsWorksheet } from '../data/cmsCatalog'
import type { CalcResult } from './calc'
import { A6_RE } from './cmsWorksheets'
import { isDecimalLexical } from './decimal'
import { ecrNumericField, isoToJulian } from './hcrisEcr'
import { isoToMdy, type FilingStamp } from './ecrSeal'
import type { Cell, CostReport, Form } from './types'

/** ECR specification dates published in Ch. 40 §4095 Table 1 (Rev. 26), newest first. */
export const ECR_SPEC_DATES_2552_10 = ['2026181', '2025365', '2025181', '2024275', '2023274', '2023213', '2023091', '2023001', '2022274', '2021365', '2019365', '2018273', '2018031', '2017305', '2017274',
  '2016274', '2015274', '2015181', '2014274', '2014181', '2013274', '2012275', '2012182', '2010121'] as const
export function specForPeriod(fye: string): string {
  const end = isoToJulian(fye)
  return ECR_SPEC_DATES_2552_10.find(d => d <= end) ?? '2010121'
}

export const MCR_VERSION_DIGIT: Partial<Record<Form, string>> = { 'CMS-2552-10': '1' }

export interface EcrWriterOptions {
  /** CMS-assigned three-character vendor code (Table 1 positions 38–40; position 38 is the test-case letter). */
  vendorCode?: string
  /** P = PC, M = mainframe. */
  equipment?: 'P' | 'M'
  /** Three-digit extract software version, incremented with each recompile (positions 42–44). */
  softwareVersion?: string
  specDate?: string
  /** Optional Type 1 record 3 vendor information (≤ 40 characters). */
  vendorInfo?: string
}

export interface FilingRecord {
  type: '2' | '3'
  wkshtCd: string
  /** NNN.SS */
  line: string
  /** Column token as filed ("1", "5A") and subcolumn ("00"–"99"). */
  colToken: string
  subcol: string
  /** Bytes 21–60 of the record, right-trimmed. */
  payload: string
  valueType: 'numeric' | 'alpha' | 'label' | 'heading'
  /** Value as printed (numeric text or alpha text). */
  value: string
  /** Workspace address the value came from (jump-to), or '' for a synthesized record. */
  address: string
}

export interface WriterIssue {
  level: 'error' | 'warning' | 'info'
  message: string
  address?: string
}

/** Columns whose values are Worksheet A line numbers (Table 1: "the placement of the line and subline numbers as data must be uniform"). */
function isLineAsData(code: string, col: string): boolean {
  if (A6_RE.test(code)) return col === '003.00' || col === '007.00' || col === '010.00'
  if (code === 'A800000') return col === '004.00' || col === '005.00'
  if (code === 'A810000') return col === '001.00' || col === '007.00'
  if (/^A82/.test(code)) return col === '001.00'
  if (code === 'B200000') return col === '003.00'
  return false
}

/** Worksheet S Part I lines 5–12 are contractor-use fields; a provider's ECR never carries them (§4003.1). */
const contractorOnly = (code: string, line: string) => code === 'S000001' && line >= '005.00' && line <= '012.00'
/** Worksheet S Part I line 1 date/time and line 2 are printed from the file stamp, not filed as data (Table 3 lists only L1 C1). */
const stampOnly = (code: string, line: string, col: string) => code === 'S000001' && ((line === '001.00' && col !== '001.00') || line === '002.00')

const lineField = (line: string) => {
  const [i, s] = line.split('.')
  return String(Number(i)).padStart(3) + (s === '00' ? '  ' : String(Number(s)).padStart(2))
}
const colField = (token: string, sub: string) => token.padStart(3) + (sub === '00' ? '  ' : String(Number(sub)).padStart(2))

export const recordId = (r: Pick<FilingRecord, 'type' | 'wkshtCd' | 'line' | 'colToken' | 'subcol'>) =>
  `${r.type}${r.wkshtCd}  ${lineField(r.line)}${colField(r.colToken, r.subcol)}`

export const recordText = (r: FilingRecord) => `${recordId(r)}${r.payload}`.replace(/ +$/, '')

interface CmsCoord {
  sheet: string
  part: string
  /** Seven-character indicator of a non-base instance, if any. */
  code?: string
  kind: 'data' | 'label' | 'heading'
  line: string
  col: string
}

/** Decode a workspace address (or cmsKey) that carries a CMS coordinate. */
function cmsCoordOf(address: string, fromCmsKey = false): CmsCoord | null {
  const [sheet, rawPart, line, col] = address.split('/')
  if (!sheet || !rawPart || !line || !col) return null
  let part = rawPart
  let kind: CmsCoord['kind'] = 'data'
  if (part.endsWith('-LABEL')) { kind = 'label'; part = part.slice(0, -6) }
  else if (part.endsWith('-HEADING')) { kind = 'heading'; part = part.slice(0, -8) }
  const m = /^(.+?)-CMS(?:-([0-9A-Z*]{7}))?$/.exec(part)
  if (m) return { sheet, part: m[1], code: m[2], kind, line, col }
  // Engine cells keep the base-instance CMS coordinate in cmsKey; Worksheet A column 0 there is the Type 2 label.
  if (fromCmsKey && sheet === 'A' && part === '0' && col === '000.00') kind = 'label'
  if (kind !== 'data' || fromCmsKey) return { sheet, part, kind, line, col }
  return null
}

function baseCode(form: Form, byPart: Map<string, CmsWorksheet>, sheet: string, part: string): string | null {
  if (sheet === 'A-6') return 'A6000A0'
  if (form === 'CMS-2552-10' && sheet === 'G-2') return 'G200000'
  return byPart.get(`${sheet}/${part}`)?.cmsCode ?? null
}

/** Heading indicator for a data indicator: 'B100000' → 'B10000*', 'H110002' → 'H11002*'. */
export const headingCodeOf = (data: string) => `${data.slice(0, 5)}${data[6]}*`

const isoDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/

function columnToken(col: string): { token: string; sub: string } | null {
  const m = /^([0-9]{0,2}[0-9A-Z])\.([0-9]{2})$/.exec(col.replace(/^0+(?=[0-9A-Z][0-9A-Z]?\.)/, ''))
  if (!m) return null
  return { token: m[1].replace(/^0+(?=.)/, ''), sub: m[2] }
}

function lineAsData(v: string): string | null {
  const t = v.trim()
  const m = /^0*([0-9]{1,3})(?:\.([0-9]{1,2}))?$/.exec(t)
  if (!m) return null
  return `${Number(m[1])}.${((m[2] ?? '') + '00').slice(0, 2)}`
}

/** Fallback Table 5 cost center code for a Worksheet A line without a filed code: standard line code or line×100+subline. */
function fallbackCostCenterCode(aLayout: CmsWorksheet | undefined, line: string): string {
  const row = aLayout?.rows.find((r) => r.line === line)
  if (row?.costCenterCode) return row.costCenterCode
  const [i, s] = line.split('.')
  return String(Number(i) * 100 + Number(s)).padStart(5, '0')
}

const ascii = (s: string) => s.normalize('NFKD').replace(/[^\x20-\x7e]/g, ' ')

export interface CollectResult {
  records: FilingRecord[]
  issues: WriterIssue[]
}

/** Every Type 2 / Type 3 record of the report at its CMS coordinates, with calculated values applied. */
export function collectFilingRecords(report: CostReport, calc: CalcResult | null): CollectResult {
  const form = report.header.form
  const issues: WriterIssue[] = []
  const catalog = cmsCatalogFor(form)
  const byPart = new Map(catalog.worksheets.map((w) => [`${w.sheet}/${w.part}`, w]))
  const aLayout = byPart.get('A/0')
  const records = new Map<string, FilingRecord>()
  const labelCodes = new Map<string, string>()

  const add = (address: string, coordKey: string, cell: Pick<Cell, 'kind' | 'value' | 'costCenterCode'>, fromCmsKey = false) => {
    const c = cmsCoordOf(coordKey, fromCmsKey)
    if (!c) return
    const value = cell.value
    if (value === null || value.trim() === '') return
    const code = c.kind === 'heading'
      ? (c.code ? headingCodeOf(c.code) : byPart.get(`${c.sheet}/${c.part}`)?.headingCode ?? null)
      : c.code ?? baseCode(form, byPart, c.sheet, c.part)
    if (!code || !/^[0-9A-Z*]{7}$/.test(code)) {
      issues.push({ level: 'warning', address, message: `${coordKey}: no CMS worksheet indicator for ${c.sheet} Part ${c.part}; not written` })
      return
    }
    if (contractorOnly(code, c.line) || stampOnly(code, c.line, c.col)) return
    const ct = columnToken(c.col)
    if (!/^[0-9]{3}\.[0-9]{2}$/.test(c.line) || !ct) {
      issues.push({ level: 'error', address, message: `${coordKey}: line/column cannot be expressed in ECR positions 11–20` })
      return
    }
    if (cell.kind === 'decimal' && !isDecimalLexical(value.trim())) issues.push({ level: 'error', address, message: '10850: Expected a numeric field at ' + address })
    if (cell.kind === 'boolean' && !['true', 'false', 'Y', 'N'].includes(value)) issues.push({ level: 'error', address, message: '10550: Expected Y or N at ' + address })
    if (cell.kind === 'date' && !isIsoDate(value)) issues.push({ level: 'error', address, message: '11000: Invalid date at ' + address })
    const type: '2' | '3' = c.kind === 'data' ? '3' : '2'
    let payload: string, valueType: FilingRecord['valueType'], printed: string
    if (c.kind === 'label') {
      const isA = code === 'A000000' && ct.token === '0'
      const text = ascii(value).toUpperCase().trim()
      if (isA) {
        const cc = (cell.costCenterCode ?? labelCodes.get(c.line) ?? fallbackCostCenterCode(aLayout, c.line)).padStart(5, '0').slice(-5)
        if (text.length > 35) issues.push({ level: 'warning', address, message: `Worksheet A line ${Number(c.line)} label truncated to 35 characters` })
        payload = `${cc}${text.slice(0, 35)}`
      } else {
        if (text.length > 36) issues.push({ level: 'warning', address, message: `${code} line ${Number(c.line)} label truncated to 36 characters` })
        payload = text.slice(0, 36)
      }
      valueType = 'label'
      printed = isA ? payload.slice(5) : payload
    } else if (c.kind === 'heading') {
      const text = ascii(value).toUpperCase().trim()
      if (text.length > 10) issues.push({ level: 'warning', address, message: `${code} column ${ct.token} heading truncated to 10 characters` })
      payload = text.slice(0, 10)
      valueType = 'heading'
      printed = payload
    } else if (isLineAsData(code, c.col) && lineAsData(value)) {
      printed = lineAsData(value)!
      payload = ecrNumericField(printed)!
      valueType = 'numeric'
    } else if (isDecimalLexical(value.trim()) && (cell.kind === 'decimal' || (cell.kind === 'text' && /^-?[0-9]*\.[0-9]+$/.test(value.trim())))) {
      if (/^-?0*(\.0*)?$/.test(value.trim())) return // "All records with zero values are dropped."
      const field = ecrNumericField(value)
      if (field === null) {
        issues.push({ level: 'error', address, message: `${code} L${Number(c.line)} C${ct.token}: ${value} does not fit the 16-byte numeric field` })
        return
      }
      payload = field
      valueType = 'numeric'
      printed = field.trim()
    } else {
      let text = value.trim()
      if (cell.kind === 'boolean') text = text === 'true' ? 'Y' : text === 'false' ? 'N' : text
      else if (cell.kind === 'date' || isoDate.test(text)) text = isoDate.test(text) ? isoToMdy(text) : text
      text = ascii(text).toUpperCase()
      if (text.length > 36) issues.push({ level: 'error', address, message: `${code} L${Number(c.line)} C${ct.token}: alpha value truncated to 36 characters` })
      payload = text.slice(0, 36)
      valueType = 'alpha'
      printed = payload.trim()
    }
    const rec: FilingRecord = { type, wkshtCd: code, line: c.line, colToken: ct.token, subcol: ct.sub, payload, valueType, value: printed, address }
    const id = recordId(rec)
    const prior = records.get(id)
    if (prior) {
      if (prior.payload.trim() !== payload.trim())
        issues.push({ level: 'error', address, message: `10500: Duplicate record identifier ${id.trim()}: kept "${prior.value}" from ${prior.address}, ignored "${printed}"` })
      return
    }
    if (isA(rec)) labelCodes.set(rec.line, payload.slice(0, 5))
    records.set(id, rec)
  }
  const isA = (r: FilingRecord) => r.type === '2' && r.wkshtCd === 'A000000' && r.colToken === '0'

  const derived = calc?.derived ?? new Map<string, string | null>()
  const seen = new Set<string>()
  // Labels first so their cost center codes are known, then data (engine cells resolve through their cmsKey).
  const ordered = [...report.cells].sort((a, b) => Number(!a.part.endsWith('-LABEL')) - Number(!b.part.endsWith('-LABEL')))
  for (const cell of ordered) {
    const address = `${cell.sheet}/${cell.part}/${cell.line}/${cell.col}`
    seen.add(address)
    // Engine cells projected from a CMS field take a calculated value only when the engine derives them; CMS-coordinate
    // cells take the live CMS calculation.
    const live = derived.has(address) && (!cell.cmsKey || cell.role !== 'input')
    const value = live ? derived.get(address) ?? null : cell.value
    add(address, cell.cmsKey ?? address, { ...cell, value }, !!cell.cmsKey)
  }
  for (const [address, value] of derived) {
    if (seen.has(address) || !cmsCoordOf(address)) continue
    add(address, address, { kind: 'decimal', value })
  }

  // Worksheet S Part I line 1 column 1: electronically prepared cost report.
  const s1: FilingRecord = { type: '3', wkshtCd: 'S000001', line: '001.00', colToken: '1', subcol: '00', payload: 'X', valueType: 'alpha', value: 'X', address: '' }
  records.set(recordId(s1), { ...s1, address: records.get(recordId(s1))?.address ?? '' })

  // Table 1: "Worksheet A cost center labels must be furnished for every cost center with cost or charge data anywhere in the cost report."
  const labelled = new Set([...records.values()].filter(isA).map((r) => r.line))
  const aDataLines = new Set([...records.values()].filter((r) => r.type === '3' && r.wkshtCd === 'A000000' && Number(r.line) < 200 && r.line !== '118.00').map((r) => r.line))
  for (const line of aDataLines) {
    if (labelled.has(line)) continue
    const row = aLayout?.rows.find((r) => r.line === line)
    const text = ascii(row?.label ?? `COST CENTER ${Number(line)}`).toUpperCase()
    const rec: FilingRecord = { type: '2', wkshtCd: 'A000000', line, colToken: '0', subcol: '00', payload: `${fallbackCostCenterCode(aLayout, line)}${text.slice(0, 35)}`, valueType: 'label', value: text, address: '' }
    records.set(recordId(rec), rec)
    issues.push({ level: 'warning', message: `Worksheet A line ${Number(line)} has data but no label; the standard label "${text.slice(0, 35)}" was supplied` })
  }

  const sorted = [...records.values()].sort((a, b) => {
    const ia = recordId(a), ib = recordId(b)
    return ia < ib ? -1 : ia > ib ? 1 : 0
  })
  return { records: sorted, issues }
}

export interface EcrBuild {
  name: string
  /** Types 1–3 (the content the encryption code covers), CRLF terminated. */
  body: string
  records: FilingRecord[]
  type1: string[]
  issues: WriterIssue[]
}

/** File names from Table 1: ECNNNNNN.YYLC and PINNNNNN.YYLC. */
export function filingNames(ccn: string, fye: string, letter = 'A', sequence = 1): { ecr: string; pi: string } {
  const yy = fye.slice(2, 4)
  const tail = `${ccn}.${yy}${letter.toUpperCase().slice(0, 1)}${String(sequence).slice(-1)}`
  return { ecr: `EC${tail}`, pi: `PI${tail}` }
}

export function buildType1(report: CostReport, stamp: FilingStamp, opts: EcrWriterOptions = {}): { records: string[]; issues: WriterIssue[] } {
  const h = report.header
  const issues: WriterIssue[] = []
  const digit = MCR_VERSION_DIGIT[h.form]
  if (!digit) issues.push({ level: 'error', message: `${h.form} ECR output is not implemented; only Form CMS-2552-10 (MCR version 1) is supported` })
  const vendor = (opts.vendorCode ?? '000').toUpperCase()
  if (!/^[0-9A-Z]{3}$/.test(vendor)) issues.push({ level: 'error', message: `Vendor code "${vendor}" must be three alphanumeric characters (Table 1 positions 38–40)` })
  const version = (opts.softwareVersion ?? '001')
  if (!/^[0-9]{3}$/.test(version)) issues.push({ level: 'error', message: `Software version "${version}" must be three digits (positions 42–44)` })
  const effective = specForPeriod(h.fye)
  const spec = opts.specDate ?? effective
  if (spec !== effective) issues.push({ level: 'error', message: 'Selected specification date does not match period default ' + effective })
  if (!(ECR_SPEC_DATES_2552_10 as readonly string[]).includes(spec)) issues.push({ level: 'error', message: `ECR specification date ${spec} is not one listed in Ch. 40 §4095 Table 1` })
  if (!/^[0-9]{6}$/.test(h.ccn)) issues.push({ level: 'error', message: `CCN "${h.ccn}" must be six digits (positions 17–22)` })
  if (!isIsoDate(h.fyb) || !isIsoDate(h.fye) || h.fyb >= h.fye) issues.push({ level: 'error', message: `Fiscal period ${h.fyb} – ${h.fye} must be two valid dates with FYB before FYE` })
  const ccn = h.ccn.replace(/[^0-9]/g, '0').padStart(6, '0').slice(-6)
  const julian = (iso: string) => (isIsoDate(iso) ? isoToJulian(iso) : '0000000')
  const rec1 = `1${'0'.repeat(10)} 1   ${ccn}${julian(h.fyb)}${julian(h.fye)}${digit ?? '?'}${vendor.replace(/[^0-9A-Z]/g, ' ').padEnd(3).slice(0, 3)}${opts.equipment ?? 'P'}${version.replace(/[^0-9]/g, '0').padStart(3, '0').slice(-3)}${isoToJulian(stamp.date)}${/^\d{7}$/.test(spec) ? spec : effective}`
  const records = [rec1]
  const info = (opts.vendorInfo ?? '').replace(/[^\x20-\x7e]/g, ' ').trim()
  if (info) records.push(`1${' '.repeat(10)} 3${' '.repeat(7)}${info.slice(0, 40)}`)
  records.push(`1${' '.repeat(10)} 4${' '.repeat(7)}${stamp.time.slice(0, 5)}`)
  return { records, issues }
}

/** Types 1–3 of the ECR. Type 4 (encryption) is appended by filing.ts once the Print Image is sealed. */
export function buildEcrBody(report: CostReport, calc: CalcResult | null, stamp: FilingStamp, opts: EcrWriterOptions = {}): EcrBuild {
  const t1 = buildType1(report, stamp, opts)
  const { records, issues } = collectFilingRecords(report, calc)
  const lines = [...t1.records, ...records.map(recordText)]
  for (const [i, l] of lines.entries()) {
    if (l.length > 60) issues.push({ level: 'error', message: `Record ${i + 1} is ${l.length} characters; the maximum is 60 (edit 10050)` })
  }
  if (!records.some((r) => r.type === '3' && r.wkshtCd !== 'S000001')) issues.push({ level: 'error', message: 'The report has no data at CMS worksheet coordinates. Import an ECR/HCRIS report or enter the worksheets in the Full CMS Grid.' })
  return {
    name: filingNames(report.header.ccn, report.header.fye).ecr,
    body: lines.join('\r\n') + '\r\n',
    records,
    type1: t1.records,
    issues: [...t1.issues, ...issues],
  }
}

