// Pure client-side PDF 1.4 generator for a complete filled CMS-2552-10 / CMS-2540-10 cost report.
// Uses built-in PDF Type 1 fonts (Helvetica / Courier) and fflate FlateDecode streams — zero extra dependencies.
import { zlibSync } from 'fflate'
import { cmsCatalogFor, type CmsColumn, type CmsRow, type CmsWorksheet } from '../data/cmsCatalog'
import { compareAddress, k, keyOf, parseKey, shortAddress } from './address'
import { cellValue, type CalcResult } from './calc'
import { catalogFor, lookupCell, type SheetDef } from './catalog'
import { buildCmsGrid, cmsCellDef, cmsInstance, filterCmsGrid, hasCmsValue } from './cmsGrid'
import { describeWkshtCd } from './cmsWorksheets'
import { dec, fmtMoney } from './decimal'
import { ackHash, type Ack, type EditFinding } from './edits'
import { cellMap, rowLines } from './report'
import type { RulePack } from './rulepack'
import type { AuditOverlay, Cell, CostReport } from './types'

// Landscape US Letter (11 x 8.5 in at 72 pt/in)
const PAGE_W = 792
const PAGE_H = 612
const M_L = 30
const M_R = 30
const M_T = 54
const M_B = 34
const CONTENT_W = PAGE_W - M_L - M_R // 732 pt
const Y_TOP = PAGE_H - M_T // 558 pt
const Y_BOTTOM = M_B // 34 pt

type FontId = 'F1' | 'F2' | 'F3' | 'F4' // Helvetica, Helvetica-Bold, Courier, Courier-Bold
type Rgb = readonly [number, number, number]

const C_NAVY: Rgb = [0.09, 0.16, 0.27]
const C_NAVY_MID: Rgb = [0.16, 0.27, 0.42]
const C_TEXT: Rgb = [0.13, 0.17, 0.24]
const C_MUTED: Rgb = [0.42, 0.48, 0.56]
const C_BORDER: Rgb = [0.80, 0.84, 0.89]
const C_BORDER_STRONG: Rgb = [0.55, 0.62, 0.70]
const C_STRIPE: Rgb = [0.97, 0.98, 0.99]
const C_SECTION: Rgb = [0.89, 0.92, 0.96]
const C_TOTAL: Rgb = [0.88, 0.94, 0.98]
const C_HEADER_ROW: Rgb = [0.93, 0.95, 0.97]
const C_WHITE: Rgb = [1, 1, 1]
const C_BOX_BG: Rgb = [0.96, 0.97, 0.99]
const C_RED: Rgb = [0.74, 0.13, 0.13]
const C_AMBER: Rgb = [0.68, 0.40, 0.03]
const C_GREEN: Rgb = [0.05, 0.47, 0.34]
const C_PURPLE: Rgb = [0.48, 0.15, 0.65]

// Approximate Helvetica glyph widths (in 1/1000 em) for ASCII 32..126; Courier is fixed 600.
const HELV_WIDTHS: Record<string, number> = {
  ' ': 278, '!': 278, '"': 355, '#': 556, '$': 556, '%': 889, '&': 667, "'": 191,
  '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278,
  '0': 556, '1': 556, '2': 556, '3': 556, '4': 556, '5': 556, '6': 556, '7': 556,
  '8': 556, '9': 556, ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556,
  '@': 1015, 'A': 667, 'B': 667, 'C': 722, 'D': 722, 'E': 667, 'F': 611, 'G': 778,
  'H': 722, 'I': 278, 'J': 500, 'K': 667, 'L': 556, 'M': 833, 'N': 722, 'O': 778,
  'P': 667, 'Q': 778, 'R': 722, 'S': 667, 'T': 611, 'U': 722, 'V': 667, 'W': 944,
  'X': 667, 'Y': 667, 'Z': 611, '[': 278, '\\': 278, ']': 278, '^': 469, '_': 556,
  '`': 333, 'a': 556, 'b': 556, 'c': 500, 'd': 556, 'e': 556, 'f': 278, 'g': 556,
  'h': 556, 'i': 222, 'j': 222, 'k': 500, 'l': 222, 'm': 833, 'n': 556, 'o': 556,
  'p': 556, 'q': 556, 'r': 333, 's': 500, 't': 278, 'u': 556, 'v': 500, 'w': 722,
  'x': 500, 'y': 500, 'z': 500, '{': 334, '|': 260, '}': 334, '~': 584,
}

/** Normalize Unicode characters to clean WinAnsi / ASCII safe for PDF Base-14 Type 1 fonts. */
export function sanitizePdfText(raw: string): string {
  return raw
    .replace(/[\u2014\u2013\u2212]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u00b7|\u2022/g, '-')
    .replace(/\u2713|\u2714/g, 'OK')
    .replace(/\u00d7/g, 'x')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u00a7/g, 'Sec. ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function pdfString(text: string): string {
  const clean = sanitizePdfText(text)
  return `(${clean.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`
}

function measureText(text: string, font: FontId, size: number): number {
  const clean = sanitizePdfText(text)
  if (font === 'F3' || font === 'F4') return clean.length * 0.6 * size
  const boldFactor = font === 'F2' ? 1.05 : 1.0
  let sum = 0
  for (let i = 0; i < clean.length; i++) sum += HELV_WIDTHS[clean[i]] ?? 556
  return (sum / 1000) * size * boldFactor
}

function truncateText(text: string, font: FontId, size: number, maxWidth: number): string {
  const clean = sanitizePdfText(text)
  if (measureText(clean, font, size) <= maxWidth) return clean
  const ell = '...'
  const ellW = measureText(ell, font, size)
  if (maxWidth <= ellW) return ''
  let lo = 0
  let hi = clean.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (measureText(clean.slice(0, mid), font, size) + ellW <= maxWidth) lo = mid
    else hi = mid - 1
  }
  return clean.slice(0, lo).trimEnd() + ell
}

function wrapText(text: string, font: FontId, size: number, maxWidth: number, maxLines = 3): string[] {
  const clean = sanitizePdfText(text)
  if (!clean) return ['']
  if (measureText(clean, font, size) <= maxWidth) return [clean]
  const words = clean.split(' ')
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (measureText(next, font, size) <= maxWidth) {
      cur = next
    } else {
      if (cur) lines.push(cur)
      cur = measureText(w, font, size) <= maxWidth ? w : truncateText(w, font, size, maxWidth)
      if (lines.length === maxLines - 1) {
        const rest = [cur, ...words.slice(words.indexOf(w) + 1)].join(' ')
        lines.push(truncateText(rest, font, size, maxWidth))
        return lines
      }
    }
  }
  if (cur) lines.push(cur)
  return lines.slice(0, maxLines)
}

const f2 = (n: number) => n.toFixed(2).replace(/\.00$/, '')
const rgb = (c: Rgb) => `${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)}`

class PdfPage {
  readonly ops: string[] = []
  readonly headerRight: string
  readonly isCover: boolean

  constructor(headerRight: string, isCover = false) {
    this.headerRight = headerRight
    this.isCover = isCover
  }

  fillRect(x: number, y: number, w: number, h: number, color: Rgb) {
    this.ops.push(`${rgb(color)} rg ${f2(x)} ${f2(y)} ${f2(w)} ${f2(h)} re f`)
  }

  strokeRect(x: number, y: number, w: number, h: number, color: Rgb, width = 0.5) {
    this.ops.push(`${f2(width)} w ${rgb(color)} RG ${f2(x)} ${f2(y)} ${f2(w)} ${f2(h)} re S`)
  }

  line(x1: number, y1: number, x2: number, y2: number, color: Rgb, width = 0.5) {
    this.ops.push(`${f2(width)} w ${rgb(color)} RG ${f2(x1)} ${f2(y1)} m ${f2(x2)} ${f2(y2)} l S`)
  }

  text(str: string, x: number, y: number, font: FontId, size: number, color: Rgb = C_TEXT, align: 'left' | 'right' | 'center' = 'left', maxWidth?: number) {
    const shown = maxWidth !== undefined ? truncateText(str, font, size, maxWidth) : sanitizePdfText(str)
    if (!shown) return
    let tx = x
    if (align === 'right') tx = x - measureText(shown, font, size)
    else if (align === 'center') tx = x - measureText(shown, font, size) / 2
    this.ops.push(`BT /${font} ${f2(size)} Tf ${rgb(color)} rg 1 0 0 1 ${f2(tx)} ${f2(y)} Tm ${pdfString(shown)} Tj ET`)
  }

  stream(): string {
    return this.ops.join('\n') + '\n'
  }
}

interface Bookmark {
  title: string
  pageIndex: number // 0-based index in final pages array
}

interface TocSection {
  code: string
  title: string
  cellCount: number
  contentPageOffset: number // 0-based index into contentPages
}

/** Format a CMS cell value for institutional PDF presentation. */
function formatPdfValue(unit: string | undefined, kind: string, value: string | null): string {
  if (value === null || value === '') return ''
  if (kind === 'boolean' || unit === 'bool') return value === 'true' ? 'Yes' : value === 'false' ? 'No' : value
  if (kind !== 'decimal' && unit !== 'money' && unit !== 'count' && unit !== 'ccr' && unit !== 'ratio' && unit !== 'rate') {
    return value
  }
  const d = dec(value)
  if (!d) return value
  if (unit === 'ccr') return d.toFixed(6)
  if (unit === 'ratio' || unit === 'rate') return d.toFixed(4)
  if (unit === 'money') {
    const abs = d.abs()
    const frac = abs.isInteger() ? 0 : 2
    const [whole, decPart] = abs.toFixed(frac).split('.')
    const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    const formatted = decPart !== undefined ? `$${withCommas}.${decPart}` : `$${withCommas}`
    return d.isNegative() ? `-${formatted}` : formatted
  }
  // Default decimal / count: thousands separator, preserve decimals up to 4 places if fractional
  const abs = d.abs()
  if (abs.isInteger()) {
    const withCommas = abs.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    return d.isNegative() ? `-${withCommas}` : withCommas
  }
  const raw = abs.toDecimalPlaces(4).toString()
  const [whole, decPart] = raw.split('.')
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const formatted = decPart !== undefined ? `${withCommas}.${decPart}` : withCommas
  return d.isNegative() ? `-${formatted}` : formatted
}

interface BandColumn {
  col: CmsColumn
  width: number
}

function bandColumns(columns: CmsColumn[], availableWidth: number): BandColumn[][] {
  const baseWidth = (col: CmsColumn): number => {
    if (col.kind === 'text') return 118
    if (col.kind === 'date') return 72
    if (col.kind === 'boolean') return 54
    return 76
  }
  const bands: BandColumn[][] = []
  let cur: BandColumn[] = []
  let used = 0
  for (const col of columns) {
    const w = Math.min(baseWidth(col), availableWidth)
    if (cur.length > 0 && used + w > availableWidth) {
      bands.push(cur)
      cur = []
      used = 0
    }
    cur.push({ col, width: w })
    used += w
  }
  if (cur.length > 0) bands.push(cur)
  // Expand columns gently when a band has spare horizontal space
  return bands.map((band) => {
    const total = band.reduce((s, b) => s + b.width, 0)
    const spare = availableWidth - total
    if (spare <= 2) return band
    const maxCap = band.length === 1 ? availableWidth : band.length === 2 ? availableWidth / 2 : 135
    const extraPer = spare / band.length
    return band.map((b) => ({
      col: b.col,
      width: Math.min(b.col.kind === 'text' ? Math.max(maxCap, 220) : maxCap, b.width + extraPer),
    }))
  })
}

/** Drop header-only rows that have no populated data rows beneath them. */
function pruneOrphanHeaders(rows: CmsRow[], columns: CmsColumn[], grid: ReturnType<typeof buildCmsGrid>): CmsRow[] {
  const out: CmsRow[] = []
  let pendingHeader: CmsRow | null = null
  for (const row of rows) {
    if (row.isHeader) {
      pendingHeader = row
      continue
    }
    const hasData = columns.some((col) => hasCmsValue(grid.cell(row, col).value))
    if (!hasData) continue
    if (pendingHeader) {
      out.push(pendingHeader)
      pendingHeader = null
    }
    out.push(row)
  }
  return out
}

function drawWorksheetTitleBanner(page: PdfPage, y: number, code: string, title: string, subtitle?: string): number {
  const h = subtitle ? 28 : 20
  page.fillRect(M_L, y - h, CONTENT_W, h, C_NAVY)
  page.text(code, M_L + 8, y - 13, 'F4', 9.5, [0.45, 0.90, 0.85])
  const codeW = measureText(code, 'F4', 9.5) + 16
  page.text(title, M_L + codeW, y - 13, 'F2', 9.5, C_WHITE, 'left', CONTENT_W - codeW - 10)
  if (subtitle) {
    page.text(subtitle, M_L + 8, y - 23.5, 'F1', 7.5, [0.80, 0.86, 0.92], 'left', CONTENT_W - 16)
  }
  return y - h - 4
}

function renderCmsWorksheet(
  pages: PdfPage[],
  code: string,
  title: string,
  sheet: CmsWorksheet,
  grid: ReturnType<typeof buildCmsGrid>,
): { startedAt: number; cellCount: number } | null {
  const filtered = filterCmsGrid(grid, true, '')
  const rows = pruneOrphanHeaders(filtered.rows, filtered.columns, grid)
  const columns = filtered.columns
  if (rows.length === 0 || columns.length === 0) return null

  let cellCount = 0
  for (const row of rows) {
    if (row.isHeader) continue
    for (const col of columns) if (hasCmsValue(grid.cell(row, col).value)) cellCount++
  }
  if (cellCount === 0) return null

  const LINE_W = 44
  const DESC_W = 196
  const DATA_W = CONTENT_W - LINE_W - DESC_W
  const bands = bandColumns(columns, DATA_W)
  const startedAt = pages.length
  const totalCols = columns.length

  let colCursor = 0
  for (let bi = 0; bi < bands.length; bi++) {
    const band = bands[bi]
    const colStart = colCursor + 1
    const colEnd = colCursor + band.length
    colCursor = colEnd
    const bandSub = bands.length > 1
      ? `Part ${bi + 1} of ${bands.length} - Populated columns ${colStart}-${colEnd} of ${totalCols} (${rows.filter((r) => !r.isHeader).length} lines, ${cellCount} values)`
      : `${rows.filter((r) => !r.isHeader).length} populated lines - ${totalCols} populated columns - ${cellCount} values`

    let page = new PdfPage(`${code} - ${title}`)
    pages.push(page)
    let y = drawWorksheetTitleBanner(page, Y_TOP, code, title, bandSub)

    const drawTableHeader = (p: PdfPage, topY: number): number => {
      // Measure header lines (up to 3 wrapped lines per column label)
      const colLines = band.map((b) => {
        const printed = b.col.printedCol ?? (Number.isNaN(Number(b.col.col)) ? b.col.col.replace(/^0+|\.00$/g, '') : String(Number(b.col.col)))
        const wrapped = wrapText(b.col.label, 'F2', 6.5, b.width - 6, 3)
        return { tag: `C${printed}`, wrapped }
      })
      const maxLines = Math.max(1, ...colLines.map((c) => c.wrapped.length))
      const hdrH = 12 + maxLines * 8 + 4
      p.fillRect(M_L, topY - hdrH, CONTENT_W, hdrH, C_NAVY_MID)
      p.text('Line', M_L + 4, topY - hdrH + 5, 'F2', 7.5, C_WHITE)
      p.text('Description', M_L + LINE_W + 4, topY - hdrH + 5, 'F2', 7.5, C_WHITE)

      let cx = M_L + LINE_W + DESC_W
      for (let i = 0; i < band.length; i++) {
        const b = band[i]
        const info = colLines[i]
        const align: 'left' | 'right' = b.col.kind === 'decimal' ? 'right' : 'left'
        const tx = align === 'right' ? cx + b.width - 4 : cx + 4
        p.text(info.tag, tx, topY - 9, 'F4', 7, [0.72, 0.92, 0.90], align, b.width - 6)
        info.wrapped.forEach((ln, li) => {
          p.text(ln, tx, topY - 17.5 - li * 8, 'F2', 6.5, C_WHITE, align, b.width - 6)
        })
        p.line(cx, topY, cx, topY - hdrH, [0.28, 0.39, 0.54], 0.4)
        cx += b.width
      }
      return topY - hdrH
    }

    y = drawTableHeader(page, y)

    let section: string | undefined
    let stripe = 0

    for (const row of rows) {
      const sectionStart = row.section && row.section !== section
      if (row.section) section = row.section
      const rowH = row.isHeader ? 14 : 13.5
      const needed = (sectionStart ? 14 : 0) + rowH
      if (y - needed < Y_BOTTOM + 6) {
        page = new PdfPage(`${code} - ${title} (cont.)`)
        pages.push(page)
        y = drawWorksheetTitleBanner(page, Y_TOP, `${code} (cont.)`, title, bandSub)
        y = drawTableHeader(page, y)
      }

      if (sectionStart && section) {
        page.fillRect(M_L, y - 14, CONTENT_W, 14, C_SECTION)
        page.text(section, M_L + 5, y - 10, 'F2', 7.5, C_NAVY, 'left', CONTENT_W - 10)
        page.line(M_L, y - 14, M_L + CONTENT_W, y - 14, C_BORDER_STRONG, 0.5)
        y -= 14
      }

      const bg = row.isTotal ? C_TOTAL : row.isHeader ? C_HEADER_ROW : stripe % 2 === 1 ? C_STRIPE : C_WHITE
      if (bg !== C_WHITE) page.fillRect(M_L, y - rowH, CONTENT_W, rowH, bg)
      if (row.isTotal) page.line(M_L, y, M_L + CONTENT_W, y, C_BORDER_STRONG, 0.7)

      const labelFont: FontId = row.isTotal || row.isHeader ? 'F2' : 'F1'
      const lineStr = row.line.endsWith('.00') ? String(Number(row.line)) : row.line.replace(/^0+/, '')
      page.text(lineStr, M_L + 4, y - rowH + 4, 'F3', 7, C_MUTED, 'left', LINE_W - 6)
      const descText = row.costCenterCode ? `${row.label} [${row.costCenterCode}]` : row.label
      page.text(descText, M_L + LINE_W + 4, y - rowH + 4, labelFont, 7.2, C_TEXT, 'left', DESC_W - 8)

      let cx = M_L + LINE_W + DESC_W
      for (const b of band) {
        const { def, value } = grid.cell(row, b.col)
        const formatted = formatPdfValue(def.unit, def.kind, value)
        if (formatted) {
          const isNum = def.kind === 'decimal'
          const font: FontId = isNum ? (row.isTotal ? 'F4' : 'F3') : labelFont
          const align: 'left' | 'right' = isNum ? 'right' : 'left'
          const tx = align === 'right' ? cx + b.width - 4 : cx + 4
          page.text(formatted, tx, y - rowH + 4, font, 7, C_TEXT, align, b.width - 7)
        }
        page.line(cx, y, cx, y - rowH, C_BORDER, 0.3)
        cx += b.width
      }
      page.line(M_L, y - rowH, M_L + CONTENT_W, y - rowH, row.isTotal ? C_BORDER_STRONG : C_BORDER, row.isTotal ? 0.6 : 0.3)
      y -= rowH
      stripe++
    }
    // Outer frame border
    page.line(M_L, Y_TOP, M_L, y, C_BORDER, 0.3)
    void sheet // sheet metadata already reflected in grid
  }

  return { startedAt, cellCount }
}

function renderLegacySheet(
  pages: PdfPage[],
  report: CostReport,
  calc: CalcResult,
  sheet: SheetDef,
): { startedAt: number; cellCount: number } | null {
  const form = report.header.form
  const rows = sheet.dynamic
    ? rowLines(report, sheet.id, sheet.part).map((line) => ({ line, label: `Line ${Number(line)}` }))
    : sheet.rows
  const populatedRows = rows.filter((r) =>
    sheet.cols.some((c) => hasCmsValue(cellValue(report, calc, k(sheet.id, sheet.part, r.line, c.col)))),
  )
  if (populatedRows.length === 0) return null

  let cellCount = 0
  for (const r of populatedRows) {
    for (const c of sheet.cols) {
      if (hasCmsValue(cellValue(report, calc, k(sheet.id, sheet.part, r.line, c.col)))) cellCount++
    }
  }

  const code = `Worksheet ${sheet.id}${sheet.part === '0' ? '' : ` / ${sheet.part}`}`
  const startedAt = pages.length
  const LINE_W = 44
  const DESC_W = 240
  const DATA_W = CONTENT_W - LINE_W - DESC_W
  const colW = Math.min(130, DATA_W / Math.max(1, sheet.cols.length))

  let page = new PdfPage(`${code} - ${sheet.title}`)
  pages.push(page)
  let y = drawWorksheetTitleBanner(page, Y_TOP, code, sheet.title, `${populatedRows.length} populated lines - ${cellCount} values`)

  const drawHdr = (p: PdfPage, topY: number): number => {
    const hdrH = 22
    p.fillRect(M_L, topY - hdrH, CONTENT_W, hdrH, C_NAVY_MID)
    p.text('Line', M_L + 4, topY - 14, 'F2', 7.5, C_WHITE)
    p.text('Description', M_L + LINE_W + 4, topY - 14, 'F2', 7.5, C_WHITE)
    sheet.cols.forEach((c, i) => {
      const cx = M_L + LINE_W + DESC_W + i * colW
      p.text(`C${Number(c.col)} ${c.label}`, cx + colW - 4, topY - 14, 'F2', 7, C_WHITE, 'right', colW - 6)
    })
    return topY - hdrH
  }
  y = drawHdr(page, y)

  populatedRows.forEach((r, idx) => {
    const rowH = 14
    if (y - rowH < Y_BOTTOM + 6) {
      page = new PdfPage(`${code} - ${sheet.title} (cont.)`)
      pages.push(page)
      y = drawWorksheetTitleBanner(page, Y_TOP, `${code} (cont.)`, sheet.title)
      y = drawHdr(page, y)
    }
    if (idx % 2 === 1) page.fillRect(M_L, y - rowH, CONTENT_W, rowH, C_STRIPE)
    page.text(String(Number(r.line)), M_L + 4, y - rowH + 4, 'F3', 7, C_MUTED, 'left', LINE_W - 6)
    page.text(r.label, M_L + LINE_W + 4, y - rowH + 4, 'F1', 7.2, C_TEXT, 'left', DESC_W - 8)
    sheet.cols.forEach((c, i) => {
      const key = k(sheet.id, sheet.part, r.line, c.col)
      const def = lookupCell(form, key)
      const val = cellValue(report, calc, key)
      const formatted = formatPdfValue(def?.unit, def?.kind ?? 'decimal', val)
      const cx = M_L + LINE_W + DESC_W + i * colW
      if (formatted) {
        const isNum = (def?.kind ?? 'decimal') === 'decimal'
        page.text(formatted, isNum ? cx + colW - 4 : cx + 4, y - rowH + 4, isNum ? 'F3' : 'F1', 7, C_TEXT, isNum ? 'right' : 'left', colW - 6)
      }
      page.line(cx, y, cx, y - rowH, C_BORDER, 0.3)
    })
    page.line(M_L, y - rowH, M_L + CONTENT_W, y - rowH, C_BORDER, 0.3)
    y -= rowH
  })

  return { startedAt, cellCount }
}

function renderRetainedSheet(
  pages: PdfPage[],
  sheetId: string,
  part: string,
  cells: Cell[],
): { startedAt: number; cellCount: number } | null {
  const populated = cells.filter((c) => hasCmsValue(c.value)).sort(compareAddress)
  if (populated.length === 0) return null
  const code = `Worksheet ${sheetId}${part === '0' ? '' : ` / ${part}`}`
  const title = 'Retained imported data'
  const startedAt = pages.length
  const cols = [
    { label: 'Part', w: 90 },
    { label: 'Line', w: 65 },
    { label: 'Column', w: 65 },
    { label: 'Kind', w: 70 },
    { label: 'Value', w: CONTENT_W - 290 },
  ]

  let page = new PdfPage(`${code} - ${title}`)
  pages.push(page)
  let y = drawWorksheetTitleBanner(page, Y_TOP, code, title, `${populated.length} retained cells`)

  const drawHdr = (p: PdfPage, topY: number): number => {
    const h = 18
    p.fillRect(M_L, topY - h, CONTENT_W, h, C_NAVY_MID)
    let cx = M_L
    for (const c of cols) {
      p.text(c.label, cx + 4, topY - 12, 'F2', 7.5, C_WHITE)
      cx += c.w
    }
    return topY - h
  }
  y = drawHdr(page, y)

  populated.forEach((cell, idx) => {
    const rowH = 13.5
    if (y - rowH < Y_BOTTOM + 6) {
      page = new PdfPage(`${code} - ${title} (cont.)`)
      pages.push(page)
      y = drawWorksheetTitleBanner(page, Y_TOP, `${code} (cont.)`, title)
      y = drawHdr(page, y)
    }
    if (idx % 2 === 1) page.fillRect(M_L, y - rowH, CONTENT_W, rowH, C_STRIPE)
    const vals = [cell.part, cell.line, cell.col, cell.kind, formatPdfValue(undefined, cell.kind, cell.value)]
    let cx = M_L
    vals.forEach((v, i) => {
      page.text(v, cx + 4, y - rowH + 4, i < 3 ? 'F3' : 'F1', 7, C_TEXT, 'left', cols[i].w - 8)
      cx += cols[i].w
    })
    page.line(M_L, y - rowH, M_L + CONTENT_W, y - rowH, C_BORDER, 0.3)
    y -= rowH
  })

  return { startedAt, cellCount: populated.length }
}

function renderEditsAppendix(
  pages: PdfPage[],
  findings: EditFinding[],
  acks: Record<string, Ack>,
  pack: RulePack,
): number {
  const startedAt = pages.length
  const code = 'Appendix A'
  const title = `CMS Regulatory Edits Summary (${findings.length} finding${findings.length === 1 ? '' : 's'})`
  let page = new PdfPage(title)
  pages.push(page)
  const l1 = findings.filter((f) => f.level === 'I').length
  const l2 = findings.filter((f) => f.level === 'II').length
  const gate = findings.filter((f) => f.level === 'GATE').length
  let y = drawWorksheetTitleBanner(
    page,
    Y_TOP,
    code,
    title,
    `Rule Pack ${pack.id} (${pack.title}) - Level I: ${l1} | Level II: ${l2} | Gate: ${gate}`,
  )

  if (findings.length === 0) {
    page.fillRect(M_L, y - 28, CONTENT_W, 28, [0.91, 0.98, 0.94])
    page.strokeRect(M_L, y - 28, CONTENT_W, 28, C_GREEN, 0.6)
    page.text('All CMS regulatory edits passed with zero Level I, Level II, or Gate findings.', M_L + 10, y - 17, 'F2', 8.5, C_GREEN)
    return startedAt
  }

  const cols = [
    { label: 'Lvl', w: 36 },
    { label: 'Edit Code', w: 80 },
    { label: 'Address', w: 96 },
    { label: 'Finding / Message', w: 280 },
    { label: 'CMS Source', w: 145 },
    { label: 'Status', w: CONTENT_W - 637 },
  ]
  const drawHdr = (p: PdfPage, topY: number): number => {
    const h = 18
    p.fillRect(M_L, topY - h, CONTENT_W, h, C_NAVY_MID)
    let cx = M_L
    for (const c of cols) {
      p.text(c.label, cx + 4, topY - 12, 'F2', 7.5, C_WHITE)
      cx += c.w
    }
    return topY - h
  }
  y = drawHdr(page, y)

  findings.forEach((f, idx) => {
    const msgLines = wrapText(f.message, 'F1', 7, cols[3].w - 8, 3)
    const srcLines = wrapText(f.source, 'F1', 6.5, cols[4].w - 8, 2)
    const ack = f.level === 'II' ? acks[ackHash(pack.id, f)] : undefined
    const statusText = f.level === 'I' ? 'Blocking (L-I)' : f.level === 'GATE' ? 'Form Gate' : ack ? `Ack: ${ack.reason}` : 'Unacked (L-II)'
    const statusLines = wrapText(statusText, 'F1', 6.5, cols[5].w - 8, 2)
    const lineCount = Math.max(msgLines.length, srcLines.length, statusLines.length)
    const rowH = Math.max(15, lineCount * 9 + 6)

    if (y - rowH < Y_BOTTOM + 6) {
      page = new PdfPage(`${title} (cont.)`)
      pages.push(page)
      y = drawWorksheetTitleBanner(page, Y_TOP, `${code} (cont.)`, title)
      y = drawHdr(page, y)
    }

    if (idx % 2 === 1) page.fillRect(M_L, y - rowH, CONTENT_W, rowH, C_STRIPE)
    let cx = M_L
    const lvlColor = f.level === 'I' ? C_RED : f.level === 'GATE' ? C_PURPLE : C_AMBER
    page.text(f.level === 'GATE' ? 'GATE' : `L-${f.level}`, cx + 4, y - 10.5, 'F2', 7, lvlColor)
    cx += cols[0].w
    page.text(f.code, cx + 4, y - 10.5, 'F4', 7, C_TEXT, 'left', cols[1].w - 6)
    cx += cols[1].w
    page.text(shortAddress(f.address), cx + 4, y - 10.5, 'F3', 6.8, C_TEXT, 'left', cols[2].w - 6)
    cx += cols[2].w
    msgLines.forEach((ln, li) => page.text(ln, cx + 4, y - 10.5 - li * 9, 'F1', 7, C_TEXT, 'left', cols[3].w - 8))
    cx += cols[3].w
    srcLines.forEach((ln, li) => page.text(ln, cx + 4, y - 10.5 - li * 8.5, 'F1', 6.5, C_MUTED, 'left', cols[4].w - 8))
    cx += cols[4].w
    statusLines.forEach((ln, li) => page.text(ln, cx + 4, y - 10.5 - li * 8.5, 'F1', 6.5, ack ? C_GREEN : lvlColor, 'left', cols[5].w - 8))

    page.line(M_L, y - rowH, M_L + CONTENT_W, y - rowH, C_BORDER, 0.3)
    y -= rowH
  })

  return startedAt
}

function renderAuditAppendix(
  pages: PdfPage[],
  report: CostReport,
  calc: CalcResult,
  audit: { base: CostReport; overlay: AuditOverlay; originalCalc?: CalcResult | null },
): number {
  const startedAt = pages.length
  const changes = audit.overlay.changes
  const code = 'Appendix B'
  const title = `Audit Adjustments Schedule (${changes.length} adjustment${changes.length === 1 ? '' : 's'})`
  let page = new PdfPage(title)
  pages.push(page)
  const origSettle = audit.originalCalc?.settlement
  const sub = origSettle && calc.settlement
    ? `Original settlement: ${fmtMoney(origSettle)} -> Adjusted settlement: ${fmtMoney(calc.settlement)} | Base SHA-256: ${audit.overlay.baseSha256.slice(0, 16)}...`
    : `Base SHA-256: ${audit.overlay.baseSha256.slice(0, 16)}...`
  let y = drawWorksheetTitleBanner(page, Y_TOP, code, title, sub)

  const cols = [
    { label: '#', w: 26 },
    { label: 'Address', w: 92 },
    { label: 'Field', w: 184 },
    { label: 'Original', w: 90 },
    { label: 'Adjusted', w: 90 },
    { label: 'Audit Reason', w: CONTENT_W - 482 },
  ]
  const drawHdr = (p: PdfPage, topY: number): number => {
    const h = 18
    p.fillRect(M_L, topY - h, CONTENT_W, h, C_NAVY_MID)
    let cx = M_L
    for (const c of cols) {
      p.text(c.label, cx + 4, topY - 12, 'F2', 7.5, C_WHITE)
      cx += c.w
    }
    return topY - h
  }
  y = drawHdr(page, y)

  changes.forEach((ch, idx) => {
    const key = keyOf(ch.address)
    const def = lookupCell(report.header.form, key) ?? cmsCellDef(report.header.form, key)
    const reasonLines = wrapText(ch.reason, 'F1', 7, cols[5].w - 8, 3)
    const rowH = Math.max(15, reasonLines.length * 9 + 6)
    if (y - rowH < Y_BOTTOM + 6) {
      page = new PdfPage(`${title} (cont.)`)
      pages.push(page)
      y = drawWorksheetTitleBanner(page, Y_TOP, `${code} (cont.)`, title)
      y = drawHdr(page, y)
    }
    if (idx % 2 === 1) page.fillRect(M_L, y - rowH, CONTENT_W, rowH, C_STRIPE)
    let cx = M_L
    page.text(String(idx + 1), cx + 4, y - 10.5, 'F3', 7, C_MUTED)
    cx += cols[0].w
    page.text(shortAddress(key), cx + 4, y - 10.5, 'F3', 7, C_TEXT, 'left', cols[1].w - 6)
    cx += cols[1].w
    page.text(def?.label ?? key, cx + 4, y - 10.5, 'F1', 7, C_TEXT, 'left', cols[2].w - 8)
    cx += cols[2].w
    page.text(ch.expected ?? '(null)', cx + cols[3].w - 4, y - 10.5, 'F3', 7, C_MUTED, 'right', cols[3].w - 6)
    cx += cols[3].w
    page.text(ch.replacement ?? '(null)', cx + cols[4].w - 4, y - 10.5, 'F4', 7, C_PURPLE, 'right', cols[4].w - 6)
    cx += cols[4].w
    reasonLines.forEach((ln, li) => page.text(ln, cx + 4, y - 10.5 - li * 9, 'F1', 7, C_TEXT, 'left', cols[5].w - 8))
    page.line(M_L, y - rowH, M_L + CONTENT_W, y - rowH, C_BORDER, 0.3)
    y -= rowH
  })

  return startedAt
}

function renderCoverAndToc(
  report: CostReport,
  calc: CalcResult,
  pack: RulePack,
  findings: EditFinding[],
  tocSections: TocSection[],
  omittedCount: number,
  generatedAt: string,
  audit?: { base: CostReport; overlay: AuditOverlay; originalCalc?: CalcResult | null } | null,
): PdfPage[] {
  const h = report.header
  const coverPages: PdfPage[] = []

  // First cover page TOC capacity: two columns of 18 rows = 36 entries on page 1;
  // continuation TOC pages hold two columns of 38 rows = 76 entries each.
  const PAGE1_TOC_CAP = 36
  const CONT_TOC_CAP = 76
  const extraTocCount = Math.max(0, tocSections.length - PAGE1_TOC_CAP)
  const coverPageCount = 1 + Math.ceil(extraTocCount / CONT_TOC_CAP)

  const p1 = new PdfPage('Cover & Executive Summary', true)
  coverPages.push(p1)

  // Top institutional banner
  p1.fillRect(M_L, PAGE_H - 96, CONTENT_W, 66, C_NAVY)
  p1.text(`FORM ${h.form} - MEDICARE COST REPORT`, M_L + 14, PAGE_H - 52, 'F2', 16, C_WHITE)
  p1.text(
    h.form === 'CMS-2552-10'
      ? 'Hospital and Hospital Health Care Complex Cost Report - Full Recalculated Filing Package'
      : 'Skilled Nursing Facility and Skilled Nursing Facility Health Care Complex Cost Report',
    M_L + 14,
    PAGE_H - 70,
    'F1',
    9,
    [0.75, 0.86, 0.94],
  )
  p1.text(`STATUS: ${h.status}`, PAGE_W - M_R - 14, PAGE_H - 52, 'F4', 11, [0.45, 0.90, 0.85], 'right')
  p1.text(`RULE PACK: ${pack.id}`, PAGE_W - M_R - 14, PAGE_H - 68, 'F3', 8.5, [0.80, 0.88, 0.95], 'right')
  p1.text(`Generated ${generatedAt.slice(0, 19).replace('T', ' ')} UTC`, PAGE_W - M_R - 14, PAGE_H - 83, 'F1', 7.5, [0.68, 0.78, 0.88], 'right')

  // Provider Identification Card (left) & Financial Summary Card (right)
  const cardTop = PAGE_H - 110
  const cardH = 122
  const leftW = 356
  const rightW = CONTENT_W - leftW - 12
  const rightX = M_L + leftW + 12

  p1.fillRect(M_L, cardTop - cardH, leftW, cardH, C_BOX_BG)
  p1.strokeRect(M_L, cardTop - cardH, leftW, cardH, C_BORDER_STRONG, 0.6)
  p1.fillRect(M_L, cardTop - 18, leftW, 18, C_NAVY_MID)
  p1.text('PROVIDER IDENTIFICATION & REPORTING PERIOD', M_L + 8, cardTop - 12, 'F2', 8, C_WHITE)

  const idRows: [string, string][] = [
    ['Provider Name', h.providerName],
    ['Provider CCN', h.ccn],
    ['State / MAC', `${h.state} / MAC ${h.mac}`],
    ['Fiscal Period', `${h.fyb} to ${h.fye}`],
    ['CMS Rule Pack', `${pack.id} - ${pack.title}`],
    ['Prepared / Source', `${h.vendor} ${h.vendorVersion}`],
  ]
  idRows.forEach(([label, val], i) => {
    const ry = cardTop - 32 - i * 14.5
    p1.text(label, M_L + 8, ry, 'F2', 7.5, C_MUTED)
    p1.text(val, M_L + 96, ry, i === 0 ? 'F2' : 'F3', 8, C_TEXT, 'left', leftW - 104)
  })

  // Financial & Regulatory Summary Card
  p1.fillRect(rightX, cardTop - cardH, rightW, cardH, C_BOX_BG)
  p1.strokeRect(rightX, cardTop - cardH, rightW, cardH, C_BORDER_STRONG, 0.6)
  p1.fillRect(rightX, cardTop - 18, rightW, 18, C_NAVY_MID)
  p1.text('RECALCULATED TOTALS & COMPLIANCE SUMMARY', rightX + 8, cardTop - 12, 'F2', 8, C_WHITE)

  const l1 = findings.filter((f) => f.level === 'I').length
  const l2 = findings.filter((f) => f.level === 'II').length
  const gate = findings.filter((f) => f.level === 'GATE').length
  const conserved = calc.totals.bAllocated !== null && calc.totals.bAllocated === calc.totals.aAdjusted
  const finRows: [string, string, Rgb][] = [
    ['Net Medicare Settlement', calc.settlement === null ? '--' : fmtMoney(calc.settlement), calc.settlement?.startsWith('-') ? C_RED : C_GREEN],
    ['Worksheet A Pre-Adjustment', calc.totals.aPre ? fmtMoney(calc.totals.aPre) : '--', C_TEXT],
    ['Worksheet A Adjusted Net', calc.totals.aAdjusted ? fmtMoney(calc.totals.aAdjusted) : '--', C_TEXT],
    ['Worksheet B Allocated Total', calc.totals.bAllocated ? `${fmtMoney(calc.totals.bAllocated)}${conserved ? ' (conserved)' : ''}` : '--', conserved ? C_GREEN : C_TEXT],
    ['CMS Regulatory Edits', `${l1} Level I  |  ${l2} Level II  |  ${gate} Gate`, l1 > 0 ? C_RED : l2 > 0 ? C_AMBER : C_GREEN],
    ['Audit Overlay', audit?.overlay.changes.length ? `${audit.overlay.changes.length} active adjustment(s)` : 'None (base working copy)', audit?.overlay.changes.length ? C_PURPLE : C_MUTED],
  ]
  finRows.forEach(([label, val, col], i) => {
    const ry = cardTop - 32 - i * 14.5
    p1.text(label, rightX + 8, ry, 'F2', 7.5, C_MUTED)
    p1.text(val, rightX + rightW - 8, ry, i === 0 ? 'F4' : 'F3', 8, col, 'right', rightW - 135)
  })

  // Table of Contents section
  const tocStartY = cardTop - cardH - 16
  p1.fillRect(M_L, tocStartY - 18, CONTENT_W, 18, C_NAVY)
  p1.text(
    `TABLE OF CONTENTS - ${tocSections.length} INCLUDED SCHEDULES & APPENDICES` + (omittedCount > 0 ? ` (${omittedCount} empty schedules omitted)` : ''),
    M_L + 8,
    tocStartY - 12,
    'F2',
    8,
    C_WHITE,
  )

  const drawTocGrid = (page: PdfPage, items: TocSection[], startY: number, rowsPerCol: number) => {
    const colGap = 16
    const colW = (CONTENT_W - colGap) / 2
    items.forEach((sec, idx) => {
      const col = idx < rowsPerCol ? 0 : 1
      const row = idx % rowsPerCol
      const x = M_L + col * (colW + colGap)
      const y = startY - 12 - row * 12.5
      if (row % 2 === 1) page.fillRect(x, y - 3, colW, 12.5, C_STRIPE)
      const pageNum = coverPageCount + sec.contentPageOffset + 1
      page.text(sec.code, x + 4, y, 'F4', 7, C_NAVY, 'left', 82)
      page.text(sec.title, x + 88, y, 'F1', 7, C_TEXT, 'left', colW - 142)
      page.text(sec.cellCount > 0 ? `${sec.cellCount}` : '', x + colW - 30, y, 'F3', 6.5, C_MUTED, 'right', 26)
      page.text(`p.${pageNum}`, x + colW - 4, y, 'F4', 7, C_NAVY_MID, 'right', 24)
    })
  }

  drawTocGrid(p1, tocSections.slice(0, PAGE1_TOC_CAP), tocStartY - 20, PAGE1_TOC_CAP / 2)

  // Continuation TOC pages if more than PAGE1_TOC_CAP sections
  let offset = PAGE1_TOC_CAP
  while (offset < tocSections.length) {
    const pCont = new PdfPage('Table of Contents (cont.)', true)
    coverPages.push(pCont)
    const y0 = drawWorksheetTitleBanner(pCont, Y_TOP, 'TABLE OF CONTENTS (cont.)', `${h.providerName} (${h.ccn}) - ${h.fyb} to ${h.fye}`)
    drawTocGrid(pCont, tocSections.slice(offset, offset + CONT_TOC_CAP), y0 - 2, CONT_TOC_CAP / 2)
    offset += CONT_TOC_CAP
  }

  return coverPages
}

function stampHeadersAndFooters(pages: PdfPage[], report: CostReport, pack: RulePack) {
  const h = report.header
  const total = pages.length
  const leftHdr = `FORM ${h.form}  |  ${h.providerName}  |  CCN ${h.ccn}  |  ${h.fyb} to ${h.fye}`
  const leftFtr = `HFSO Cost Report Workstation  -  CMS Rule Pack ${pack.id} (${pack.title})  -  Status ${h.status}`

  pages.forEach((page, i) => {
    if (!page.isCover) {
      page.text(leftHdr, M_L, PAGE_H - 28, 'F2', 7.5, C_NAVY, 'left', 430)
      page.text(page.headerRight, PAGE_W - M_R, PAGE_H - 28, 'F1', 7.5, C_MUTED, 'right', 280)
      page.line(M_L, PAGE_H - 34, PAGE_W - M_R, PAGE_H - 34, C_BORDER_STRONG, 0.7)
    }
    page.line(M_L, M_B - 6, PAGE_W - M_R, M_B - 6, C_BORDER, 0.5)
    page.text(leftFtr, M_L, M_B - 17, 'F1', 7, C_MUTED, 'left', 560)
    page.text(`Page ${i + 1} of ${total}`, PAGE_W - M_R, M_B - 17, 'F2', 7.5, C_NAVY, 'right')
  })
}

function formatPdfDate(iso: string): string {
  const digits = iso.replace(/[^0-9]/g, '').slice(0, 14).padEnd(14, '0')
  return `D:${digits}Z`
}

/** Assemble a standards-compliant PDF 1.4 binary with FlateDecode streams and /Outlines bookmarks. */
function buildPdfDocument(pages: PdfPage[], bookmarks: Bookmark[], meta: { title: string; subject: string; created: string }): Uint8Array {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  let cursor = 0
  const emit = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data
    chunks.push(bytes)
    cursor += bytes.length
  }

  // Object numbering:
  // 1: Catalog
  // 2: Info
  // 3: Pages
  // 4..7: Fonts (F1=Helvetica, F2=Helvetica-Bold, F3=Courier, F4=Courier-Bold)
  // 8: Outlines root (if bookmarks.length > 0)
  // 9 .. 9+2*P-1: Page obj + Stream obj pairs
  // after pages: Bookmark item objs
  const hasOutlines = bookmarks.length > 0
  const outlinesId = 8
  const firstPageObjId = hasOutlines ? 9 : 8
  const pageObjId = (idx: number) => firstPageObjId + idx * 2
  const contentObjId = (idx: number) => firstPageObjId + idx * 2 + 1
  const firstBmObjId = firstPageObjId + pages.length * 2
  const totalObjs = firstBmObjId + (hasOutlines ? bookmarks.length : 0) - 1

  const offsets = new Array<number>(totalObjs + 1).fill(0)
  const writeObj = (id: number, body: string | (string | Uint8Array)[]) => {
    offsets[id] = cursor
    emit(`${id} 0 obj\n`)
    if (typeof body === 'string') emit(body)
    else for (const part of body) emit(part)
    emit('\nendobj\n')
  }

  // Header with 4 high-bit binary comment bytes per PDF 1.4 spec
  emit('%PDF-1.4\n')
  emit(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))

  // 1: Catalog
  writeObj(
    1,
    `<< /Type /Catalog /Pages 3 0 R${hasOutlines ? ` /Outlines ${outlinesId} 0 R /PageMode /UseOutlines` : ''} >>`,
  )

  // 2: Info
  writeObj(
    2,
    `<< /Title ${pdfString(meta.title)} /Subject ${pdfString(meta.subject)} /Creator (HFSO Cost Report Workstation) /Producer (HFSO PDF 1.4 Generator) /CreationDate ${pdfString(formatPdfDate(meta.created))} >>`,
  )

  // 3: Pages
  const kids = pages.map((_, i) => `${pageObjId(i)} 0 R`).join(' ')
  writeObj(3, `<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`)

  // 4..7: Base-14 Type 1 fonts
  writeObj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  writeObj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
  writeObj(6, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>')
  writeObj(7, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>')

  // 8: Outlines root
  if (hasOutlines) {
    const firstId = firstBmObjId
    const lastId = firstBmObjId + bookmarks.length - 1
    writeObj(outlinesId, `<< /Type /Outlines /First ${firstId} 0 R /Last ${lastId} 0 R /Count ${bookmarks.length} >>`)
  }

  // Pages & compressed streams
  const resources = '<< /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 7 0 R >> >>'
  for (let i = 0; i < pages.length; i++) {
    const pId = pageObjId(i)
    const cId = contentObjId(i)
    writeObj(pId, `<< /Type /Page /Parent 3 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources ${resources} /Contents ${cId} 0 R >>`)
    const raw = enc.encode(pages[i].stream())
    const compressed = zlibSync(raw, { level: 6 })
    writeObj(cId, [`<< /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`, compressed, '\nendstream'])
  }

  // Outline items
  if (hasOutlines) {
    bookmarks.forEach((bm, i) => {
      const id = firstBmObjId + i
      const prev = i > 0 ? ` /Prev ${id - 1} 0 R` : ''
      const next = i < bookmarks.length - 1 ? ` /Next ${id + 1} 0 R` : ''
      const dest = `[${pageObjId(bm.pageIndex)} 0 R /Fit]`
      writeObj(id, `<< /Title ${pdfString(bm.title)} /Parent ${outlinesId} 0 R${prev}${next} /Dest ${dest} >>`)
    })
  }

  // xref table
  const xrefPos = cursor
  emit(`xref\n0 ${totalObjs + 1}\n`)
  emit('0000000000 65535 f \n')
  for (let i = 1; i <= totalObjs; i++) {
    emit(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`)
  }
  emit(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R /Info 2 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`)

  const out = new Uint8Array(cursor)
  let pos = 0
  for (const c of chunks) {
    out.set(c, pos)
    pos += c.length
  }
  return out
}

export interface PdfExportOptions {
  acks?: Record<string, Ack>
  audit?: { base: CostReport; overlay: AuditOverlay; originalCalc?: CalcResult | null } | null
  generatedAt?: string
}

export interface PdfExportResult {
  bytes: Uint8Array
  pageCount: number
  scheduleCount: number
  omittedCount: number
}

/** Generate a complete filled CMS-2552-10 or CMS-2540-10 cost report PDF from live workspace state. */
export function exportCostReportPdfBytes(
  report: CostReport,
  calc: CalcResult,
  pack: RulePack,
  findings: EditFinding[],
  options: PdfExportOptions = {},
): PdfExportResult {
  const form = report.header.form
  const stored = cellMap(report)
  const layouts = cmsCatalogFor(form).worksheets
  const cat = catalogFor(form)
  const contentPages: PdfPage[] = []
  const tocSections: TocSection[] = []
  let omittedCount = 0
  let scheduleCount = 0

  // 1. Official CMS worksheets (and populated component / program / reclassification instances)
  const coveredKeys = new Set<string>()
  for (const layout of layouts) {
    coveredKeys.add(`${layout.sheet}/${layout.part}`)
    const baseGrid = buildCmsGrid(form, layout, stored, calc.derived)
    const code = `Wkst ${layout.sheet}${layout.part === '0' ? '' : `/${layout.part}`}`
    const baseRes = renderCmsWorksheet(contentPages, code, layout.title, layout, baseGrid)
    if (baseRes) {
      scheduleCount++
      tocSections.push({ code, title: layout.title, cellCount: baseRes.cellCount, contentPageOffset: baseRes.startedAt })
    } else {
      omittedCount++
    }

    const instances = new Set(
      report.cells.flatMap((c) => {
        const coord = c.cmsKey ? parseKey(c.cmsKey) : c
        return coord.sheet === layout.sheet && cmsInstance(coord.part, layout.part) ? [coord.part] : []
      }),
    )
    for (const part of instances) {
      coveredKeys.add(`${layout.sheet}/${part}`)
      const suffix = part.slice(layout.part.length + 1)
      const detail = suffix.startsWith('CMS-') ? describeWkshtCd(form, suffix.slice(4)) : suffix
      const instTitle = `${layout.title} - ${detail}`
      const instCode = `Wkst ${layout.sheet}/${part}`
      const instGrid = buildCmsGrid(form, layout, stored, calc.derived, part)
      const instRes = renderCmsWorksheet(contentPages, instCode, instTitle, layout, instGrid)
      if (instRes) {
        scheduleCount++
        tocSections.push({ code: instCode, title: instTitle, cellCount: instRes.cellCount, contentPageOffset: instRes.startedAt })
      }
    }
  }

  // 2. Any non-CMS catalog schedules (e.g., MEDICAID/STATE; skip compact G-2/0 when CMS G-2/I or G-2/II is present)
  const hasCmsG2 = tocSections.some((s) => s.code === 'Wkst G-2/I' || s.code === 'Wkst G-2/II')
  for (const sheet of cat.sheets) {
    if (coveredKeys.has(`${sheet.id}/${sheet.part}`)) continue
    if (sheet.id === 'G-2' && sheet.part === '0' && hasCmsG2) {
      coveredKeys.add(`${sheet.id}/${sheet.part}`)
      continue
    }
    coveredKeys.add(`${sheet.id}/${sheet.part}`)
    const res = renderLegacySheet(contentPages, report, calc, sheet)
    if (res) {
      scheduleCount++
      const code = `Wkst ${sheet.id}${sheet.part === '0' ? '' : `/${sheet.part}`}`
      tocSections.push({ code, title: sheet.title, cellCount: res.cellCount, contentPageOffset: res.startedAt })
    }
  }

  // 3. Any remaining retained worksheets not matched to a catalog layout
  const retainedBuckets = new Map<string, Cell[]>()
  for (const cell of report.cells) {
    if (cell.cmsKey) continue
    const basePart = cell.part.replace(/-(CMS|LABEL|HEADING)$/, '')
    if (coveredKeys.has(`${cell.sheet}/${cell.part}`) || coveredKeys.has(`${cell.sheet}/${basePart}`)) continue
    const bucketKey = `${cell.sheet}\0${cell.part}`
    const arr = retainedBuckets.get(bucketKey) ?? []
    arr.push(cell)
    retainedBuckets.set(bucketKey, arr)
  }
  for (const [bk, cells] of [...retainedBuckets.entries()].sort()) {
    const [sheetId, part] = bk.split('\0')
    const res = renderRetainedSheet(contentPages, sheetId, part, cells)
    if (res) {
      scheduleCount++
      const code = `Wkst ${sheetId}${part === '0' ? '' : `/${part}`}`
      tocSections.push({ code, title: 'Retained imported data', cellCount: res.cellCount, contentPageOffset: res.startedAt })
    }
  }

  // 4. Appendix A: CMS Regulatory Edits Summary
  const editsOffset = renderEditsAppendix(contentPages, findings, options.acks ?? {}, pack)
  tocSections.push({
    code: 'Appendix A',
    title: `CMS Regulatory Edits Summary (${findings.length})`,
    cellCount: findings.length,
    contentPageOffset: editsOffset,
  })

  // 5. Appendix B: Audit Adjustments Schedule (when Auditor Mode has recorded changes)
  if (options.audit && options.audit.overlay.changes.length > 0) {
    const auditOffset = renderAuditAppendix(contentPages, report, calc, options.audit)
    tocSections.push({
      code: 'Appendix B',
      title: `Audit Adjustments Schedule (${options.audit.overlay.changes.length})`,
      cellCount: options.audit.overlay.changes.length,
      contentPageOffset: auditOffset,
    })
  }

  // 6. Cover & Executive Summary + Table of Contents with exact final page numbers
  const generatedAt = options.generatedAt ?? new Date().toISOString()
  const coverPages = renderCoverAndToc(report, calc, pack, findings, tocSections, omittedCount, generatedAt, options.audit)
  const allPages = [...coverPages, ...contentPages]
  stampHeadersAndFooters(allPages, report, pack)

  // 7. PDF Bookmarks (/Outlines)
  const bookmarks: Bookmark[] = [
    { title: `Cover & Summary - ${report.header.providerName}`, pageIndex: 0 },
    ...tocSections.map((sec) => ({
      title: `${sec.code}: ${sec.title}`,
      pageIndex: coverPages.length + sec.contentPageOffset,
    })),
  ]

  const bytes = buildPdfDocument(allPages, bookmarks, {
    title: `${report.header.form} Cost Report - ${report.header.providerName} (${report.header.ccn})`,
    subject: `Medicare Cost Report ${report.header.fyb} to ${report.header.fye} (Rule Pack ${pack.id})`,
    created: generatedAt,
  })

  return { bytes, pageCount: allPages.length, scheduleCount, omittedCount }
}
