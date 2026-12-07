// CMS seven-character worksheet indicator (WKSHT_CD) crosswalks — docs/MCRX_FORMAT_SPEC.md
// "Worksheet indicator crosswalk" (CMS-2552-10 Table 2 / CMS-2540-10 Table 2 subsets used by the HFSO grid).
// Codes identify SOURCE worksheets; component/program variants stay in the source key. A field projection
// (lines, columns, kinds) is applied separately and never inferred by zero-padding a short name.
import type { Form } from './types'

export interface WkshtTarget {
  /** HFSO sheet id, e.g. "S-2". */
  sheet: string
  /** HFSO part, e.g. "I", "0", "A". */
  part: string
  /** False when the source part/program is outside the HFSO grid (kept for inspection only). */
  inGrid: boolean
  /** Human-readable source meaning. */
  meaning: string
  /** Type 2 heading-only indicator (e.g. B10000*). */
  labelOnly?: boolean
  /** Reclassification code at indicator positions 5–6 (A-6 pattern A600?A0). */
  reclassCode?: string
}

type Table = Record<string, Omit<WkshtTarget, 'reclassCode'>>

const g = (sheet: string, part: string, meaning: string, inGrid = true, labelOnly = false): Omit<WkshtTarget, 'reclassCode'> => ({ sheet, part, inGrid, meaning, ...(labelOnly ? { labelOnly } : {}) })

/** CMS-2552-10 (Hospital, PRM-II Ch. 40 §4095 Table 2) — subset covering every HFSO worksheet family. */
export const WKSHT_2552_10: Table = {
  S000001: g('S', 'I', 'S Part I status'),
  S000002: g('S', 'I', 'S certification (separate source fields)', false),
  S000003: g('S', 'I', 'S settlement summary (separate source fields)', false),
  S200001: g('S-2', 'I', 'S-2 Part I'),
  S200002: g('S-2', 'II', 'S-2 Part II (outside HFSO grid)', false),
  S300001: g('S-3', 'I', 'S-3 Part I'),
  S300002: g('S-3', 'II', 'S-3 Part II (outside HFSO grid)', false),
  S300003: g('S-3', 'III', 'S-3 Part III (outside HFSO grid)', false),
  S300004: g('S-3', 'IV', 'S-3 Part IV (outside HFSO grid)', false),
  S300005: g('S-3', 'V', 'S-3 Part V (outside HFSO grid)', false),
  A000000: g('A', '0', 'Worksheet A'),
  A800000: g('A-8', '0', 'Worksheet A-8'),
  B000001: g('B', 'I', 'B Part I'),
  B000002: g('B', 'II', 'B Part II (outside HFSO grid)', false),
  B100000: g('B-1', '0', 'B-1 data'),
  'B10000*': g('B-1', '0', 'B-1 column headings (Type 2 only)', true, true),
  C000001: g('C', 'I', 'C Part I'),
  C000052: g('C', 'II', 'C Part II Title V (outside HFSO grid)', false),
  C000192: g('C', 'II', 'C Part II Title XIX (outside HFSO grid)', false),
  D00A183: g('D', 'I', 'D Part III hospital Title XVIII'),
  D00A184: g('D', 'I', 'D Part IV hospital Title XVIII'),
  D00A185: g('D', 'I', 'D Part V hospital Title XVIII (ancillary program charges)'),
  D00A053: g('D', 'I', 'D Part III hospital Title V (program kept separate)', false),
  D00A054: g('D', 'I', 'D Part IV hospital Title V (program kept separate)', false),
  D00A055: g('D', 'I', 'D Part V hospital Title V (program kept separate)', false),
  D00A193: g('D', 'I', 'D Part III hospital Title XIX (program kept separate)', false),
  D00A194: g('D', 'I', 'D Part IV hospital Title XIX (program kept separate)', false),
  D00A195: g('D', 'I', 'D Part V hospital Title XIX (program kept separate)', false),
  E00A18A: g('E', 'A', 'E Part A hospital'),
  E00S18A: g('E', 'A', 'E Part A PARHM (kept separate)', false),
  E00A18B: g('E', 'B', 'E Part B hospital (outside HFSO grid)', false),
  E10A181: g('E', 'A', 'E-1 hospital interim payments (source for E/A L13)'),
  G000000: g('G', '0', 'Worksheet G'),
  G200000: g('G-2', '0', 'G-2 Parts I and II (part resolved by source field)'),
  G300000: g('G-3', '0', 'Worksheet G-3'),
}

/** CMS-2540-10 (SNF, PRM-II Ch. 41 §4195 Table 2) — subset covering every HFSO worksheet family. */
export const WKSHT_2540_10: Table = {
  S000001: g('S', 'I', 'S Part I status'),
  S000002: g('S', 'I', 'S certification (separate source fields)', false),
  S000003: g('S', 'I', 'S settlement summary (separate source fields)', false),
  S200001: g('S-2', 'I', 'S-2 Part I'),
  S200002: g('S-2', 'II', 'S-2 Part II (outside HFSO grid)', false),
  S300001: g('S-3', 'I', 'S-3 Part I'),
  S300002: g('S-3', 'II', 'S-3 Part II (outside HFSO grid)', false),
  S300003: g('S-3', 'III', 'S-3 Part III (outside HFSO grid)', false),
  S300004: g('S-3', 'IV', 'S-3 Part IV (outside HFSO grid)', false),
  S300005: g('S-3', 'V', 'S-3 Part V (outside HFSO grid)', false),
  A000000: g('A', '0', 'Worksheet A'),
  A800000: g('A-8', '0', 'Worksheet A-8'),
  B000001: g('B', 'I', 'B Part I'),
  B000002: g('B', 'II', 'B Part II (outside HFSO grid)', false),
  B100000: g('B-1', '0', 'B-1 data'),
  'B10000*': g('B-1', '0', 'B-1 column headings (Type 2 only)', true, true),
  C000000: g('C', '0', 'Worksheet C'),
  D00A181: g('D', 'I', 'D Part I Medicare SNF'),
  D00A051: g('D', 'I', 'D Part I SNF Title V (program kept separate)', false),
  D00A191: g('D', 'I', 'D Part I SNF Title XIX (program kept separate)', false),
  D00B051: g('D', 'I', 'D Part I NF Title V (program kept separate)', false),
  D00B191: g('D', 'I', 'D Part I NF Title XIX (program kept separate)', false),
  D00I051: g('D', 'I', 'D Part I ICF/MR Title V (program kept separate)', false),
  D00I191: g('D', 'I', 'D Part I ICF/MR Title XIX (program kept separate)', false),
  E00A181: g('E', 'II', 'E source Part I Medicare SNF (explicit projection to HFSO E/II)'),
  E00A052: g('E', 'II', 'E source Part II SNF Title V (program kept separate)', false),
  E00A192: g('E', 'II', 'E source Part II SNF Title XIX (program kept separate)', false),
  E00B052: g('E', 'II', 'E source Part II NF Title V (program kept separate)', false),
  E00B192: g('E', 'II', 'E source Part II NF Title XIX (program kept separate)', false),
  E00I052: g('E', 'II', 'E source Part II ICF/MR Title V (program kept separate)', false),
  E00I192: g('E', 'II', 'E source Part II ICF/MR Title XIX (program kept separate)', false),
  G000000: g('G', '0', 'Worksheet G'),
  G200001: g('G-2', '0', 'G-2 Part I patient revenue'),
  G200002: g('G-2', '0', 'G-2 Part II expenses'),
  G300000: g('G-3', '0', 'Worksheet G-3'),
}

/** Standard sub-worksheets outside the HFSO grid, shared by both forms (kept for inspection; retained by the XML mapper). */
const SUB_WORKSHEETS: Table = {
  S100000: g('S-1', '0', 'S-1 (outside HFSO grid)', false),
  A700000: g('A-7', '0', 'A-7 capital (outside HFSO grid)', false),
  A700001: g('A-7', 'I', 'A-7 Part I capital (outside HFSO grid)', false),
  A700002: g('A-7', 'II', 'A-7 Part II capital (outside HFSO grid)', false),
  A700003: g('A-7', 'III', 'A-7 Part III capital (outside HFSO grid)', false),
  A810000: g('A-8-1', '0', 'A-8-1 related organizations (outside HFSO grid)', false),
  A820000: g('A-8-2', '0', 'A-8-2 provider-based physicians (outside HFSO grid)', false),
  B000000: g('B', 'I', 'B (part implied: Part I)'),
  B200000: g('B-2', '0', 'B-2 post step-down adjustments (outside HFSO grid)', false),
}

const HOSP_SUB: Table = {
  S100000: g('S-10', '0', 'S-10 uncompensated care (outside HFSO grid)', false),
  D100000: g('D-1', '0', 'D-1 (outside HFSO grid)', false),
  D300000: g('D-3', '0', 'D-3 (outside HFSO grid)', false),
  D400000: g('D-4', '0', 'D-4 (outside HFSO grid)', false),
  D10A181: g('D-1', 'I', 'D-1 Part I hospital Title XVIII (outside HFSO grid)', false),
  D10A182: g('D-1', 'II', 'D-1 Part II hospital Title XVIII (outside HFSO grid)', false),
  D10A183: g('D-1', 'III', 'D-1 Part III hospital Title XVIII (outside HFSO grid)', false),
  D10A184: g('D-1', 'IV', 'D-1 Part IV hospital Title XVIII (outside HFSO grid)', false),
  D30A180: g('D-3', '0', 'D-3 inpatient ancillary Title XVIII (outside HFSO grid)', false),
  D40A180: g('D-4', '0', 'D-4 organ acquisition (outside HFSO grid)', false),
  D00A181: g('D', 'I', 'D Part I capital apportionment (source coordinates differ from HFSO D/I)', false),
  D00A182: g('D', 'II', 'D Part II capital apportionment (outside HFSO grid)', false),
  E100000: g('E-1', 'I', 'E-1 interim payments'),
  E200000: g('E-2', '0', 'E-2 (outside HFSO grid)', false),
  E300000: g('E-3', '0', 'E-3 (outside HFSO grid)', false),
  E400000: g('E-4', '0', 'E-4 (outside HFSO grid)', false),
  E10A182: g('E-1', 'II', 'E-1 Part II HIT incentive (outside HFSO grid)', false),
  E20A180: g('E-2', '0', 'E-2 swing beds (outside HFSO grid)', false),
  E30A181: g('E-3', 'I', 'E-3 Part I (outside HFSO grid)', false),
  E30A182: g('E-3', 'II', 'E-3 Part II (outside HFSO grid)', false),
  E30A183: g('E-3', 'III', 'E-3 Part III (outside HFSO grid)', false),
  E30A184: g('E-3', 'IV', 'E-3 Part IV (outside HFSO grid)', false),
  E30A185: g('E-3', 'V', 'E-3 Part V (outside HFSO grid)', false),
  E40A180: g('E-4', '0', 'E-4 direct GME (outside HFSO grid)', false),
  G200001: g('G-2', '0', 'G-2 Part I patient revenues'),
  G200002: g('G-2', '0', 'G-2 Part II operating expenses'),
}

const SNF_SUB: Table = {
  E10A181: g('E-1', 'I', 'E-1 Part I interim payments (outside HFSO grid)', false),
  E20A180: g('E-2', '0', 'E-2 (outside HFSO grid)', false),
  E30A180: g('E-3', '0', 'E-3 (outside HFSO grid)', false),
}

for (const [code, t] of Object.entries({ ...SUB_WORKSHEETS, ...HOSP_SUB })) if (!(code in WKSHT_2552_10)) WKSHT_2552_10[code] = t
for (const [code, t] of Object.entries({ ...SUB_WORKSHEETS, ...SNF_SUB })) if (!(code in WKSHT_2540_10)) WKSHT_2540_10[code] = t

export const WKSHT_TABLES: Record<Form, Table> = { 'CMS-2552-10': WKSHT_2552_10, 'CMS-2540-10': WKSHT_2540_10 }

/** A-6 reclassification pattern A600?A0 with a two-character code at indicator positions 5–6 (e.g. 0A, AA, ZZ). */
export const A6_RE = /^A600([0-9A-Z][A-Z])0$/

export const WKSHT_CD_RE = /^[A-Z0-9*]{7}$/

/** Resolve a seven-character CMS worksheet indicator for the selected form. Unknown codes return null (explicit mapping required). */
export function lookupWkshtCd(form: Form, raw: string): WkshtTarget | null {
  const code = raw.trim().toUpperCase()
  if (code.length !== 7) return null
  const a6 = A6_RE.exec(code)
  if (a6) return { sheet: 'A-6', part: '0', inGrid: true, meaning: `A-6 reclassification code ${a6[1]}`, reclassCode: a6[1] }
  const hit = WKSHT_TABLES[form][code]
  return hit ? { ...hit } : null
}

// ------------------------------------------------------------------ seven-character pattern decoding

const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX']

/** CMS source worksheet identity encoded in a WKSHT_CD: sheet (A-8-1), part (0/I..IX/A/B) and component/program (000, A18…). */
export interface WkshtSource {
  sheet: string
  part: string
  program: string
}

/**
 * Pattern decoding of a seven-character indicator: position 1 worksheet letter, 2–3 worksheet number/sub-number
 * (`00` none, `20` → -2, `81` → -8-1), 4–6 component/program, 7 part (`0` none, `1`–`9` → I–IX, letters as-is).
 */
export function decodeWkshtCd(form: Form, raw: string): WkshtSource | null {
  const code = raw.trim().toUpperCase()
  if (A6_RE.test(code)) return { sheet: 'A-6', part: '0', program: code.slice(4, 6) }
  const m = /^([A-Z])([0-9])([0-9])([0-9A-Z]{3})([0-9A-Z*])$/.exec(code)
  if (!m) return null
  const [, letter, d1, d2, program, p] = m
  let sheet = letter + (d1 === '0' && d2 === '0' ? '' : d2 === '0' ? `-${d1}` : d1 === '0' ? `-${d2}` : `-${d1}-${d2}`)
  if (form === 'CMS-2552-10' && sheet === 'S-1') sheet = 'S-10'
  const part = p === '*' ? '0' : /[0-9]/.test(p) ? ROMAN[Number(p)] : p
  return { sheet, part, program }
}

/** Primary component/program codes (whole worksheet, or hospital/SNF Title XVIII). Others are kept separate. */
export const isPrimaryProgram = (program: string) => program === '000' || program === 'A18' || /^[0-9A-Z]{2}$/.test(program)

/** Encode a CMS source identity back to its canonical seven-character indicator (used to share ECR projection rules). */
export function encodeWkshtCd(src: { sheet: string; part: string; program?: string }): string | null {
  const m = /^([A-Z])(?:-([0-9]+))?(?:-([0-9]))?$/.exec(src.sheet)
  if (!m) return null
  if (src.sheet === 'A-6' && src.program && /^[0-9A-Z][A-Z]$/.test(src.program)) {
    return `A600${src.program}0`
  }
  const [, letter, n1 = '', n2 = ''] = m
  let digits: string
  if (!n1) digits = '00'
  else if (n1.length === 2 && !n2) digits = n1
  else if (n1.length === 1) digits = `${n1}${n2 || '0'}`
  else return null
  const ri = ROMAN.indexOf(src.part)
  const partChar = src.part === '0' ? '0' : ri > 0 ? String(ri) : /^[A-Z]$/.test(src.part) ? src.part : null
  if (partChar === null) return null
  const program = src.program ?? (letter === 'D' || letter === 'E' ? 'A18' : '000')
  return `${letter}${digits}${program}${partChar}`
}

/**
 * Table lookup with a pattern fallback for standard sub-worksheets (A-7, A-8-1, B-2, D-1, E-3…). Pattern hits are
 * in the HFSO grid only when they decode to a catalog sheet/part on the primary program; otherwise they stay
 * outside the grid (the XML mapper retains them under their source identity).
 */
export function resolveWkshtCd(form: Form, raw: string, catalogParts: (sheet: string) => string[]): (WkshtTarget & { src: WkshtSource }) | null {
  const code = raw.trim().toUpperCase()
  if (code.length !== 7) return null
  const src = decodeWkshtCd(form, code)
  const hit = lookupWkshtCd(form, code)
  if (hit && src) return { ...hit, src }
  if (!src || code.includes('*')) return null
  const parts = catalogParts(src.sheet)
  const inGrid = parts.includes(src.part) && isPrimaryProgram(src.program)
  return { sheet: src.sheet, part: src.part, inGrid, meaning: `${src.sheet}${src.part !== '0' ? ` Part ${src.part}` : ''}${src.program !== '000' ? ` (component ${src.program})` : ''} — decoded from pattern`, src }
}
