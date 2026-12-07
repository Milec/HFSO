import type { Address } from './types'

export const SHEET_RE = /^[A-Z][A-Z0-9-]*$/
export const PART_RE = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/
export const COLUMN_RE = /^(?:[0-9]{3}|[0-9]{2}[A-Z])\.[0-9]{2}$/
export const LINECOL_RE = /^[0-9]{3}\.[0-9]{2}$/

/** "5" → "005.00", "20.1" → "020.10". Short notation per the feature spec. */
export function pad(n: number | string): string {
  const s = String(n)
  if (LINECOL_RE.test(s)) return s
  const [i, f = ''] = s.split('.')
  const base = /^\d{1,2}[A-Z]$/i.test(i) ? i.toUpperCase() : i
  return `${base.padStart(3, '0')}.${(f + '00').slice(0, 2)}`
}

export function addr(sheet: string, part: string, line: number | string, col: number | string): Address {
  return { sheet, part, line: pad(line), col: pad(col) }
}

export function keyOf(a: Address): string {
  return `${a.sheet}/${a.part}/${a.line}/${a.col}`
}

export function k(sheet: string, part: string, line: number | string, col: number | string): string {
  return keyOf(addr(sheet, part, line, col))
}

export function parseKey(key: string): Address {
  const [sheet, part, line, col] = key.split('/')
  return { sheet, part, line, col }
}

export function isValidAddress(a: Address): boolean {
  return SHEET_RE.test(a.sheet) && PART_RE.test(a.part) && LINECOL_RE.test(a.line) && COLUMN_RE.test(a.col)
}

/** Stable ordering: sheet, part, line, col (lexical on padded strings is numeric). */
export function compareAddress(a: Address, b: Address): number {
  return keyOf(a) < keyOf(b) ? -1 : keyOf(a) > keyOf(b) ? 1 : 0
}

/** Short display: "E/A L15 C1". */
export function shortAddress(key: string): string {
  const a = parseKey(key)
  const n = (s: string) => Number.isNaN(Number(s)) ? s.replace(/^0+|\.00$/g, '') : String(Number(s))
  return `${a.sheet}/${a.part} L${n(a.line)} C${n(a.col)}`
}
