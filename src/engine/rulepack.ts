// Rule pack contract & validation — official CMS fiscal-year regulations (FY 2025 – FY 2027).
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { APPROVED_SOURCE_IDS } from '../data/library'
import fy2025 from '../data/regulations/FY2025.json'
import fy2026 from '../data/regulations/FY2026.json'
import fy2027 from '../data/regulations/FY2027.json'
import { D, isDecimalLexical } from './decimal'

export const RATE_KEYS = [
  'badDebtRate', 'traditionalDshShare', 'ucPool', 'ucFactor2', 'imeMultiplier', 'sequestrationRate',
  'snfPpsUpdateFactor', 'snfLaborShare', 'snfWageIndex', 'fmap', 'uplCapFactor',
] as const
export type RateKey = (typeof RATE_KEYS)[number]

export const RATE_LABELS: Record<RateKey, string> = {
  badDebtRate: 'Bad debt reimbursement rate (42 CFR §413.89)',
  traditionalDshShare: 'Traditional DSH share (42 CFR §412.106)',
  ucPool: 'UC Factor 1 pool (75% est. DSH)',
  ucFactor2: 'UC Factor 2 (uninsured adjustment)',
  imeMultiplier: 'Operating IME multiplier (42 CFR §412.105)',
  sequestrationRate: 'Medicare sequestration rate (2 USC §901a)',
  snfPpsUpdateFactor: 'SNF PPS net market basket update',
  snfLaborShare: 'SNF labor-related share',
  snfWageIndex: 'SNF wage index (1.0 = national neutral)',
  fmap: 'FMAP federal share floor (42 USC §1396d(b))',
  uplCapFactor: 'Medicaid UPL cap factor (42 CFR §447.272)',
}

const FRACTIONS: RateKey[] = ['badDebtRate', 'traditionalDshShare', 'ucFactor2', 'sequestrationRate', 'snfLaborShare', 'fmap']
const MULTIPLIERS: RateKey[] = ['imeMultiplier', 'snfPpsUpdateFactor', 'snfWageIndex', 'uplCapFactor']
const MONEY: RateKey[] = ['ucPool']

export const FORMULA_TARGETS = ['IDENTITY', 'UC', 'SNF_SENSITIVITY', 'DSH_EVIDENCE'] as const
export type FormulaTarget = (typeof FORMULA_TARGETS)[number]

export const TARGET_SHEETS: Record<FormulaTarget, string[]> = {
  IDENTITY: ['S-2', 'E'],
  UC: ['E', 'S'],
  SNF_SENSITIVITY: ['E'],
  DSH_EVIDENCE: ['MEDICAID'],
}

export interface RulePack {
  schemaVersion: 1
  id: string
  title: string
  published: string
  mode: 'cms-regulation'
  supersedes: string | null
  contexts: { paymentDate: { from: string; to: string }; rehFybFrom: string | null; state: string }
  rates: Record<RateKey, string>
  flags: { allowReh: boolean; reviewDshPrimaryPayer: boolean }
  formulaChanges: { target: FormulaTarget; summary: string; sources: string[] }[]
  changelog: string[]
  sources: string[]
}

export const BUNDLED_PACKS: RulePack[] = [fy2025, fy2026, fy2027] as RulePack[]
export const DEFAULT_PACK_ID = 'FY2025'

const LEGACY_PACK_ALIASES: Record<string, string> = {
  'v2025.1': 'FY2025',
  'v2025.2': 'FY2025',
  'v2026.1': 'FY2026',
  'v2027.1': 'FY2027',
}

export function isIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`
  }
  return JSON.stringify(v)
}

export function packDigest(p: unknown): string {
  return bytesToHex(sha256(new TextEncoder().encode(canonicalJson(p))))
}

function exactKeys(o: unknown, keys: string[], path: string, errors: string[]): o is Record<string, unknown> {
  if (!o || typeof o !== 'object' || Array.isArray(o)) {
    errors.push(`${path}: expected object`)
    return false
  }
  const got = Object.keys(o)
  for (const k of keys) if (!got.includes(k)) errors.push(`${path}: missing key "${k}"`)
  for (const k of got) if (!keys.includes(k)) errors.push(`${path}: unknown key "${k}"`)
  return true
}

/** Validate one pack. Never evaluates expressions; all logic is implementation-owned. */
export function validatePack(raw: unknown): { ok: boolean; errors: string[]; pack?: RulePack } {
  const errors: string[] = []
  if (!exactKeys(raw, ['schemaVersion', 'id', 'title', 'published', 'mode', 'supersedes', 'contexts', 'rates', 'flags', 'formulaChanges', 'changelog', 'sources'], 'pack', errors))
    return { ok: false, errors }
  const p = raw as Record<string, unknown>
  if (p.schemaVersion !== 1) errors.push('schemaVersion must be 1')
  if (typeof p.id !== 'string' || !p.id.trim()) errors.push('id must be a nonempty string')
  if (typeof p.title !== 'string' || !p.title.trim()) errors.push('title must be a nonempty string')
  if (!isIsoDate(p.published)) errors.push('published must be an ISO calendar date')
  if (p.mode !== 'cms-regulation') errors.push('mode must be "cms-regulation"')
  if (p.supersedes !== null && (typeof p.supersedes !== 'string' || !p.supersedes)) errors.push('supersedes must be null or a pack id')
  if (exactKeys(p.contexts, ['paymentDate', 'rehFybFrom', 'state'], 'contexts', errors)) {
    const c = p.contexts as Record<string, unknown>
    if (exactKeys(c.paymentDate, ['from', 'to'], 'contexts.paymentDate', errors)) {
      const pd = c.paymentDate as Record<string, unknown>
      if (!isIsoDate(pd.from) || !isIsoDate(pd.to)) errors.push('contexts.paymentDate bounds must be ISO dates')
      else if (pd.from > pd.to) errors.push('contexts.paymentDate.from must not be after to')
    }
    if (c.rehFybFrom !== null && !isIsoDate(c.rehFybFrom)) errors.push('contexts.rehFybFrom must be null or an ISO date')
    if (typeof c.state !== 'string' || !/^[A-Z]{2}$/.test(c.state)) errors.push(`contexts.state "${String(c.state)}" must be a two-letter state code or "US"`)
  }
  if (exactKeys(p.rates, [...RATE_KEYS], 'rates', errors)) {
    const r = p.rates as Record<string, unknown>
    for (const key of RATE_KEYS) {
      const v = r[key]
      if (typeof v !== 'string' || !isDecimalLexical(v)) {
        errors.push(`rates.${key} must be a plain decimal string`)
        continue
      }
      const d = new D(v)
      if (FRACTIONS.includes(key) && (d.lt(0) || d.gt(1))) errors.push(`rates.${key} must be a fraction in [0,1]`)
      if (MULTIPLIERS.includes(key) && d.lte(0)) errors.push(`rates.${key} must be positive`)
      if (MONEY.includes(key) && d.lt(0)) errors.push(`rates.${key} must be nonnegative`)
    }
  }
  if (exactKeys(p.flags, ['allowReh', 'reviewDshPrimaryPayer'], 'flags', errors)) {
    const f = p.flags as Record<string, unknown>
    for (const k of ['allowReh', 'reviewDshPrimaryPayer']) if (typeof f[k] !== 'boolean') errors.push(`flags.${k} must be boolean`)
  }
  if (!Array.isArray(p.formulaChanges)) errors.push('formulaChanges must be an array')
  else
    p.formulaChanges.forEach((fc, i) => {
      if (!exactKeys(fc, ['target', 'summary', 'sources'], `formulaChanges[${i}]`, errors)) return
      const f = fc as Record<string, unknown>
      if (!FORMULA_TARGETS.includes(f.target as FormulaTarget)) errors.push(`formulaChanges[${i}].target "${String(f.target)}" is not a supported target`)
      if (typeof f.summary !== 'string' || !f.summary) errors.push(`formulaChanges[${i}].summary must be nonempty`)
      if (!Array.isArray(f.sources) || f.sources.some((s) => !APPROVED_SOURCE_IDS.has(s as string)))
        errors.push(`formulaChanges[${i}].sources must list approved source IDs`)
    })
  if (!Array.isArray(p.changelog) || p.changelog.some((s) => typeof s !== 'string')) errors.push('changelog must be an array of strings')
  if (!Array.isArray(p.sources)) errors.push('sources must be an array')
  else for (const s of p.sources) if (!APPROVED_SOURCE_IDS.has(s as string)) errors.push(`source "${String(s)}" is not an approved source ID`)
  return errors.length ? { ok: false, errors } : { ok: true, errors, pack: raw as unknown as RulePack }
}

/** Validate a set (bundled + custom): distinct IDs, or same-ID content equal by digest. */
export function validatePackSet(packs: unknown[]): { ok: boolean; errors: string[]; packs: RulePack[] } {
  const errors: string[] = []
  const out: RulePack[] = []
  const seen = new Map<string, string>()
  packs.forEach((raw, i) => {
    const v = validatePack(raw)
    if (!v.ok || !v.pack) {
      errors.push(...v.errors.map((e) => `[${i}] ${e}`))
      return
    }
    const dg = packDigest(v.pack)
    const prev = seen.get(v.pack.id)
    if (prev !== undefined) {
      if (prev !== dg) errors.push(`[${i}] pack id "${v.pack.id}" already exists with different content (digest mismatch)`)
      return
    }
    seen.set(v.pack.id, dg)
    out.push(v.pack)
  })
  return { ok: errors.length === 0, errors, packs: out }
}

export function findPack(packs: RulePack[], id: string): RulePack | undefined {
  const mapped = LEGACY_PACK_ALIASES[id] ?? id
  return packs.find((p) => p.id === id) ?? packs.find((p) => p.id === mapped)
}

/** Pick the fiscal-year pack covering a report's midpoint (or FYE), falling back to FY2025. */
export function packForPeriod(packs: RulePack[], fyb: string, fye: string): RulePack {
  const target = isIsoDate(fyb) && isIsoDate(fye) ? fyb : fye
  return latestForScenario(packs, target) ?? latestForScenario(packs, fye) ?? findPack(packs, DEFAULT_PACK_ID) ?? packs[0]
}

/** Packs whose payment-date scenario contains the chosen date (inclusive). */
export function packsForScenario(packs: RulePack[], paymentDate: string): RulePack[] {
  return packs.filter((p) => p.contexts.paymentDate.from <= paymentDate && paymentDate <= p.contexts.paymentDate.to)
}

/** Latest-published pack applicable to the scenario date. */
export function latestForScenario(packs: RulePack[], paymentDate: string): RulePack | undefined {
  return packsForScenario(packs, paymentDate).sort((a, b) => (a.published < b.published ? 1 : -1))[0]
}

export function latestPack(packs: RulePack[]): RulePack {
  return [...packs].sort((a, b) => (a.published < b.published ? 1 : a.published > b.published ? -1 : 0))[0]
}

export interface PackDiff {
  rates: { key: RateKey; label: string; from: string; to: string; changed: boolean }[]
  flags: { key: string; from: boolean; to: boolean; changed: boolean }[]
  formulaChanges: RulePack['formulaChanges']
  addedSources: string[]
  removedSources: string[]
  contexts: { field: string; from: string; to: string; changed: boolean }[]
}

export function diffPacks(a: RulePack, b: RulePack): PackDiff {
  return {
    rates: RATE_KEYS.map((key) => ({
      key, label: RATE_LABELS[key], from: a.rates[key], to: b.rates[key], changed: !new D(a.rates[key]).eq(b.rates[key]),
    })),
    flags: (['allowReh', 'reviewDshPrimaryPayer'] as const).map((key) => ({
      key, from: a.flags[key], to: b.flags[key], changed: a.flags[key] !== b.flags[key],
    })),
    formulaChanges: b.formulaChanges,
    addedSources: b.sources.filter((s) => !a.sources.includes(s)),
    removedSources: a.sources.filter((s) => !b.sources.includes(s)),
    contexts: [
      { field: 'Payment-date scenario', from: `${a.contexts.paymentDate.from} → ${a.contexts.paymentDate.to}`, to: `${b.contexts.paymentDate.from} → ${b.contexts.paymentDate.to}` },
      { field: 'REH FYB from', from: a.contexts.rehFybFrom ?? '—', to: b.contexts.rehFybFrom ?? '—' },
      { field: 'Scope / state', from: a.contexts.state, to: b.contexts.state },
    ].map((c) => ({ ...c, changed: c.from !== c.to })),
  }
}
