// Level I / Level II acceptance & readiness edits — docs/REGULATIONS_AND_UPDATES.md "Acceptance and readiness edits".
import { k } from './address'
import type { CalcResult } from './calc'
import { catalogFor, profileOf } from './catalog'
import { canonical, D, dec } from './decimal'
import { sha256Hex } from './mcax'
import { rowLines } from './report'
import { isIsoDate, type RulePack } from './rulepack'
import type { CostReport } from './types'

export type EditLevel = 'I' | 'II' | 'GATE'

export interface EditFinding {
  code: string
  level: EditLevel
  address: string
  values: Record<string, string | null>
  source: string
  message: string
  remediation: string
}

export const EDIT_CATALOG: { code: string; level: EditLevel; title: string; source: string; remediation: string }[] = [
  { code: '10200S', level: 'I', title: 'Hospital S-2/I L20 FYB must precede FYE', source: 'H20 Table 6', remediation: 'Correct dates from report period workpapers.' },
  { code: '10250S', level: 'I', title: 'Hospital S-2/I identification subset', source: 'H20 Table 6, S-2 instructions', remediation: 'Verify identifiers and classification.' },
  { code: 'HFSO-1000S', level: 'I', title: 'Certification confirmed on S/I L1 C1', source: 'PART413 §413.24, PRM2', remediation: 'Confirm authorized certification.' },
  { code: 'HFSO-1015S', level: 'I', title: 'Header ↔ S-2 identity and SNF period', source: 'PART413 §413.24, S11', remediation: 'Synchronize identity/date fields with source.' },
  { code: 'HFSO-1020S', level: 'II', title: 'Medicare + Medicaid days within total days', source: 'H20 S-3, S6 S-3', remediation: 'Reconcile covered/noncovered categories and source cutoffs.' },
  { code: 'HFSO-1050A', level: 'I', title: 'A-6 transfers valid and mapped', source: 'H20 §4016, S6 A-6', remediation: 'Repair both sides of the transfer.' },
  { code: 'HFSO-2010A', level: 'II', title: 'A-8 adjustment has supporting basis', source: 'H20 §4018, S6 A-8', remediation: 'Supply workpaper reference.' },
  { code: 'HFSO-1100B', level: 'I', title: 'Step-down statistics and conservation', source: 'H20 §4020, S6 B/B-1', remediation: 'Correct statistics or allocation order and recalculate.' },
  { code: 'HFSO-1200C', level: 'I', title: 'Gross charges support allocated cost', source: 'H20 §4023, S6 §4123', remediation: 'Reconcile gross charges and cost center mapping.' },
  { code: 'HFSO-2020C', level: 'II', title: 'CCR above 1', source: 'H20 §4023, S6 §4123', remediation: 'Confirm charge exclusions, crosswalk and denominator.' },
  { code: 'HFSO-1300E', level: 'I', title: 'Bad debt and IME denominators', source: 'PART413 §413.89, PPS §412.105', remediation: 'Verify recoveries and IME denominators.' },
  { code: 'HFSO-1310E', level: 'I', title: 'Required settlement inputs present and in domain', source: 'PPS, PRM2', remediation: 'Enter source values within supported domains.' },
  { code: 'HFSO-2050G', level: 'II', title: 'Balance sheet balances', source: 'H20 G instructions, S6 G', remediation: 'Reconcile assets, liabilities and fund balance.' },
  { code: 'HFSO-2100M', level: 'II', title: 'Medicaid UPL headroom and payer review', source: 'MD', remediation: 'Check state class aggregate support and identify reviewed payer methodology workpaper.' },
  { code: 'GATE-CH49', level: 'GATE', title: 'Chapter 49 SNF filing gate (CMS-2540-24)', source: 'S49, S11', remediation: 'Real SNF periods ending on or after 2025-09-30 must be filed on CMS-2540-24 through a verified adapter.' },
]

const meta = (code: string) => EDIT_CATALOG.find((e) => e.code === code)!

export const CH49_EFFECTIVE_FYE = '2025-09-30'

export function runEdits(report: CostReport, calc: CalcResult, pack: RulePack): EditFinding[] {
  const out: EditFinding[] = []
  const form = report.header.form
  const p = profileOf(form)
  const H = p.isHospital
  const raw = new Map<string, string | null>()
  for (const c of report.cells) raw.set(k(c.sheet, c.part, c.line, c.col), c.value)
  const val = (key: string) => (calc.derived.has(key) ? calc.derived.get(key) ?? null : raw.get(key) ?? null)
  const emit = (code: string, address: string, message: string, values: Record<string, string | null>) => {
    const m = meta(code)
    out.push({ code, level: m.level, address, values, source: m.source, message, remediation: m.remediation })
  }
  const S2 = (l: number, c: number) => k('S-2', 'I', l, c)
  const fyb = raw.get(S2(20, 1)) ?? null, fye = raw.get(S2(20, 2)) ?? null

  // Period
  const periodBad = !fyb || !fye || !isIsoDate(fyb) || !isIsoDate(fye) || fyb >= fye
  if (periodBad) {
    const msg = !fyb || !fye ? 'FYB/FYE missing' : !isIsoDate(fyb) || !isIsoDate(fye) ? 'FYB/FYE not valid dates' : `FYB ${fyb} is not before FYE ${fye}`
    if (H) emit('10200S', S2(20, 1), msg, { fyb, fye })
    else emit('HFSO-1015S', S2(20, 1), `SNF period: ${msg}`, { fyb, fye })
  }
  // Hospital identification subset
  if (H) {
    const name = raw.get(S2(3, 1)) ?? null
    if (!name || !name.trim()) emit('10250S', S2(3, 1), 'Provider name is blank', { name })
    const ccn = raw.get(S2(3, 2)) ?? null
    if (!ccn || !/^[0-9]{6}$/.test(ccn)) emit('10250S', S2(3, 2), 'CCN must be six digits', { ccn })
    const cbsa = raw.get(S2(3, 3)) ?? null
    if (!cbsa || !/^[A-Za-z0-9]{5}$/.test(cbsa)) emit('10250S', S2(3, 3), 'CBSA missing or not five alphanumeric characters', { cbsa })
    const type = (raw.get(S2(3, 4)) ?? '').trim()
    const rehOk = pack.flags.allowReh && !!pack.contexts.rehFybFrom && !!fyb && fyb >= pack.contexts.rehFybFrom
    if (type !== '1' && !(type === '12' && rehOk))
      emit('10250S', S2(3, 4), type === '12' ? `Provider type 12 (REH) not allowed by pack ${pack.id} for FYB ${fyb ?? '—'}` : `Provider type "${type}" absent or unsupported (1 acute; 12 REH with matching pack)`, { type, pack: pack.id })
    const cert = raw.get(S2(3, 5)) ?? null
    if (!cert || !isIsoDate(cert)) emit('10250S', S2(3, 5), 'Certification date invalid', { certificationDate: cert })
    const pay = (raw.get(S2(3, 7)) ?? '').trim()
    if (!['P', 'T', 'O', 'N'].includes(pay)) emit('10250S', S2(3, 7), `Payment code "${pay}" outside P/T/O/N`, { payment: pay })
  }
  // Certification
  const cert = raw.get(k('S', 'I', 1, 1)) ?? null
  if (cert !== 'true') emit('HFSO-1000S', k('S', 'I', 1, 1), cert === null ? 'Certification missing' : 'Certification not confirmed', { certified: cert })
  // Header ↔ S-2 projection
  const h = report.header
  const pairs: [string, string, string | null][] = [
    ['providerName', S2(3, 1), h.providerName], ['ccn', S2(3, 2), h.ccn], ['fyb', S2(20, 1), h.fyb], ['fye', S2(20, 2), h.fye],
  ]
  for (const [field, key, hv] of pairs) {
    const sv = raw.get(key) ?? null
    if (sv !== hv) emit('HFSO-1015S', key, `Header ${field} "${hv}" differs from S-2 "${sv ?? ''}"`, { header: hv, s2: sv })
  }
  // S-3 days
  const s3 = (c: number) => dec(raw.get(k('S-3', 'I', 1, c)) ?? null)
  const total = s3(2), mcr = s3(3), mcd = s3(4)
  if (total && mcr && mcd && mcr.plus(mcd).gt(total))
    emit('HFSO-1020S', k('S-3', 'I', 1, 3), `Medicare ${canonical(mcr)} + Medicaid ${canonical(mcd)} days exceed total ${canonical(total)}`, { medicare: canonical(mcr), medicaid: canonical(mcd), total: canonical(total) })
  // A-6 / A-8
  for (const s of calc.structural.filter((x) => x.code === 'A6_INVALID' || x.code === 'A8_ORPHAN')) emit('HFSO-1050A', s.address, s.message, s.values)
  for (const ln of rowLines(report, 'A-8', '0')) {
    const amt = dec(raw.get(k('A-8', '0', ln, 2)) ?? null)
    const basis = raw.get(k('A-8', '0', ln, 3)) ?? null
    if (amt && !amt.isZero() && (!basis || !basis.trim()))
      emit('HFSO-2010A', k('A-8', '0', ln, 3), `A-8 line ${Number(ln)} adjustment ${canonical(amt)} has no supporting basis`, { amount: canonical(amt), basis })
  }
  // B
  for (const s of calc.structural.filter((x) => x.code.startsWith('B_'))) emit('HFSO-1100B', s.address, s.message, s.values)
  const bBlocked = calc.structural.some((x) => x.code === 'B_NEG_STAT' || x.code === 'B_UNRESOLVED')
  // C
  const anc = p.ancillaryLine
  const cKey = (c: number) => k('C', p.cPart, anc, c)
  if (!bBlocked) {
    const charges = dec(raw.get(cKey(2)) ?? null)
    const c1 = dec(val(cKey(1)))
    const dCharges = dec(raw.get(k('D', 'I', anc, 1)) ?? null)
    const mcdCharges = dec(raw.get(k('MEDICAID', 'STATE', 3, 1)) ?? null)
    if (charges && charges.isNegative()) emit('HFSO-1200C', cKey(2), 'Gross charges are negative', { charges: canonical(charges) })
    else if (charges && charges.isZero()) {
      const pos = [['allocated cost', c1], ['Medicare ancillary charges', dCharges], ['Medicaid ancillary charges', mcdCharges]].filter(([, v]) => v && (v as InstanceType<typeof D>).gt(0))
      if (pos.length) emit('HFSO-1200C', cKey(2), `Gross charges zero with positive ${pos.map(([n]) => n).join(', ')}`, Object.fromEntries(pos.map(([n, v]) => [n as string, canonical(v as InstanceType<typeof D>)])))
    }
    const ccr = dec(val(cKey(3)))
    if (ccr && ccr.gt(1)) emit('HFSO-2020C', cKey(3), `CCR ${canonical(ccr)} exceeds 1`, { ccr: canonical(ccr) })
  }
  // E
  const E = (l: number) => k('E', p.ePart, l, 1)
  const e2 = dec(raw.get(E(2)) ?? null)
  if (e2 && e2.isNegative()) emit('HFSO-1300E', E(2), 'Eligible net bad debt is negative', { badDebt: canonical(e2) })
  if (H) {
    const fte = dec(raw.get(E(10)) ?? null), beds = dec(raw.get(E(11)) ?? null)
    if (fte && fte.gt(0) && (!beds || beds.lte(0))) emit('HFSO-1300E', E(11), 'Resident FTEs positive with nonpositive available beds', { fte: canonical(fte), beds: beds ? canonical(beds) : null })
  }
  // Required inputs & domains — report first invalid address only.
  const invalid: { key: string; why: string; value: string | null }[] = []
  for (const def of catalogFor(form).cells.values()) {
    if (!def.required || def.role !== 'input') continue
    const v = raw.get(def.key) ?? null
    if (v === null || v === '') invalid.push({ key: def.key, why: `${def.label} missing`, value: v })
    else if (def.kind === 'decimal' && !dec(v)) invalid.push({ key: def.key, why: `${def.label} not numeric`, value: v })
  }
  if (H) {
    for (const l of [4, 7, 17]) {
      const v = dec(raw.get(E(l)) ?? null)
      if (v && (v.lt(0) || v.gt(1))) invalid.push({ key: E(l), why: `E${l} outside [0,1]`, value: canonical(v) })
    }
    const e5 = dec(raw.get(E(5)) ?? null)
    if (e5 && (e5.lt(0) || (total && e5.gt(total)))) invalid.push({ key: E(5), why: 'E5 outside [0, total days]', value: canonical(e5) })
    const fte = dec(raw.get(E(10)) ?? null)
    if (fte && fte.isNegative()) invalid.push({ key: E(10), why: 'Resident FTE negative', value: canonical(fte) })
  }
  if (invalid.length) {
    invalid.sort((a, b) => (a.key < b.key ? -1 : 1))
    const f = invalid[0]
    emit('HFSO-1310E', f.key, invalid.length > 1 ? `${f.why} (+${invalid.length - 1} more unresolved input${invalid.length > 2 ? 's' : ''})` : f.why, { value: f.value, unresolved: String(invalid.length) })
  }
  // G
  const g4 = dec(val(k('G', '0', 4, 1)))
  if (g4 && g4.abs().gt(1)) emit('HFSO-2050G', k('G', '0', 3, 1), `Balance difference ${canonical(g4)} exceeds 1.00`, { difference: canonical(g4) })
  // Medicaid
  const M = (l: number) => k('MEDICAID', 'STATE', l, 1)
  const m8 = dec(raw.get(M(8)) ?? null), m10 = dec(val(M(10)))
  if (m8 && m10 && m8.gt(m10)) emit('HFSO-2100M', M(8), `Proposed supplemental ${canonical(m8)} exceeds UPL headroom ${canonical(m10)}`, { proposal: canonical(m8), headroom: canonical(m10) })
  if (H && pack.flags.reviewDshPrimaryPayer) {
    const src = raw.get(M(13)) ?? null
    if (!src || !src.trim()) emit('HFSO-2100M', M(13), `Pack ${pack.id} requires DSH payer-cohort review: source label missing`, { source: src, pack: pack.id })
  }
  // Chapter 49 SNF filing gate — independent of the selected pack.
  if (!H && h.fye >= CH49_EFFECTIVE_FYE)
    emit('GATE-CH49', S2(20, 2), `FYE ${h.fye} is on/after ${CH49_EFFECTIVE_FYE}: real filing requires CMS-2540-24 (Chapter 49). CMS-2540-10 is retained here as a historical Chapter 41 demonstration; filing package unavailable.`, { fye: h.fye, form: h.form })
  return out
}

function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o).sort().map((x) => `${JSON.stringify(x)}:${canonicalJson(o[x])}`).join(',')}}`
  }
  return JSON.stringify(v)
}

/** Hash binding a Level II acknowledgment to pack, code, address and offending values. */
export function ackHash(packId: string, f: Pick<EditFinding, 'code' | 'address' | 'values'>): string {
  return sha256Hex(`${packId}|${f.code}|${f.address}|${canonicalJson(f.values)}`)
}

export interface Ack {
  hash: string
  reason: string
  at: string
}

export function isAcknowledged(acks: Record<string, Ack>, packId: string, f: EditFinding): boolean {
  return f.level === 'II' && !!acks[ackHash(packId, f)]
}

/** Drop acknowledgments that no longer bind a current finding (stale after recalculation). */
export function pruneAcks(acks: Record<string, Ack>, packId: string, findings: EditFinding[]): Record<string, Ack> {
  const live = new Set(findings.filter((f) => f.level === 'II').map((f) => ackHash(packId, f)))
  return Object.fromEntries(Object.entries(acks).filter(([h]) => live.has(h)))
}

export function editsToCsv(findings: EditFinding[]): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const rows = [['code', 'level', 'address', 'message', 'values', 'source', 'remediation']]
  for (const f of findings) rows.push([f.code, f.level, f.address, f.message, JSON.stringify(f.values), f.source, f.remediation])
  return rows.map((r) => r.map(esc).join(',')).join('\n') + '\n'
}

export function summarizeBySheet(findings: EditFinding[]): Map<string, { I: number; II: number }> {
  const m = new Map<string, { I: number; II: number }>()
  for (const f of findings) {
    if (f.level === 'GATE') continue
    const [sheet, part] = f.address.split('/')
    const key = `${sheet}/${part}`
    const cur = m.get(key) ?? { I: 0, II: 0 }
    cur[f.level]++
    m.set(key, cur)
  }
  return m
}
