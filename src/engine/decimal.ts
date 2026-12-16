import Decimal from 'decimal.js'

// Rounding half away from zero (decimal.js ROUND_HALF_UP rounds ties away from zero).
// High working precision so ratio products keep full precision until posting.
export const D = Decimal.clone({ precision: 50, rounding: Decimal.ROUND_HALF_UP, toExpNeg: -40, toExpPos: 60 })
export type Dec = InstanceType<typeof D>

const DECIMAL_RE = /^-?(0|[1-9][0-9]{0,17})(\.[0-9]{1,8})?$/

/** Lexical check for the workstation decimal type: signed plain decimal, ≤18 integer and ≤8 fraction digits. */
export function isDecimalLexical(s: string): boolean {
  return DECIMAL_RE.test(s)
}

/** Lenient user-input parse (allows grouping commas, leading +, surrounding spaces). Returns canonical or null. */
export function parseUserDecimal(raw: string): string | null {
  let s = raw.trim().replace(/,/g, '')
  if (s.startsWith('+')) s = s.slice(1)
  if (s.startsWith('(') && s.endsWith(')')) s = '-' + s.slice(1, -1)
  if (!/^-?[0-9]*\.?[0-9]+$|^-?[0-9]+\.?$/.test(s)) return null
  try {
    const d = new D(s)
    if (!d.isFinite()) return null
    const out = canonical(d)
    return isDecimalLexical(out) ? out : null
  } catch {
    return null
  }
}

/** Canonical decimal string: plain notation, no trailing fractional zeros, no negative zero. */
export function canonical(d: Dec): string {
  if (d.isZero()) return '0'
  let s = d.toFixed()
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '')
  return s
}

/** Normalize a lexical decimal string for comparisons. */
export function normalizeDecimal(s: string): string {
  return canonical(new D(s))
}

export function dec(s: string | null | undefined): Dec | null {
  if (s === null || s === undefined || s === '') return null
  try {
    const d = new D(s)
    return d.isFinite() ? d : null
  } catch {
    return null
  }
}

export const ZERO = new D(0)
export const round2 = (d: Dec): Dec => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
export const round6 = (d: Dec): Dec => d.toDecimalPlaces(6, Decimal.ROUND_HALF_UP)

export function sum(values: Dec[]): Dec {
  return values.reduce((a, b) => a.plus(b), ZERO)
}

export function fmtMoney(v: string | null | undefined, places = 2): string {
  if (v === null || v === undefined || v === '') return ''
  const d = dec(v)
  if (!d) return v
  const neg = d.isNegative() && !d.isZero()
  const fixed = d.abs().toFixed(places)
  const [i, f] = fixed.split('.')
  const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const body = f ? `${grouped}.${f}` : grouped
  return neg ? `(${body})` : body
}

export function fmtSigned(v: string | null | undefined, places = 2): string {
  if (v === null || v === undefined) return '—'
  const d = dec(v)
  if (!d) return v
  const s = fmtMoney(d.abs().toFixed(), places)
  if (d.isZero()) return s
  return d.isNegative() ? `−${s}` : `+${s}`
}

export function fmtNumber(v: string | null | undefined): string {
  if (v === null || v === undefined || v === '') return ''
  const d = dec(v)
  if (!d) return v
  const [i, f] = canonical(d).replace('-', '').split('.')
  const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return (d.isNegative() ? '-' : '') + (f ? `${grouped}.${f}` : grouped)
}
