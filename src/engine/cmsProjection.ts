// CMS PRM source-coordinate → workstation grid projection shared by the ECR adapter and the adaptive XML mapper.
// docs/MCRX_FORMAT_SPEC.md "Field projection": CMS worksheets use their own line/column layout (Worksheet A
// C1 = salaries, S-3 C2/C6/C7/C8/C15, B C0/C5/C24/C26, D Part V C3, E Part A lines 1/4/18/30/33/35.01/64, E-1
// L1 C2). The workstation calculation engine uses a compact projection, while the full grid uses each original CMS address.
// Exact cell rules come from the verified ECR table (PROJECTION_2552_10_2025365); worksheet families generalize
// those rules across every line, and anything without a rule is retained under its source identity.
import { pad } from './address'
import { catalogFor } from './catalog'
import { encodeWkshtCd, isPrimaryProgram } from './cmsWorksheets'
import { ECR_PROJECTIONS, matchesProjection } from './ecrProjection'
import type { Form } from './types'

export type ProjectionMode = 'auto' | 'cms' | 'direct'
export const PROJECTION_MODES: ProjectionMode[] = ['auto', 'cms', 'direct']

export interface CmsSource {
  sheet: string
  /** CMS part (0, I..IX, A, B); null when the source did not say. */
  part: string | null
  /** Component/program code from a WKSHT_CD (000, A18, A19 …). */
  program?: string
}

export interface Projected {
  key: string
  /** 'linecode' converts a numeric line reference (30 → 030.00) for A-6/A-8 center columns. */
  conv?: 'linecode'
  /** Secondary rule (e.g. B C24 subtotal) that yields to its primary (B C26 total) when both are present. */
  fallback?: boolean
  how: 'ecr' | 'family' | 'identity' | 'retained'
  note?: string
}

type ColTarget = number | [number, 'linecode']
interface Family {
  to: [string, string]
  /** Source column → workstation column, applied on every line. */
  cols?: Record<number, ColTarget>
  fallbackCols?: Record<number, number>
  /** Source line (column `linesCol`) → workstation line, column 1. */
  lines?: Record<string, number>
  linesCol?: number
  /** Exact `line|col` → [line, col]. */
  cells?: Record<string, [number, number]>
  identity?: boolean
  note?: string
}

const A_COLS: Record<number, ColTarget> = { 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 7, 7: 8 }
const SHARED: Record<string, Family> = {
  'S/I': { to: ['S', 'I'], note: 'S Part I is header/certification data' },
  'S-2/I': { to: ['S-2', 'I'], identity: true },
  'A/0': { to: ['A', '0'], cols: A_COLS, note: 'A: C0 label, C1 salaries, C2 other, C3 total, C4 reclass, C5 reclassified, C6 adjustments, C7 net' },
  'A-6/0': { to: ['A-6', '0'], cols: { 0: 4, 7: [1, 'linecode'], 3: [2, 'linecode'], 4: 3 } },
  'A-8/0': { to: ['A-8', '0'], cols: { 0: 3, 2: 2, 4: [1, 'linecode'] } },
  'B-1/0': { to: ['B-1', '0'], cols: { 5: 1 }, note: 'B-1 C5 A&G statistic' },
  'B/I': { to: ['B', 'I'], cols: { 0: 1, 5: 2, 26: 3 }, fallbackCols: { 24: 3 }, note: 'B: C0 net expenses, C5 A&G, C24 subtotal, C26 total' },
}

const FAMILIES: Record<Form, Record<string, Family>> = {
  'CMS-2552-10': {
    ...SHARED,
    'S-3/I': { to: ['S-3', 'I'], cols: { 2: 1, 8: 2, 6: 3, 7: 4, 15: 5 }, note: 'S-3: C2 beds, C8 total days, C6 Title XVIII, C7 Title XIX, C15 discharges' },
    'C/I': { to: ['C', 'I'], cols: { 1: 1, 6: 2, 9: 3 } },
    'D/V': { to: ['D', 'I'], cols: { 3: 1 }, note: 'D Part V C3 program charges' },
    'E/A': { to: ['E', 'A'], lines: { '001.00': 1, '064.00': 2, '030.00': 4, '033.00': 7, '018.00': 10, '004.00': 11, '035.01': 17 }, linesCol: 1, note: 'E Part A line projection' },
    'E-1/I': { to: ['E', 'A'], cells: { '001.00|002.00': [13, 1] }, note: 'E-1 L1 C2 interim payments' },
  },
  'CMS-2540-10': {
    ...SHARED,
    'S-3/I': { to: ['S-3', 'I'], cols: { 1: 1, 7: 2, 4: 3, 5: 4, 12: 5 }, note: 'S-3: C1 beds, C7 total days, C4 Title XVIII, C5 Title XIX, C12 discharges' },
    'B/I': { to: ['B', 'I'], cols: { 0: 1, 4: 2, 18: 3 } },
    'B-1/0': { to: ['B-1', '0'], cols: { 4: 1 } },
    'D/I': { to: ['D', 'I'], cols: { 3: 1, 5: 2 }, note: 'SNF Part B program charges and apportioned cost' },
    'E/I': { to: ['E', 'II'], lines: { '001.00': 1, '006.00': 2, '008.00': 3, '012.00': 13, '015.00': 15 }, linesCol: 1, note: 'E Part I Medicare SNF → workstation E/II' },
    'E-1/I': { to: ['E', 'II'], cells: { '001.00|002.00': [13, 1] } },
  },
}

/** Hospital catalog sheets without a family keep their source coordinates apart; SNF follows the ECR identity fallback. */
const IDENTITY_DEFAULT: Record<Form, boolean> = { 'CMS-2552-10': false, 'CMS-2540-10': true }

/** Default CMS part when a short label omits it (CMS D settlement data is Part V; E is Part A for hospitals). */
export function defaultCmsPart(form: Form, sheet: string): string {
  const hosp = form === 'CMS-2552-10'
  if (sheet === 'D') return hosp ? 'V' : 'I'
  if (sheet === 'E') return hosp ? 'A' : 'I'
  if (sheet === 'E-1' || sheet === 'S-2' || sheet === 'S-3' || sheet === 'S' || sheet === 'B') return 'I'
  if (sheet === 'C') return hosp ? 'I' : '0'
  const parts = [...new Set(catalogFor(form).sheets.filter((s) => s.id === sheet).map((s) => s.part))]
  return parts.length === 1 ? parts[0] : '0'
}

const isCatalog = (form: Form, sheet: string, part: string) => catalogFor(form).sheets.some((s) => s.id === sheet && s.part === part)
const retainPart = (form: Form, sheet: string, part: string) => (isCatalog(form, sheet, part) ? `${part}-CMS` : part)

/** Project one CMS source coordinate (canonical NNN.SS line/column) to a workstation key. Never returns a catalog key by accident. */
export function projectCms(form: Form, src: CmsSource, line: string, col: string): Projected {
  const part = src.part ?? defaultCmsPart(form, src.sheet)
  if (src.program && !isPrimaryProgram(src.program)) return { key: `${src.sheet}/${part}-${src.program}/${line}/${col}`, how: 'retained', note: `component ${src.program} kept separate` }
  const code = encodeWkshtCd({ sheet: src.sheet, part, program: src.program })
  if (code) {
    const rule = ECR_PROJECTIONS[form].find((r) => matchesProjection(r, code, line, col))
    if (rule && 'key' in rule.to) return { key: rule.to.key, how: 'ecr', note: rule.note, ...(rule.conv === 'linecode' ? { conv: 'linecode' as const } : {}) }
  }
  const fam = FAMILIES[form][`${src.sheet}/${part}`]
  const retained = (): Projected => ({ key: `${src.sheet}/${retainPart(form, src.sheet, part)}/${line}/${col}`, how: 'retained' })
  if (!fam) return isCatalog(form, src.sheet, part) && !IDENTITY_DEFAULT[form] ? retained() : { key: `${src.sheet}/${part}/${line}/${col}`, how: isCatalog(form, src.sheet, part) ? 'identity' : 'retained' }
  const to = `${fam.to[0]}/${fam.to[1]}`
  const cell = fam.cells?.[`${line}|${col}`]
  if (cell) return { key: `${to}/${pad(cell[0])}/${pad(cell[1])}`, how: 'family', note: fam.note }
  if (fam.lines && col === pad(fam.linesCol ?? 1) && fam.lines[line] !== undefined) return { key: `${to}/${pad(fam.lines[line])}/${pad(1)}`, how: 'family', note: fam.note }
  const c = Number(col)
  if (fam.cols && Number.isInteger(c) && fam.cols[c] !== undefined) {
    const t = fam.cols[c]
    const [n, conv] = Array.isArray(t) ? t : [t, undefined]
    return { key: `${to}/${line}/${pad(n)}`, how: 'family', note: fam.note, ...(conv ? { conv } : {}) }
  }
  if (fam.fallbackCols && Number.isInteger(c) && fam.fallbackCols[c] !== undefined) return { key: `${to}/${line}/${pad(fam.fallbackCols[c])}`, how: 'family', fallback: true, note: fam.note }
  if (fam.identity) return { key: `${to}/${line}/${col}`, how: 'identity' }
  return retained()
}

type Signal = 'cms' | 'direct' | null

const NUMBERISH = /^[\s$(+-]*[0-9][0-9,]*(?:\.[0-9]*)?\)?-?$/

/** Evidence that a short-label coordinate is CMS-shaped (numeric A C1, S-3 C6/7/8/15, E L18/30/33/64, D C3 …). */
export function cmsSignal(form: Form, src: CmsSource, line: string, col: string, value: string | null): Signal {
  const c = Number(col), l = Number(line)
  switch (src.sheet) {
    case 'A':
      if (c === 0 || c > 8) return 'cms'
      if (c === 1 && value !== null && value.trim() !== '') return NUMBERISH.test(value.trim()) ? 'cms' : 'direct'
      return null
    case 'S-3':
      return (src.part ?? 'I') === 'I' && (form === 'CMS-2552-10' ? [6, 7, 8, 15] : [7, 12]).includes(c) ? 'cms' : null
    case 'E':
      return l > 17 ? 'cms' : null
    case 'B':
      return c === 0 || c > 3 ? 'cms' : null
    case 'B-1':
      return c > 1 ? 'cms' : null
    case 'D':
      if (src.part && ['III', 'IV', 'V'].includes(src.part)) return 'cms'
      return c === 3 ? 'cms' : null
    case 'E-1':
      return 'cms'
    default:
      return null
  }
}
