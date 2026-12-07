// CMS ECR / EC fixed-width parser — docs/MCRX_FORMAT_SPEC.md "Public CMS ECR / EC Fixed-Width Specification
// (PRM Part 2 Ch. 40 §4095 & Ch. 41)". Clean-room implementation from the public record layouts:
// Type 1 header (+ continuation records), Type 2 labels, Type 3 data and an opaque Type 4 integrity trailer.
// All offsets below are one-based and inclusive, read before trimming.
import { compareAddress, k, pad } from './address'
import { lookupCell } from './catalog'
import { lookupWkshtCd, type WkshtTarget } from './cmsWorksheets'
import { canonical, D, isDecimalLexical } from './decimal'
import { validateHeader } from './mcrx'
import { isIsoDate } from './rulepack'
import type { Cell, CostReport, Form, Header } from './types'

export interface EcrDiagnostic {
  level: 'error' | 'warning' | 'info'
  message: string
  row?: number
  byte?: number
}

export interface EcrContinuation {
  row: number
  recordNo: string
  payload: string
  raw: string
}

export interface EcrHeader {
  row: number
  raw: string
  reserved: string
  ccn: string
  fybJulian: string
  fyeJulian: string
  fyb: string | null
  fye: string | null
  formDigit: string
  form: Form | null
  vendorCode: string
  equipment: string
  softwareVersion: string
  createdJulian: string
  created: string | null
  specDate: string
  creationTime: string | null
  continuation: EcrContinuation[]
}

export interface EcrRecord {
  row: number
  raw: string
  type: '2' | '3'
  wkshtCd: string
  lineBase: string
  subline: string
  colToken: string
  subcol: string
  /** Canonical NNN.SS line (base + subline). */
  line: string
  /** Canonical NNN.SS column, or null for a letter-coded column token kept as a source key. */
  col: string | null
  /** Source column key: canonical NNN.SS or `<token>.<sub>` for letter columns. */
  colKey: string
  /** Bytes 21–60 verbatim. */
  payload: string
  valueType: 'alpha' | 'numeric' | 'label'
  /** Alpha: right-stripped text. Numeric: signed decimal with a leading zero added. Label: trimmed label text. */
  value: string
  costCenterCode?: string
}

export interface EcrFile {
  name: string
  rowCount: number
  crlf: boolean
  header: EcrHeader | null
  labels: EcrRecord[]
  data: EcrRecord[]
  trailer: { row: number; raw: string }[]
  counts: { type1: number; type2: number; type3: number; type4: number; other: number }
  diagnostics: EcrDiagnostic[]
}

export const ECR_FORM_DIGITS: Record<string, Form> = { '1': 'CMS-2552-10', '3': 'CMS-2540-10' }
/** Specification dates whose Table 1–3 layout this adapter implements. */
export const SUPPORTED_SPEC_DATES: Record<Form, string[]> = { 'CMS-2552-10': ['2025365'], 'CMS-2540-10': ['2021090'] }

export const srcKey = (r: Pick<EcrRecord, 'wkshtCd' | 'line' | 'colKey'>) => `${r.wkshtCd} L${r.line} C${r.colKey}`

/** CMS "Julian" YYYYDDD → ISO date, or null when the ordinal day is out of range for the year. */
export function julianToIso(s: string): string | null {
  if (!/^[0-9]{7}$/.test(s)) return null
  const y = Number(s.slice(0, 4)), d = Number(s.slice(4))
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
  if (d < 1 || d > (leap ? 366 : 365)) return null
  const dt = new Date(Date.UTC(y, 0, d))
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

/** MM/DD/YYYY → ISO when it is a real calendar date. */
export function mdyToIso(s: string): string | null {
  const m = /^([0-9]{2})\/([0-9]{2})\/([0-9]{4})$/.exec(s.trim())
  if (!m) return null
  const iso = `${m[3]}-${m[1]}-${m[2]}`
  return isIsoDate(iso) ? iso : null
}

const NUMERIC_FIELD_RE = /^ *-?[0-9]*\.?[0-9]+$/

/** Wire numeric (".0800", "-50000", "60.00") → lexical decimal with a leading zero ("0.0800"). */
export function wireNumeric(s: string): string | null {
  const t = s.trim()
  if (!/^-?[0-9]*\.?[0-9]+$/.test(t) || /^-?[0-9]*\.$/.test(t)) return null
  const neg = t.startsWith('-')
  let body = neg ? t.slice(1) : t
  if (body.startsWith('.')) body = `0${body}`
  return `${neg ? '-' : ''}${body}`
}

function fail(d: EcrDiagnostic[], x: EcrDiagnostic): null {
  d.push(x)
  return null
}
function skip(u: UnmappedRecord[], x: UnmappedRecord): void {
  u.push(x)
}

function coordBase(raw: string): string | null {
  const t = raw.trim()
  return /^[0-9]{1,3}$/.test(t) ? t.padStart(3, '0') : null
}
function coordSub(raw: string): string | null {
  const t = raw.trim()
  if (t === '') return '00'
  return /^[0-9]{1,2}$/.test(t) ? t.padStart(2, '0') : null
}

/** Parse ECR text. Never throws: unsupported/malformed input yields diagnostics with raw rows retained. */
export function parseEcr(text: string, name = 'upload.ecr'): EcrFile {
  const diagnostics: EcrDiagnostic[] = []
  const crlf = /\r\n/.test(text)
  if (!crlf && /\n/.test(text)) diagnostics.push({ level: 'warning', message: 'Wire-format deviation: LF-only line endings (CMS requires CRLF on micro systems)' })
  const physical = text.split(/\r?\n/)
  if (physical.length && physical[physical.length - 1] === '') physical.pop()
  const out: EcrFile = { name, rowCount: physical.length, crlf, header: null, labels: [], data: [], trailer: [], counts: { type1: 0, type2: 0, type3: 0, type4: 0, other: 0 }, diagnostics }
  let lowercaseRows = 0
  let inTrailer = false
  physical.forEach((raw, i) => {
    const row = i + 1
    const t = raw[0]
    if (t === '4') {
      if (!out.header) diagnostics.push({ level: 'error', row, message: 'Type 4 integrity record precedes the Type 1 header' })
      out.counts.type4++
      inTrailer = true
      out.trailer.push({ row, raw })
      return
    }
    if (raw.length > 60) diagnostics.push({ level: 'error', row, byte: 61, message: `Record is ${raw.length} bytes; the maximum is 60` })
    const bad = /[^\x20-\x7e]/.exec(raw)
    if (bad) diagnostics.push({ level: 'error', row, byte: bad.index + 1, message: 'Unexpected non-printable or non-ASCII byte' })
    if (/[a-z]/.test(raw)) lowercaseRows++
    if (raw.trim() === '') {
      diagnostics.push({ level: 'warning', row, message: 'Blank record skipped' })
      return
    }
    if (inTrailer) diagnostics.push({ level: 'error', row, message: `Type ${t} record after the Type 4 integrity trailer (out of order)` })
    if (t === '1') {
      out.counts.type1++
      parseType1(raw, row, out)
      return
    }
    if (t === '2' || t === '3') {
      if (!out.header) diagnostics.push({ level: 'error', row, message: 'Data record precedes the Type 1 header record 1' })
      out.counts[t === '2' ? 'type2' : 'type3']++
      const rec = parseType23(raw, row, t, diagnostics, out.header?.form)
      if (rec) (t === '2' ? out.labels : out.data).push(rec)
      return
    }
    out.counts.other++
    diagnostics.push({ level: 'error', row, byte: 1, message: `Unknown record type "${t}"` })
  })
  if (lowercaseRows) diagnostics.push({ level: 'warning', message: `Wire-format deviation: ${lowercaseRows} record(s) contain lowercase letters (CMS requires uppercase alpha)` })
  if (!physical.length || physical[0][0] !== '1') diagnostics.push({ level: 'error', row: 1, byte: 1, message: 'File must start with Type 1 record 1' })
  if (!out.trailer.length) diagnostics.push({ level: 'info', message: 'No Type 4 integrity trailer — acceptable for analytical import only' })
  else diagnostics.push({ level: 'info', message: `${out.trailer.length} Type 4 integrity record(s) retained as opaque bytes; integrity is unverified (no public algorithm)` })
  return out
}

function parseType1(raw: string, row: number, out: EcrFile) {
  const d = out.diagnostics
  const recordNo = raw.slice(11, 13).trim()
  if (recordNo === '1' && raw[11] === ' ') {
    if (out.header) {
      d.push({ level: 'error', row, message: 'Duplicate Type 1 record 1' })
      return
    }
    if (row !== 1) d.push({ level: 'error', row, message: 'Type 1 record 1 must be the first record' })
    if (raw.length < 58) d.push({ level: 'error', row, byte: raw.length + 1, message: `Type 1 record 1 is ${raw.length} bytes; fields extend to byte 58` })
    if (raw.slice(13, 16).trim() !== '') d.push({ level: 'warning', row, byte: 14, message: 'Bytes 14–16 must be spaces' })
    const f = (a: number, b: number) => raw.slice(a - 1, b)
    const ccn = f(17, 22)
    if (!/^[0-9]{6}$/.test(ccn)) d.push({ level: 'error', row, byte: 17, message: `CCN "${ccn}" must be six digits` })
    const fybJulian = f(23, 29), fyeJulian = f(30, 36), createdJulian = f(45, 51)
    const fyb = julianToIso(fybJulian), fye = julianToIso(fyeJulian), created = julianToIso(createdJulian)
    if (!fyb) d.push({ level: 'error', row, byte: 23, message: `FYB "${fybJulian}" is not a valid YYYYDDD date` })
    if (!fye) d.push({ level: 'error', row, byte: 30, message: `FYE "${fyeJulian}" is not a valid YYYYDDD date` })
    if (fyb && fye && fyb >= fye) d.push({ level: 'error', row, byte: 23, message: `FYB ${fyb} must precede FYE ${fye}` })
    if (!created) d.push({ level: 'warning', row, byte: 45, message: `Creation date "${createdJulian}" is not a valid YYYYDDD date` })
    const formDigit = f(37, 37)
    const form = ECR_FORM_DIGITS[formDigit] ?? null
    if (!form) d.push({ level: 'error', row, byte: 37, message: `Unsupported MCR form digit "${formDigit}" (1 = CMS-2552-10, 3 = CMS-2540-10)` })
    const equipment = f(41, 41)
    if (equipment !== 'P' && equipment !== 'M') d.push({ level: 'warning', row, byte: 41, message: `Equipment code "${equipment}" should be P or M` })
    const specDate = f(52, 58)
    if (!julianToIso(specDate)) d.push({ level: 'error', row, byte: 52, message: `Specification date "${specDate}" is not a valid YYYYDDD date` })
    else if (form && !SUPPORTED_SPEC_DATES[form].includes(specDate))
      d.push({ level: 'warning', row, byte: 52, message: `Specification date ${specDate} is not a verified ${form} revision (${SUPPORTED_SPEC_DATES[form].join(', ')}); parsed for inspection using the available layout` })
    out.header = {
      row, raw, reserved: f(2, 11), ccn, fybJulian, fyeJulian, fyb, fye, formDigit, form, vendorCode: f(38, 40), equipment,
      softwareVersion: f(42, 44), createdJulian, created, specDate, creationTime: null, continuation: [],
    }
    return
  }
  if (!out.header) {
    out.diagnostics.push({ level: 'error', row, message: 'Type 1 continuation record precedes record 1' })
    return
  }
  if (raw.slice(1, 11).trim() !== '') d.push({ level: 'warning', row, byte: 2, message: 'Continuation bytes 2–11 must be spaces' })
  if (!/^[0-9]+$/.test(recordNo)) d.push({ level: 'error', row, byte: 12, message: `Continuation record number "${raw.slice(11, 13)}" is not numeric` })
  const payload = raw.slice(20, 60)
  out.header.continuation.push({ row, recordNo, payload, raw })
  const timeRecord = out.header.form === 'CMS-2540-10' ? '7' : '4'
  if (recordNo === timeRecord) {
    const tm = raw.slice(20, 25)
    if (/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(tm)) out.header.creationTime = tm
    else d.push({ level: 'warning', row, byte: 21, message: `Creation time "${tm}" is not HH:MM` })
  }
}

function parseType23(raw: string, row: number, t: '2' | '3', d: EcrDiagnostic[], form?: Form | null): EcrRecord | null {
  if (raw.length < 21) {
    d.push({ level: 'error', row, byte: raw.length + 1, message: `Type ${t} record is ${raw.length} bytes; coordinates and payload need at least 21` })
    return null
  }
  const wkshtCd = raw.slice(1, 8)
  if (!/^[A-Z0-9*]{7}$/.test(wkshtCd.toUpperCase())) d.push({ level: 'error', row, byte: 2, message: `Worksheet indicator "${wkshtCd}" must be seven alphanumerics` })
  if (raw.slice(8, 10) !== '  ') d.push({ level: 'warning', row, byte: 9, message: 'Bytes 9–10 must be spaces' })
  const lb = coordBase(raw.slice(10, 13)), ls = coordSub(raw.slice(13, 15))
  const colRaw = raw.slice(15, 18).trim(), cs = coordSub(raw.slice(18, 20))
  if (!lb) return fail(d, { level: 'error', row, byte: 11, message: `Line number "${raw.slice(10, 13)}" must be 1–3 digits` })
  if (!ls) return fail(d, { level: 'error', row, byte: 14, message: `Subline "${raw.slice(13, 15)}" must be numeric` })
  if (!cs) return fail(d, { level: 'error', row, byte: 19, message: `Subcolumn "${raw.slice(18, 20)}" must be numeric` })
  if (!/^[0-9A-Z]{1,3}$/.test(colRaw)) return fail(d, { level: 'error', row, byte: 16, message: `Column token "${raw.slice(15, 18)}" must be alphanumeric` })
  const numericCol = /^[0-9]+$/.test(colRaw)
  const col = numericCol ? `${colRaw.padStart(3, '0')}.${cs}` : null
  const line = `${lb}.${ls}`
  const payload = raw.slice(20, 60)
  const base = { row, raw, type: t, wkshtCd: wkshtCd.toUpperCase(), lineBase: lb, subline: ls, colToken: colRaw, subcol: cs, line, col, colKey: col ?? `${colRaw}.${cs}`, payload }
  if (t === '2') {
    // Worksheet A labels: Hospital code 21–25 + label 26–60 (SNF code 21–24 + label 25–60); other headings left-aligned at 21.
    const isACenter = base.wkshtCd === 'A000000' && col === '000.00'
    const codeWidth = isACenter && form ? (form === 'CMS-2540-10' ? 4 : 5) : 0
    return { ...base, valueType: 'label', value: payload.slice(codeWidth).trim(), ...(codeWidth ? { costCenterCode: payload.slice(0, codeWidth).trim() } : {}) }
  }
  const field = raw.slice(20, 36), rest = raw.slice(36)
  if (field.length === 16 && field[15] !== ' ' && NUMERIC_FIELD_RE.test(field) && rest.trim() === '') {
    const v = wireNumeric(field)
    if (v === null) return fail(d, { level: 'error', row, byte: 21, message: `Numeric field "${field}" is malformed` })
    if (/^ *-? *\+/.test(field)) d.push({ level: 'warning', row, byte: 21, message: 'Plus signs are not allowed in numeric fields' })
    return { ...base, valueType: 'numeric', value: v }
  }
  if (raw.length > 56 && raw.slice(56, 60).trim() !== '') d.push({ level: 'warning', row, byte: 57, message: 'Alpha bytes 57–60 should be spaces' })
  return { ...base, valueType: 'alpha', value: raw.slice(20, 56).replace(/ +$/, '') }
}

// ------------------------------------------------------------------ field projection

export type Conv = 'decimal' | 'text' | 'date' | 'boolean' | 'linecode'

export interface ProjectionRule {
  /** Seven-character worksheet indicator, or a RegExp (A-6 pattern). */
  code: string | RegExp
  type: '2' | '3'
  line: string
  col: string
  /** HFSO destination key, or header field. */
  to: { key: string } | { header: keyof Header | 'sourceStatus' }
  conv: Conv
  note?: string
}

const r3 = (code: string | RegExp, line: number | string, col: number | string, to: string, conv: Conv, note?: string): ProjectionRule => ({ code, type: '3', line: pad(line), col: pad(col), to: { key: to }, conv, note })
const h3 = (code: string, line: number | string, col: number | string, header: keyof Header | 'sourceStatus', conv: Conv): ProjectionRule => ({ code, type: '3', line: pad(line), col: pad(col), to: { header }, conv })

/** Hospital CMS-2552-10 field projection, spec 2025365 — the analytical fixture table in MCRX_FORMAT_SPEC.md. */
export const PROJECTION_2552_10_2025365: ProjectionRule[] = [
  h3('S000001', 7, 2, 'mac', 'text'),
  h3('S000001', 5, 1, 'sourceStatus', 'text'),
  h3('S200001', 2, 2, 'state', 'text'),
  r3('S200001', 3, 1, k('S-2', 'I', 3, 1), 'text'),
  r3('S200001', 3, 2, k('S-2', 'I', 3, 2), 'text'),
  r3('S200001', 3, 3, k('S-2', 'I', 3, 3), 'text'),
  r3('S200001', 3, 4, k('S-2', 'I', 3, 4), 'text'),
  r3('S200001', 3, 5, k('S-2', 'I', 3, 5), 'date'),
  r3('S200001', 3, 7, k('S-2', 'I', 3, 7), 'text'),
  r3('S200001', 20, 1, k('S-2', 'I', 20, 1), 'date'),
  r3('S200001', 20, 2, k('S-2', 'I', 20, 2), 'date'),
  r3('S300001', 1, 2, k('S-3', 'I', 1, 1), 'decimal', 'beds'),
  r3('S300001', 1, 8, k('S-3', 'I', 1, 2), 'decimal', 'total inpatient days'),
  r3('S300001', 1, 6, k('S-3', 'I', 1, 3), 'decimal', 'Medicare days'),
  r3('S300001', 1, 7, k('S-3', 'I', 1, 4), 'decimal', 'Medicaid days'),
  r3('S300001', 1, 15, k('S-3', 'I', 1, 5), 'decimal', 'discharges'),
  ...[5, 30, 60].flatMap((l) => [
    { code: 'A000000', type: '2' as const, line: pad(l), col: pad(0), to: { key: k('A', '0', l, 1) }, conv: 'text' as Conv, note: 'cost center label' },
    r3('A000000', l, 1, k('A', '0', l, 2), 'decimal', 'salaries'),
    r3('A000000', l, 2, k('A', '0', l, 3), 'decimal', 'other'),
  ]),
  r3(/^A600[0-9A-Z][A-Z]0$/, 1, 0, k('A-6', '0', 1, 4), 'text', 'description'),
  r3(/^A600[0-9A-Z][A-Z]0$/, 1, 7, k('A-6', '0', 1, 1), 'linecode', 'from center (decrease line)'),
  r3(/^A600[0-9A-Z][A-Z]0$/, 1, 3, k('A-6', '0', 1, 2), 'linecode', 'to center (increase line)'),
  r3(/^A600[0-9A-Z][A-Z]0$/, 1, 4, k('A-6', '0', 1, 3), 'decimal', 'increase salary amount'),
  r3('A800000', 33, 0, k('A-8', '0', 1, 3), 'text', 'basis'),
  r3('A800000', 33, 2, k('A-8', '0', 1, 2), 'decimal', 'signed amount'),
  r3('A800000', 33, 4, k('A-8', '0', 1, 1), 'linecode', 'Worksheet A line reference'),
  r3('B100000', 30, 5, k('B-1', '0', 30, 1), 'decimal', 'A&G statistic'),
  r3('B100000', 60, 5, k('B-1', '0', 60, 1), 'decimal', 'A&G statistic'),
  r3('C000001', 60, 6, k('C', 'I', 60, 2), 'decimal', 'gross charges'),
  r3('D00A185', 60, 3, k('D', 'I', 60, 1), 'decimal', 'program charges'),
  r3('E00A18A', 1, 1, k('E', 'A', 1, 1), 'decimal'),
  r3('E00A18A', 64, 1, k('E', 'A', 2, 1), 'decimal'),
  r3('E00A18A', 30, 1, k('E', 'A', 4, 1), 'decimal'),
  r3('E00A18A', 33, 1, k('E', 'A', 7, 1), 'decimal'),
  r3('E00A18A', 18, 1, k('E', 'A', 10, 1), 'decimal'),
  r3('E00A18A', 4, 1, k('E', 'A', 11, 1), 'decimal'),
  r3('E00A18A', '35.01', 1, k('E', 'A', 17, 1), 'decimal'),
  r3('S200001', 24, 1, k('E', 'A', 5, 1), 'decimal', 'eligible Medicaid days (fixture DSH cohort)'),
  r3('E10A181', 1, 2, k('E', 'A', 13, 1), 'decimal', 'interim payments'),
  r3('G000000', 1, 1, k('G', '0', 1, 1), 'decimal'),
  r3('G000000', 31, 1, k('G', '0', 2, 1), 'decimal'),
  r3('G000000', 46, 1, k('G', '0', 3, 1), 'decimal'),
  r3('G200000', 28, 3, k('G-2', '0', 1, 1), 'decimal', 'gross revenue'),
  r3('G300000', 2, 1, k('G-2', '0', 1, 2), 'decimal', 'contractual deductions'),
  r3('G300000', 24, 1, k('G-3', '0', 3, 1), 'decimal', 'other net income'),
]

export const ECR_PROJECTIONS: Record<Form, ProjectionRule[]> = {
  'CMS-2552-10': PROJECTION_2552_10_2025365,
  'CMS-2540-10': [h3('S000001', 4, 1, 'sourceStatus', 'text')],
}

export function matchesProjection(rule: ProjectionRule, code: string, line: string, col: string): boolean {
  return rule.line === line && rule.col === col && (typeof rule.code === 'string' ? rule.code === code : rule.code.test(code))
}

export function findRule(rules: ProjectionRule[], rec: EcrRecord): ProjectionRule | undefined {
  return rules.find((r) => r.type === rec.type && matchesProjection(r, rec.wkshtCd, rec.line, rec.colKey))
}

export interface MappedRecord {
  record: EcrRecord
  key: string | null
  header?: string
  value: string
  provenance: 'projection' | 'identity'
  note?: string
}

export interface UnmappedRecord {
  record: EcrRecord
  reason: string
  target?: WkshtTarget | null
}

export interface EcrImport {
  form: Form | null
  report: CostReport | null
  mapped: MappedRecord[]
  unmapped: UnmappedRecord[]
  labels: EcrRecord[]
  diagnostics: EcrDiagnostic[]
  headerErrors: string[]
  sourceStatus: string | null
  projection: string
}

export interface EcrImportOptions {
  rulePack?: string
  /** SNF / unverified revisions: map records whose resolved sheet/part + coordinates hit a catalog cell. */
  identity?: boolean
  vendor?: string
}

function convert(conv: Conv, rec: EcrRecord): { value: string } | { error: string } {
  const v = rec.value
  switch (conv) {
    case 'text':
      return { value: v }
    case 'decimal': {
      const lex = rec.valueType === 'numeric' ? v : wireNumeric(v)
      if (lex === null) return { error: `"${v}" is not numeric` }
      const c = canonical(new D(lex))
      return isDecimalLexical(c) ? { value: c } : { error: `"${v}" exceeds decimal precision` }
    }
    case 'linecode': {
      const lex = rec.valueType === 'numeric' ? v : wireNumeric(v)
      if (lex === null || lex.startsWith('-')) return { error: `"${v}" is not a line reference` }
      const p = pad(canonical(new D(lex)))
      return /^[0-9]{3}\.[0-9]{2}$/.test(p) ? { value: p } : { error: `"${v}" is not a line reference` }
    }
    case 'date': {
      const iso = mdyToIso(v)
      return iso ? { value: iso } : { error: `"${v}" is not a real MM/DD/YYYY date` }
    }
    case 'boolean':
      return v === 'Y' ? { value: 'true' } : v === 'N' ? { value: 'false' } : { error: `"${v}" is not Y/N` }
  }
}

const KIND_CONV: Record<string, Conv> = { decimal: 'decimal', text: 'text', date: 'date', boolean: 'boolean' }

/** Project a parsed ECR file into a proposed HFSO workspace report. Nothing is committed here. */
export function ecrToReport(file: EcrFile, opts: EcrImportOptions = {}): EcrImport {
  const diagnostics: EcrDiagnostic[] = []
  const h = file.header
  const form = h?.form ?? null
  const mapped: MappedRecord[] = []
  const unmapped: UnmappedRecord[] = []
  const base: EcrImport = { form, report: null, mapped, unmapped, labels: file.labels, diagnostics, headerErrors: [], sourceStatus: null, projection: '' }
  if (!h || !form) {
    base.headerErrors.push('No supported Type 1 header (record 1) — raw inspection only')
    for (const r of [...file.labels, ...file.data]) unmapped.push({ record: r, reason: 'No supported header' })
    return base
  }
  if (!SUPPORTED_SPEC_DATES[form].includes(h.specDate)) {
    base.headerErrors.push(`No verified projection for ${form} specification ${h.specDate}`)
    for (const record of [...file.labels, ...file.data]) unmapped.push({ record, reason: 'Unsupported specification revision' })
    return base
  }
  const rules = ECR_PROJECTIONS[form]
  const identity = opts.identity ?? form !== 'CMS-2552-10'
  base.projection = form === 'CMS-2552-10' ? `CMS-2552-10 field projection (spec 2025365)${identity ? ' + identity fallback' : ''}` : 'CMS-2540-10 catalog coordinate projection · review mapped cells'
  const hdr: Partial<Record<keyof Header | 'sourceStatus', string>> = {}
  const cells = new Map<string, Cell>()
  const take = (rec: EcrRecord) => {
    const target = lookupWkshtCd(form, rec.wkshtCd)
    const rule = findRule(rules, rec)
    if (rule) {
      const conv = convert(rule.conv, rec)
      if ('error' in conv) {
        diagnostics.push({ level: 'error', row: rec.row, message: `${srcKey(rec)}: ${conv.error}` })
        unmapped.push({ record: rec, reason: conv.error, target })
        return
      }
      if ('header' in rule.to) {
        hdr[rule.to.header] = conv.value
        mapped.push({ record: rec, key: null, header: rule.to.header, value: conv.value, provenance: 'projection', note: rule.note })
        return
      }
      const key = rule.to.key
      if (cells.has(key)) {
        diagnostics.push({ level: 'error', row: rec.row, message: `Duplicate canonical key ${key} from ${srcKey(rec)}; first source kept` })
        unmapped.push({ record: rec, reason: `Duplicate target ${key}`, target })
        return
      }
      const def = lookupCell(form, key)
      const [sheet, part, line, col] = key.split('/')
      cells.set(key, { sheet, part, line, col, kind: def?.kind ?? 'text', role: def?.role ?? 'input', value: conv.value })
      mapped.push({ record: rec, key, value: conv.value, provenance: 'projection', note: rule.note })
      return
    }
    if (!target) return skip(unmapped, { record: rec, reason: 'Unknown WKSHT_CD (explicit mapping required)', target })
    if (target.labelOnly) return skip(unmapped, { record: rec, reason: 'Heading indicator (Type 2 only)', target })
    if (!target.inGrid) return skip(unmapped, { record: rec, reason: `${target.meaning}`, target })
    if (identity && rec.col && rec.type === '3') {
      const key = `${target.sheet}/${target.part}/${rec.line}/${rec.col}`
      const def = lookupCell(form, key)
      if (def && def.role === 'input' && !cells.has(key)) {
        const conv = convert(KIND_CONV[def.kind], rec)
        if (!('error' in conv)) {
          cells.set(key, { sheet: target.sheet, part: target.part, line: rec.line, col: rec.col, kind: def.kind, role: def.role, value: conv.value })
          mapped.push({ record: rec, key, value: conv.value, provenance: 'identity', note: def.label })
          return
        }
        return skip(unmapped, { record: rec, reason: conv.error, target })
      }
    }
    unmapped.push({ record: rec, reason: 'No field projection for this source coordinate', target })
  }
  for (const r of file.labels) take(r)
  for (const r of file.data) take(r)

  // Cross-checks between the Type 1 header and S-2 / A-6 pairs.
  const val = (key: string) => cells.get(key)?.value ?? null
  const s2ccn = val(k('S-2', 'I', 3, 2)), s2fyb = val(k('S-2', 'I', 20, 1)), s2fye = val(k('S-2', 'I', 20, 2))
  if (s2ccn !== null && s2ccn !== h.ccn) diagnostics.push({ level: 'warning', message: `S-2 CCN ${s2ccn} ≠ Type 1 CCN ${h.ccn}` })
  if (s2fyb !== null && h.fyb && s2fyb !== h.fyb) diagnostics.push({ level: 'warning', message: `S-2 FYB ${s2fyb} ≠ Type 1 FYB ${h.fyb}` })
  if (s2fye !== null && h.fye && s2fye !== h.fye) diagnostics.push({ level: 'warning', message: `S-2 FYE ${s2fye} ≠ Type 1 FYE ${h.fye}` })
  const decreases = new Map(file.data.filter((r) => r.col === '008.00').map((r) => [`${r.wkshtCd}/${r.line}`, r]))
  for (const inc of file.data.filter((r) => /^A600[0-9A-Z][A-Z]0$/.test(r.wkshtCd) && r.col === '004.00')) {
    const dec = decreases.get(`${inc.wkshtCd}/${inc.line}`)
    if (dec && wireNumeric(dec.value) !== null && wireNumeric(inc.value) !== null && !new D(wireNumeric(dec.value)!).eq(new D(wireNumeric(inc.value)!)))
      diagnostics.push({ level: 'error', row: dec.row, message: `A-6 ${inc.wkshtCd} L${inc.line}: decrease salary ${dec.value} ≠ increase salary ${inc.value}` })
  }
  // Certification remains unconfirmed on analytical import.
  const cert = k('S', 'I', 1, 1)
  if (lookupCell(form, cert) && !cells.has(cert)) cells.set(cert, { sheet: 'S', part: 'I', line: '001.00', col: '001.00', kind: 'boolean', role: 'input', value: 'false' })

  base.sourceStatus = hdr.sourceStatus ?? null
  const providerName = val(k('S-2', 'I', 3, 1)) ?? ''
  const header: Header = {
    ccn: h.ccn, form, fyb: h.fyb ?? '', fye: h.fye ?? '', mac: hdr.mac ?? '', vendor: opts.vendor ?? `CMS ECR vendor ${h.vendorCode.trim() || '?'}`,
    vendorVersion: h.softwareVersion.trim() || '?', status: 'A0', providerName, state: hdr.state ?? '', rulePack: opts.rulePack ?? 'v2025.1',
  }
  base.headerErrors = validateHeader(header as unknown as Record<string, string>)
  if (header.fyb && header.fye && header.fyb >= header.fye) base.headerErrors.push('FYB must precede FYE')
  base.report = { version: 1, header, cells: [...cells.values()].sort(compareAddress) }
  return base
}

/** True when text looks like a CMS ECR file (Type 1 record 1 at the start), independent of the file suffix. */
export function looksLikeEcr(text: string): boolean {
  return /^1.{10} 1 {3}[0-9]{6}[0-9]{14}[0-9A-Z]/.test(text.slice(0, 60))
}

