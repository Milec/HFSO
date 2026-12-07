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
