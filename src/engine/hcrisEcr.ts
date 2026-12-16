// HCRIS public release → CMS ECR fixed-width converter (PRM Part 2 Ch. 40 §4095 Type 1/2/3 records).
// CMS builds HCRIS from the filed ECR: every Type 2 label and Type 3 data record becomes one
// WKSHT_CD / LINE_NUM / CLMN_NUM / value row in *_alpha.csv or *_nmrc.csv, keyed by RPT_REC_NUM.
// Reversing that gives back the worksheet content of the filed report byte-for-byte in its coordinates.
// HCRIS drops the Type 1 vendor/software/specification fields and the Type 4 integrity trailer, so the
// header is rebuilt from the RPT row and no trailer is written (the ECR parser treats that as analytical).
// This module is dependency-free so scripts/hcris-to-ecr.ts can run it under Node directly.

/** One row of HOSP10_yyyy_rpt.csv (HCRIS report table). */
export interface HcrisRpt {
  recNum: string
  controlType: string
  ccn: string
  npi: string
  status: string
  /** ISO dates (empty when absent). */
  fyb: string
  fye: string
  processed: string
  initial: boolean
  last: boolean
  transmittal: string
  macNumber: string
  vendorCode: string
  macCreated: string
  utilization: string
  npr: string
  received: string
}

/** One WKSHT_CD / LINE_NUM / CLMN_NUM / value row (codes as in HCRIS: 7 chars, 5 chars, 5 chars). */
export interface HcrisItem {
  wkshtCd: string
  line: string
  col: string
  value: string
}

export interface HcrisReportData {
  rpt: HcrisRpt
  nmrc: HcrisItem[]
  alpha: HcrisItem[]
}

/** CMS-2552-10 Table 1–3 revision implemented by the workstation ECR projection. */
export const HCRIS_ECR_SPEC_DATE = '2025365'

export const HCRIS_STATUS: Record<string, string> = { '1': 'As submitted', '2': 'Settled w/o audit', '3': 'Settled with audit', '4': 'Reopened', '5': 'Amended' }
export const HCRIS_UTILIZATION: Record<string, string> = { F: 'Full', L: 'Low', N: 'No Medicare' }

const mdyIso = (s: string): string => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim())
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : ''
}

/** ISO date → CMS "Julian" YYYYDDD. */
export function isoToJulian(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const day = (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000 + 1
  return `${String(y).padStart(4, '0')}${String(day).padStart(3, '0')}`
}

/** Parse one RPT CSV line; null for headers, blanks and malformed rows. */
export function parseHcrisRptLine(line: string): HcrisRpt | null {
  const f = line.replace(/\r$/, '').split(',').map((s) => s.trim().replace(/^"(.*)"$/, '$1'))
  if (f.length < 7 || !/^\d+$/.test(f[0])) return null
  return {
    recNum: f[0], controlType: f[1] ?? '', ccn: f[2] ?? '', npi: f[3] ?? '', status: f[4] ?? '',
    fyb: mdyIso(f[5] ?? ''), fye: mdyIso(f[6] ?? ''), processed: mdyIso(f[7] ?? ''),
    initial: f[8] === 'Y', last: f[9] === 'Y', transmittal: f[10] ?? '', macNumber: f[11] ?? '', vendorCode: f[12] ?? '',
    macCreated: mdyIso(f[13] ?? ''), utilization: f[14] ?? '', npr: mdyIso(f[15] ?? ''), received: mdyIso(f[17] ?? ''),
  }
}

export function parseHcrisRpt(text: string): HcrisRpt[] {
  return text.split(/\r?\n/).map(parseHcrisRptLine).filter((r): r is HcrisRpt => r !== null)
}

/** Parse one NMRC/ALPHA CSV line → [recNum, item]; alpha values may themselves contain commas. */
export function parseHcrisItemLine(line: string): [string, HcrisItem] | null {
  const l = line.replace(/\r$/, '')
  const f = l.split(',')
  if (f.length < 5) return null
  const strip = (s: string) => s.trim().replace(/^"(.*)"$/, '$1')
  const [rec, wkshtCd, ln, col] = f.slice(0, 4).map(strip)
  if (!/^\d+$/.test(rec) || !/^[0-9A-Z*]{7}$/i.test(wkshtCd) || !/^\d{5}$/.test(ln) || !/^[0-9A-Z]{5}$/i.test(col)) return null
  return [rec, { wkshtCd: wkshtCd.toUpperCase(), line: ln, col: col.toUpperCase(), value: strip(f.slice(4).join(',')).replace(/""/g, '"') }]
}

/**
 * A line handler with optional cheap prefilters: `needle` (a substring every interesting line contains) or
 * `linePrefix` (the field every interesting line starts with, optionally quoted). Chunks that cannot hold a
 * matching line are skipped without being decoded.
 */
export type LineHandler = ((line: string) => void) & { needle?: string; linePrefix?: string }

const ascii = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)))
const QUOTE = 34, COMMA = 44, LF = 10

/** Byte offset of `needle` in `hay`, or -1 (native indexOf on the first byte, then a short compare). */
export function indexOfBytes(hay: Uint8Array, needle: Uint8Array, from = 0): number {
  const first = needle[0], last = hay.length - needle.length
  for (let i = hay.indexOf(first, from); i !== -1 && i <= last; i = hay.indexOf(first, i + 1)) {
    let j = 1
    while (j < needle.length && hay[i + j] === needle[j]) j++
    if (j === needle.length) return i
  }
  return -1
}

/** True when a line in `buf` starts with the CSV field `field` (bare or quoted). `atLineStart`: buf[0] begins a line. */
export function hasLinePrefix(buf: Uint8Array, field: Uint8Array, atLineStart: boolean): boolean {
  const at = (i: number) => {
    if (buf[i] === QUOTE) i++
    let j = 0
    while (j < field.length && buf[i + j] === field[j]) j++
    const next = buf[i + j]
    return j === field.length && (next === COMMA || next === QUOTE)
  }
  if (atLineStart && at(0)) return true
  for (let i = buf.indexOf(LF); i !== -1; i = buf.indexOf(LF, i + 1)) if (at(i + 1)) return true
  return false
}

/**
 * Byte-level line splitter: chunks that fail the handler's prefilter are skipped undecoded, so pulling one
 * report out of a 400 MB table costs a byte scan rather than a full text decode. HCRIS is single-byte text.
 */
export function byteLineSplitter(onLine: LineHandler) {
  const needle = onLine.needle ? ascii(onLine.needle) : null
  const prefix = onLine.linePrefix ? ascii(onLine.linePrefix) : null
  const dec = new TextDecoder('latin1')
  let rest = new Uint8Array(0)
  return (chunk: Uint8Array, final = false) => {
    let buf = chunk
    if (rest.length) {
      buf = new Uint8Array(rest.length + chunk.length)
      buf.set(rest)
      buf.set(chunk, rest.length)
    }
    const end = final ? buf.length : buf.lastIndexOf(LF) + 1
    rest = buf.slice(end)
    const body = buf.subarray(0, end)
    if (end === 0 || (needle && indexOfBytes(body, needle) === -1) || (prefix && !hasLinePrefix(body, prefix, true))) return
    for (const line of dec.decode(body).split('\n')) if (line) onLine(line)
  }
}

/** Collects the NMRC/ALPHA rows for one report from streamed lines (cheap prefix test first). */
export function itemCollector(recNum: string, into: HcrisItem[]): LineHandler {
  const prefix = `${recNum},`
  const onLine = (line: string) => {
    if (!line.startsWith(prefix) && !line.startsWith(`"${recNum}",`)) return
    const p = parseHcrisItemLine(line)
    if (p && p[0] === recNum) into.push(p[1])
  }
  return Object.assign(onLine, { linePrefix: recNum })
}

/** Collects S-2 Part I line 3 column 1 (provider name) per report for the report picker. */
export function nameCollector(into: Map<string, string>): LineHandler {
  const needle = ',S200001,00300,00100,'
  const onLine = (line: string) => {
    if (!line.includes(needle)) return
    const p = parseHcrisItemLine(line)
    if (p) into.set(p[0], p[1].value)
  }
  return Object.assign(onLine, { needle })
}

const lineField = (code: string) =>
  String(Number(code.slice(0, 3))).padStart(3) + (code.slice(3) === '00' ? '  ' : String(Number(code.slice(3))).padStart(2))
const colField = (code: string) =>
  code.slice(0, 3).replace(/^0+(?=.)/, '').padStart(3) + (code.slice(3) === '00' ? '  ' : String(Number(code.slice(3))).padStart(2))

/** HCRIS numeric → 16-byte right-justified ECR numeric field (CMS omits the leading zero: ".0800"). */
export function ecrNumericField(v: string): string | null {
  let s = v.trim()
  if (!/^-?\d*\.?\d+$/.test(s)) return null
  const neg = s.startsWith('-')
  if (neg) s = s.slice(1)
  if (s.includes('.')) s = s.replace(/^0+(?=\.)/, '')
  s = (neg ? '-' : '') + s
  return s.length > 16 ? null : s.padStart(16)
}

/** Type 2 records: Worksheet A cost center labels (column 0) and the B-1 statistical headings indicator. */
export const isHcrisLabel = (it: HcrisItem) => (it.wkshtCd === 'A000000' && it.col === '00000') || it.wkshtCd.endsWith('*')

export interface HcrisEcrResult {
  name: string
  text: string
  type2: number
  type3: number
  warnings: string[]
}

/** Suggested ECR name: HCRIS_<CCN>_<MMDDYYYY FYE>_<RPT_REC_NUM>.ecr */
export function hcrisEcrName(rpt: HcrisRpt): string {
  const [y, m, d] = (rpt.fye || '0000-00-00').split('-')
  return `HCRIS_${rpt.ccn.padStart(6, '0')}_${m}${d}${y}_${rpt.recNum}.ecr`
}

/** Build the ECR text (CRLF records, ≤60 bytes, uppercase) for one HCRIS report. */
export function hcrisToEcr({ rpt, nmrc, alpha }: HcrisReportData): HcrisEcrResult {
  const warnings: string[] = []
  if (!rpt.fyb || !rpt.fye) throw new Error(`Report ${rpt.recNum} has no fiscal period in RPT`)
  const records: { type: '2' | '3'; it: HcrisItem; payload: string }[] = []
  for (const it of nmrc) {
    const payload = ecrNumericField(it.value)
    if (payload === null) warnings.push(`${it.wkshtCd} ${it.line}/${it.col}: numeric "${it.value}" does not fit a 16-byte field; skipped`)
    else records.push({ type: '3', it, payload })
  }
  for (const it of alpha) {
    const label = isHcrisLabel(it)
    // eslint-disable-next-line no-control-regex
    const clean = it.value.toUpperCase().replace(/[^\x20-\x7e]/g, ' ')
    const width = label ? 40 : 36
    if (clean.length > width) warnings.push(`${it.wkshtCd} ${it.line}/${it.col}: text truncated to ${width} bytes`)
    if (clean.trim() === '') continue
    records.push({ type: label ? '2' : '3', it, payload: clean.slice(0, width) })
  }
  const order = (a: HcrisItem, b: HcrisItem) => (a.wkshtCd < b.wkshtCd ? -1 : a.wkshtCd > b.wkshtCd ? 1 : 0) || a.line.localeCompare(b.line) || a.col.localeCompare(b.col)
  records.sort((a, b) => a.type.localeCompare(b.type) || order(a.it, b.it))
  const vendor = (rpt.vendorCode || '0').replace(/\D/g, '').slice(-3).padStart(3, '0')
  const created = isoToJulian(rpt.received || rpt.processed || rpt.fye)
  const lines = [`1${'0'.repeat(10)} 1   ${rpt.ccn.padStart(6, '0').slice(-6)}${isoToJulian(rpt.fyb)}${isoToJulian(rpt.fye)}1${vendor}P001${created}${HCRIS_ECR_SPEC_DATE}`]
  for (const r of records) lines.push(`${r.type}${r.it.wkshtCd}  ${lineField(r.it.line)}${colField(r.it.col)}${r.payload}`.replace(/ +$/, ''))
  return { name: hcrisEcrName(rpt), text: lines.join('\r\n') + '\r\n', type2: records.filter((r) => r.type === '2').length, type3: records.filter((r) => r.type === '3').length, warnings }
}
