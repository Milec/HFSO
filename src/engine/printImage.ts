// Print Image (PI) file — the printed cost report that accompanies the ECR (PRM-II Ch. 40 §4095 Table 1 file naming:
// PINNNNNN.YYLC). It is rendered from exactly the records written to the ECR, so every printed amount matches the
// electronic file, and Worksheet S carries the same creation date/time and encryption codes as the ECR Type 1/Type 4
// records. 132-column landscape pages, form feed between pages, CRLF line ends.
import { cmsCatalogFor, cmsWorksheetForCode, type CmsWorksheet } from '../data/cmsCatalog'
import { isoToMdy, SEAL_CODE_WIDTH, type FilingStamp } from './ecrSeal'
import type { FilingRecord } from './ecrWriter'
import type { Header } from './types'

export const PI_WIDTH = 132
export const PI_PAGE_LINES = 60
/** Stands in for the PI's own encryption code while the PI is sealed (the code cannot cover itself). */
export const PI_CODE_PLACEHOLDER = '#'.repeat(SEAL_CODE_WIDTH)

export interface PrintImageInput {
  header: Header
  records: FilingRecord[]
  stamp: FilingStamp
  ecrCode: string
  sealLabel: string
  sealId: string
  softwareLabel: string
}

const up = (s: string) => s.toUpperCase()
const fit = (s: string, w: number) => (s.length > w ? s.slice(0, w) : s.padEnd(w))
const right = (s: string, w: number) => (s.length > w ? s.slice(-w) : s.padStart(w))
const lineLabel = (line: string) => {
  const [i, s] = line.split('.')
  return s === '00' ? String(Number(i)) : `${Number(i)}.${s}`
}
const colLabel = (r: Pick<FilingRecord, 'colToken' | 'subcol'>) => (r.subcol === '00' ? r.colToken : `${r.colToken}.${r.subcol}`)
const colSort = (a: string, b: string) => {
  const [na, sa = '0'] = a.split('.'), [nb, sb = '0'] = b.split('.')
  const ia = parseInt(na, 10), ib = parseInt(nb, 10)
  return ia - ib || na.localeCompare(nb) || Number(sa) - Number(sb)
}

function formatAmount(v: string): string {
  if (!/^-?[0-9]*\.?[0-9]+$/.test(v)) return v
  const neg = v.startsWith('-')
  const [i, f] = (neg ? v.slice(1) : v).split('.')
  const int = (i || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const out = f !== undefined ? `${int}.${f}` : int
  return neg ? `(${out})` : out
}

interface Page {
  title: string
  code: string
  lines: string[]
}

export function stampLine(stamp: FilingStamp) {
  return `DATE: ${isoToMdy(stamp.date)}  TIME: ${stamp.time}`
}

function pageHeader(h: Header, stamp: FilingStamp, title: string, code: string, page: number, software: string): string[] {
  const left1 = `${up(h.providerName || 'PROVIDER')}`
  const right1 = `CCN: ${h.ccn}   PERIOD: FROM ${isoToMdy(h.fyb)} TO ${isoToMdy(h.fye)}`
  const left2 = `${up(software)}   FORM CMS-2552-10   ${title}${code ? `   [${code}]` : ''}`
  const right2 = `RUN ${stampLine(stamp)}   PAGE ${page}`
  return [
    fit(left1, PI_WIDTH - right1.length - 1) + ' ' + right1,
    fit(left2, Math.max(PI_WIDTH - right2.length - 1, 0)) + ' ' + right2,
    '='.repeat(PI_WIDTH),
  ]
}

/** Worksheet S Parts I–III, including the file date/time and the ECR/PI encryption block. */
function worksheetS(input: PrintImageInput, byCode: Map<string, FilingRecord[]>): Page {
  const { stamp } = input
  const get = (code: string, line: string, col: string) =>
    byCode.get(code)?.find((r) => r.line === line && colLabel(r) === col)?.value ?? ''
  const L: string[] = []
  L.push('PART I - COST REPORT STATUS')
  L.push(`  1. [X] ELECTRONICALLY PREPARED COST REPORT                     ${stampLine({ ...stamp, time: stamp.time.slice(0, 5) })}`)
  L.push('  2. [ ] MANUALLY PREPARED COST REPORT')
  const amended = get('S000001', '003.00', '1')
  L.push(`  3. [${amended ? amended.padStart(2) : '  '}] IF THIS IS AN AMENDED REPORT, NUMBER OF TIMES THE PROVIDER RESUBMITTED THIS COST REPORT`)
  L.push(`  4. [${get('S000001', '004.00', '1') || ' '}] MEDICARE UTILIZATION (F = FULL, L = LOW, N = NO)`)
  L.push('     LINES 5-12: CONTRACTOR USE ONLY')
  L.push('')
  L.push('PART II - CERTIFICATION BY A CHIEF FINANCIAL OFFICER OR ADMINISTRATOR OF PROVIDER(S)')
  L.push(`  1. SIGNATURE: ${get('S000002', '001.00', '1')}${get('S000002', '001.00', '2') === 'Y' ? '   [Y] ELECTRONIC SIGNATURE' : ''}`)
  L.push(`  2. PRINTED NAME: ${get('S000002', '002.00', '1')}`)
  L.push(`  3. TITLE: ${get('S000002', '003.00', '1')}`)
  L.push(`  4. DATE: ${get('S000002', '004.00', '1')}`)
  L.push('')
  L.push('  ENCRYPTION INFORMATION          DATE        TIME       ENCRYPTION CODE')
  L.push(`  ECR:                            ${isoToMdy(stamp.date)}  ${stamp.time}   ${input.ecrCode}`)
  L.push(`  PI:                             ${isoToMdy(stamp.date)}  ${stamp.time}   ${PI_CODE_PLACEHOLDER}`)
  L.push(`  SEAL: ${input.sealId} - ${up(input.sealLabel)}`)
  L.push('')
  L.push('PART III - SETTLEMENT SUMMARY')
  L.push(`  ${fit('LINE', 6)}${fit('COMPONENT', 40)}${['TITLE V', 'TITLE XVIII PT A', 'TITLE XVIII PT B', 'HIT', 'TITLE XIX'].map((c) => right(c, 16)).join('')}`)
  const s3 = byCode.get('S000003') ?? []
  const layout = cmsCatalogFor(input.header.form).worksheets.find((w) => w.sheet === 'S' && w.part === 'III')
  for (const line of [...new Set(s3.map((r) => r.line))].sort()) {
    const label = layout?.rows.find((r) => r.line === line)?.label ?? ''
    L.push(`  ${fit(lineLabel(line), 6)}${fit(up(label), 40)}${['1', '2', '3', '4', '5'].map((c) => right(formatAmount(get('S000003', line, c)), 16)).join('')}`)
  }
  return { title: 'WORKSHEET S - CERTIFICATION AND SETTLEMENT SUMMARY', code: 'S000001', lines: L }
}

function worksheetPage(code: string, recs: FilingRecord[], layout: CmsWorksheet | undefined, aLabels: Map<string, string>, headings: Map<string, string>): Page {
  const title = layout ? up(`WORKSHEET ${layout.sheet}${layout.part !== '0' ? ` PART ${layout.part}` : ''} - ${layout.title}`) : `WORKSHEET ${code}`
  const data = recs.filter((r) => r.type === '3')
  const cols = [...new Set(data.map(colLabel))].sort(colSort)
  const lines = [...new Set(data.map((r) => r.line))].sort()
  const cell = new Map(data.map((r) => [`${r.line}|${colLabel(r)}`, r]))
  const describe = (line: string) =>
    up((code === 'A000000' || code.startsWith('B') || code.startsWith('C') || code.startsWith('D') ? aLabels.get(line) : undefined)
      ?? layout?.rows.find((r) => r.line === line)?.label ?? aLabels.get(line) ?? '')
  const colName = (c: string) => headings.get(c) ?? layout?.columns.find((x) => Number(x.col) === Number(c))?.label ?? ''
  const L: string[] = []
  const numeric = data.every((r) => r.valueType === 'numeric')
  if (numeric && cols.length) {
    // 48 description columns + four 19-character amounts and three two-space gaps.
    const per = 4
    for (let p = 0; p < cols.length; p += per) {
      const panel = cols.slice(p, p + per)
      L.push(`${fit('LINE', 8)}${fit('DESCRIPTION', 40)}${panel.map((c) => right(up(colName(c)).slice(0, 19), 19)).join('  ')}`)
      L.push(`${' '.repeat(48)}${panel.map((c) => right(`COL ${c}`, 19)).join('  ')}`)
      L.push('-'.repeat(PI_WIDTH))
      for (const line of lines) {
        if (!panel.some((c) => cell.has(`${line}|${c}`))) continue
        L.push(`${fit(lineLabel(line), 8)}${fit(describe(line), 40)}${panel.map((c) => right(formatAmount(cell.get(`${line}|${c}`)?.value ?? ''), 19)).join('  ')}`)
      }
      L.push('')
    }
  } else {
    for (const line of lines) {
      L.push(`${fit(lineLabel(line), 8)}${describe(line)}`)
      for (const c of cols) {
        const r = cell.get(`${line}|${c}`)
        if (!r) continue
        L.push(`${' '.repeat(8)}${fit(`COL ${c}`, 9)}${fit(up(colName(c)), 50)} ${r.valueType === 'numeric' ? formatAmount(r.value) : r.value}`)
      }
    }
  }
  return { title, code, lines: L }
}

/** Render the Print Image with the PI's own encryption code left as PI_CODE_PLACEHOLDER (filing.ts seals it). */
export function buildPrintImage(input: PrintImageInput): string {
  const { header, records } = input
  const form = header.form
  const byCode = new Map<string, FilingRecord[]>()
  for (const r of records) {
    if (!byCode.has(r.wkshtCd)) byCode.set(r.wkshtCd, [])
    byCode.get(r.wkshtCd)!.push(r)
  }
  const aLabels = new Map((byCode.get('A000000') ?? []).filter((r) => r.type === '2').map((r) => [r.line, r.payload.slice(5).trim()]))
  const catalog = cmsCatalogFor(form)
  const order = new Map(catalog.worksheets.map((w, i) => [w, i]))
  const pages: Page[] = [worksheetS(input, byCode)]
  const groups = [...byCode.entries()]
    .filter(([code, recs]) => !/^S00000[123]$/.test(code) && !code.endsWith('*') && recs.some((r) => r.type === '3'))
    .map(([code, recs]) => ({ code, recs, layout: cmsWorksheetForCode(form, code, recs[0].line) }))
    .sort((a, b) => (a.layout ? order.get(a.layout)! : 1e6) - (b.layout ? order.get(b.layout)! : 1e6) || a.code.localeCompare(b.code))
  for (const g of groups) {
    const headingRecs = byCode.get(`${g.code.slice(0, 5)}${g.code[6]}*`) ?? []
    const headings = new Map<string, string>()
    for (const r of headingRecs) headings.set(colLabel(r), `${headings.get(colLabel(r)) ?? ''} ${r.value}`.trim())
    pages.push(worksheetPage(g.code, g.recs, g.layout, aLabels, headings))
  }
  const out: string[] = []
  let pageNo = 0
  for (const p of pages) {
    const body = p.lines.length ? p.lines : ['(NO DATA)']
    for (let i = 0; i < body.length; i += PI_PAGE_LINES - 4) {
      pageNo++
      const chunk = [...pageHeader(header, input.stamp, p.title, p.code, pageNo, 'DRAFT - ' + input.softwareLabel), ...body.slice(i, i + PI_PAGE_LINES - 4)]
      out.push((pageNo > 1 ? '\f' : '') + chunk.map((l) => l.replace(/ +$/, '').slice(0, PI_WIDTH)).join('\r\n'))
    }
  }
  return out.join('\r\n') + '\r\n'
}
