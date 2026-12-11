// Level I / Level II acceptance & readiness edits — docs/REGULATIONS_AND_UPDATES.md "Acceptance and readiness edits".
import { k } from './address'
import type { CalcResult } from './calc'
import { catalogFor, profileOf } from './catalog'
import { cmsView, lineRef, type CmsView } from './cmsView'
import { canonical, D, dec, type Dec } from './decimal'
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
  { code: 'HFSO-1050A', level: 'I', title: 'A-6 / A-8 transfers valid and reference reported Worksheet A lines', source: 'H20 §4016, §4018, S6 A-6', remediation: 'Repair both sides of the transfer and point each reference at a cost center reported on Worksheet A.' },
  { code: 'HFSO-1060A', level: 'I', title: 'A-6 line 500 and A-8 line 50 totals agree with detail lines', source: 'H20 §4016, §4018', remediation: 'Recompute the printed totals from the detail lines.' },
  { code: 'HFSO-2010A', level: 'II', title: 'A-8 adjustment has basis code and Worksheet A / A-7 reference', source: 'H20 §4018, S6 A-8', remediation: 'Enter basis A (cost) or B (amount) and the Worksheet A line or A-7 reference from the workpaper.' },
  { code: '10025S', level: 'I', title: 'S-2/I L3–19 C3 CBSA five alphanumeric characters', source: 'H20 Table 6', remediation: 'Use the correct CBSA entry from the applicable geographic tables.' },
  { code: '10050S', level: 'I', title: 'S-2/I L20 C1 FYB on or after 2010-05-01', source: 'H20 Table 6', remediation: 'Correct FYB or use the appropriate earlier form.' },
  { code: '10100S', level: 'I', title: 'S-2/I L21 C1 type of control 1–13', source: 'H20 Table 6', remediation: 'Select the documented legal ownership and control class.' },
  { code: '10300S', level: 'I', title: 'PPS hospital reports S-3/II wage data', source: 'H20 Table 6', remediation: 'Reconcile wage schedule totals and confirm PPS classification.' },
  { code: '10000A', level: 'I', title: 'Worksheet A L200 C1 or C2 positive', source: 'H20 Table 6', remediation: 'Verify GL expense mapping and A totals.' },
  { code: '10200A', level: 'I', title: 'A-6 increases equal decreases', source: 'H20 Table 6', remediation: 'Pair transfers and reconcile both sides to the signed workpaper.' },
  { code: '10425A', level: 'I', title: 'A-8 L1, 2, 26, 27 capital adjustments complete', source: 'H20 Table 6', remediation: 'Supply the missing adjustment fields from the workpaper.' },
  { code: '10050B', level: 'I', title: 'B/I L202 C26 positive', source: 'H20 Table 6', remediation: 'Verify allowable expenses and step-down totals.' },
  { code: '10100B', level: 'I', title: 'B-1 allocated pool has a positive total statistic', source: 'H20 Table 6', remediation: 'Enter the supported basis for that pool and rerun cost allocation.' },
  { code: '10000C', level: 'I', title: 'No negative C/I amounts', source: 'H20 Table 6', remediation: 'Reconcile cost transfers, charges and applicable exclusions.' },
  { code: 'HFSO-1100B', level: 'I', title: 'Step-down statistics and conservation', source: 'H20 §4020, S6 B/B-1', remediation: 'Correct statistics or allocation order and recalculate.' },
  { code: 'HFSO-1200C', level: 'I', title: 'Gross charges support allocated cost', source: 'H20 §4023, S6 §4123', remediation: 'Reconcile gross charges and cost center mapping.' },
  { code: 'HFSO-2020C', level: 'II', title: 'CCR above 1', source: 'H20 §4023, S6 §4123', remediation: 'Confirm charge exclusions, crosswalk and denominator.' },
  { code: 'HFSO-1300E', level: 'I', title: 'Bad debt and IME denominators', source: 'PART413 §413.89, PPS §412.105', remediation: 'Verify recoveries and IME denominators.' },
  { code: 'HFSO-1310E', level: 'I', title: 'Required settlement inputs present and in domain', source: 'PPS, PRM2', remediation: 'Enter source values within supported domains.' },
  { code: 'HFSO-2310E', level: 'II', title: 'Settlement model inputs not supplied by the filing', source: 'PPS, PRM2', remediation: 'Blank CMS fields mean zero or not applicable. Enter the HFSO settlement inputs from workpapers to project a settlement.' },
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
  const cms = cmsView(report)
  // An abbreviated filing (no or low Medicare utilization without worksheet data) is outside the financial checks.
  const util = cms.get('S', 'I', '004.00', '001.00')
  const abbreviated = cms.present && (util === 'N' || util === 'L') && !cms.cells('A', '0').some(([, col]) => col !== '000.00')
  const fyb = raw.get(S2(20, 1)) ?? null, fye = raw.get(S2(20, 2)) ?? null

  // Period
  const periodBad = !fyb || !fye || !isIsoDate(fyb) || !isIsoDate(fye) || fyb >= fye
  if (periodBad) {
    const msg = !fyb || !fye ? 'FYB/FYE missing' : !isIsoDate(fyb) || !isIsoDate(fye) ? 'FYB/FYE not valid dates' : `FYB ${fyb} is not before FYE ${fye}`
    if (H) emit('10200S', S2(20, 1), msg, { fyb, fye })
    else emit('HFSO-1015S', S2(20, 1), `SNF period: ${msg}`, { fyb, fye })
  }
  if (H && fyb && isIsoDate(fyb) && fyb < '2010-05-01') emit('10050S', S2(20, 1), `FYB ${fyb} predates 2010-05-01 (CMS-2552-10 effective date)`, { fyb })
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
    const validType = cms.present ? /^(?:[1-7]|9|1[0-2])$/.test(type) : type === '1' || (type === '12' && rehOk)
    if (!validType)
      emit('10250S', S2(3, 4), cms.present ? `Provider type "${type}" is missing or outside CMS Table 3B` : type === '12' ? `Provider type 12 (REH) not allowed by pack ${pack.id} for FYB ${fyb ?? '—'}` : `Provider type "${type}" absent or unsupported (1 acute; 12 REH with matching pack)`, { type, pack: pack.id })
    const cert = raw.get(S2(3, 5)) ?? null
    if (!cert || !isIsoDate(cert)) emit('10250S', S2(3, 5), 'Certification date invalid', { certificationDate: cert })
    const pay = (raw.get(S2(3, 7)) ?? '').trim()
    if (!['P', 'T', 'O', 'N'].includes(pay)) emit('10250S', S2(3, 7), `Payment code "${pay}" outside P/T/O/N`, { payment: pay })
  }
  // Certification
  const cert = raw.get(k('S', 'I', 1, 1)) ?? null
  if (cert !== 'true') {
    const received = cms.get('S', 'I', '006.00', '002.00')
    const why = cert === null ? 'Certification missing' : 'Certification not confirmed'
    emit('HFSO-1000S', k('S', 'I', 1, 1), cms.present
      ? `${why}: the signed certification travels outside the ECR/HCRIS record${received ? ` (MAC received this filing ${received})` : ''}. Confirm before re-filing.`
      : why, { certified: cert })
  }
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
  if (H && cms.present && !abbreviated) cmsWorksheetAEdits(cms, emit)
  else for (const ln of rowLines(report, 'A-8', '0')) {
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
  const notFiled: { key: string; label: string }[] = []
  for (const def of catalogFor(form).cells.values()) {
    if (!def.required || def.role !== 'input') continue
    const v = raw.get(def.key) ?? null
    // A filing omits blank and zero fields, and HFSO settlement inputs need not exist on the CMS form at all.
    if ((v === null || v === '') && cms.present) notFiled.push({ key: def.key, label: def.label })
    else if (v === null || v === '') invalid.push({ key: def.key, why: `${def.label} missing`, value: v })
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
  if (notFiled.length) {
    notFiled.sort((a, b) => (a.key < b.key ? -1 : 1))
    emit('HFSO-2310E', notFiled[0].key, `Net settlement projection unavailable: ${notFiled.length} HFSO settlement input${notFiled.length > 1 ? 's' : ''} not on the filing (${notFiled.map((n) => n.label).join('; ')})`,
      { first: notFiled[0].label, notFiled: String(notFiled.length) })
  }
  // CMS Table 6 acceptance edits on the filed CMS coordinates.
  if (H && cms.present) cmsTable6Edits(cms, report, raw, abbreviated, emit)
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

type Emit = (code: string, address: string, message: string, values: Record<string, string | null>) => void
const ln = (n: number) => `${String(Math.trunc(n)).padStart(3, '0')}.${String(Math.round((n % 1) * 100)).padStart(2, '0')}`
const num = (v: string | null) => (v === null ? null : dec(v))
const nz = (d: Dec | null) => !!d && !d.isZero()
/** Rounding to whole dollars across detail lines; real accepted filings differ by at most $1–2. */
const ROUNDING = new D(1)

/** A-8 lines filled from supporting worksheets (A-8-2 L10, A-8-1 L12, A-8-3 L23/24/30/31): no basis code. */
export const A8_SUPPORTING_LINES = [10, 12, 23, 24, 30, 31]
/** A-8 lines that carry no Worksheet A / A-7 reference on real filings (supporting worksheets and L28). */
export const A8_UNREFERENCED_LINES = [10, 12, 23, 24, 28, 30, 31]

/**
 * Worksheet A-6 / A-8 checks at CMS coordinates. A-6 (each reclassification code is one instance): columns 3/7 are
 * the increase/decrease Worksheet A line, 4+5 and 8+9 the salary and other amounts, line 500 the printed totals.
 * A-8: column 1 basis code (A cost, B amount), 2 amount, 4 Worksheet A line, 5 A-7 reference, line 50 the total.
 * Checked against all FY2025 HCRIS hospital filings: references always name a reported Worksheet A line and the
 * printed totals always agree.
 */
function cmsWorksheetAEdits(cms: CmsView, emit: Emit) {
  const known = (v: string | null) => !cms.aLines.size || (lineRef(v) !== null && cms.aLines.has(lineRef(v)!))
  for (const inst of cms.instances('A-6', '0')) {
    const code = inst || 'first code'
    const rows = new Map<string, Map<string, string>>()
    for (const [line, col, v] of cms.cells('A-6', '0', inst)) {
      if (!rows.has(line)) rows.set(line, new Map())
      rows.get(line)!.set(col, v)
    }
    const sums = new Map<string, Dec>()
    for (const [line, cols] of rows) {
      if (line === '500.00') continue
      for (const [col, side] of [['003.00', 'increase'], ['007.00', 'decrease']] as const) {
        const ref = cols.get(col) ?? null
        if (ref !== null && !known(ref))
          emit('HFSO-1050A', cms.where('A-6', '0', line, col, inst), `A-6 ${code} line ${Number(line)}: ${side} line ${ref} is not a cost center reported on Worksheet A`, { reference: ref, code })
      }
      for (const col of ['004.00', '005.00', '008.00', '009.00']) {
        const d = num(cols.get(col) ?? null)
        if (d) sums.set(col, (sums.get(col) ?? new D(0)).plus(d))
      }
    }
    for (const col of ['004.00', '005.00', '008.00', '009.00']) {
      const printed = num(rows.get('500.00')?.get(col) ?? null)
      const detail = sums.get(col) ?? new D(0)
      if (printed && printed.minus(detail).abs().gt(ROUNDING))
        emit('HFSO-1060A', cms.where('A-6', '0', '500.00', col, inst), `A-6 ${code} line 500 column ${Number(col)} total ${canonical(printed)} ≠ detail sum ${canonical(detail)}`, { printed: canonical(printed), detail: canonical(detail), code })
    }
  }
  let a8Total = new D(0)
  const a8 = new Map<string, Map<string, string>>()
  for (const [line, col, v] of cms.cells('A-8', '0')) {
    if (!a8.has(line)) a8.set(line, new Map())
    a8.get(line)!.set(col, v)
  }
  for (const [line, cols] of a8) {
    if (line === '050.00') continue
    const amt = num(cols.get('002.00') ?? null)
    if (amt) a8Total = a8Total.plus(amt)
    const ref = cols.get('004.00') ?? null
    if (ref !== null && !known(ref))
      emit('HFSO-1050A', cms.where('A-8', '0', line, '004.00'), `A-8 line ${Number(line)}: Worksheet A line ${ref} is not a cost center reported on Worksheet A`, { reference: ref })
    if (!nz(amt)) continue
    const base = Math.trunc(Number(line))
    const basis = (cols.get('001.00') ?? '').trim()
    const problems: string[] = []
    if (!A8_SUPPORTING_LINES.includes(base) && basis !== 'A' && basis !== 'B') problems.push(basis ? `basis code "${basis}" is not A or B` : 'no basis code')
    if (!A8_UNREFERENCED_LINES.includes(base) && ref === null && !nz(num(cols.get('005.00') ?? null)) && !(cols.get('005.00') ?? '').trim())
      problems.push('no Worksheet A line or A-7 reference')
    if (problems.length)
      emit('HFSO-2010A', cms.where('A-8', '0', line, problems[0].includes('basis') ? '001.00' : '004.00'), `A-8 line ${Number(line)} adjustment ${canonical(amt!)}: ${problems.join('; ')}`, { amount: canonical(amt!), basis: basis || null, reference: ref })
  }
  const printed = num(cms.get('A-8', '0', '050.00', '002.00'))
  if (a8.size && (printed ?? new D(0)).minus(a8Total).abs().gt(ROUNDING))
    emit('HFSO-1060A', cms.where('A-8', '0', '050.00', '002.00'), `A-8 line 50 total ${printed ? canonical(printed) : 'blank'} ≠ sum of lines 1–49 ${canonical(a8Total)}`, { printed: printed ? canonical(printed) : null, detail: canonical(a8Total) })
}

/** CMS Chapter 40 §4095 Table 6 hospital acceptance edits evaluated on the filed CMS coordinates. */
function cmsTable6Edits(cms: CmsView, report: CostReport, raw: Map<string, string | null>, abbreviated: boolean, emit: Emit) {
  for (let l = 3; l <= 19; l++) {
    const v = cms.get('S-2', 'I', ln(l), '003.00')
    if (v !== null && !/^[A-Za-z0-9]{5}$/.test(v.trim()))
      emit('10025S', cms.where('S-2', 'I', ln(l), '003.00'), `S-2/I line ${l} CBSA "${v}" is not five alphanumeric characters`, { cbsa: v })
  }
  if (abbreviated) return
  const control = cms.get('S-2', 'I', '021.00', '001.00'), c = num(control)
  if (!c || !c.isInteger() || c.lt(1) || c.gt(13))
    emit('10100S', cms.where('S-2', 'I', '021.00', '001.00'), control === null ? 'S-2/I line 21 type of control is blank' : `S-2/I line 21 type of control "${control}" is outside 1–13`, { control })
  // Table 6 limits the wage check to short-term acute PPS hospitals.
  const pay = (raw.get(k('S-2', 'I', 3, 7)) ?? cms.get('S-2', 'I', '003.00', '007.00') ?? '').trim()
  const type = (raw.get(k('S-2', 'I', 3, 4)) ?? cms.get('S-2', 'I', '003.00', '004.00') ?? '').trim()
  const seq = Number(report.header.ccn.slice(2))
  if (pay === 'P' && type === '1' && seq >= 1 && seq <= 899) {
    let wages = new D(0)
    for (const [line, col, v] of cms.cells('S-3', 'II')) if (col === '002.00' && line >= '002.00' && line < '044.00' && num(v)) wages = wages.plus(num(v)!)
    if (wages.lte(0)) emit('10300S', cms.where('S-3', 'II', '002.00', '002.00'), `PPS hospital reports S-3/II lines 2–43 column 2 wages of ${canonical(wages)}`, { wages: canonical(wages) })
  }
  const a1 = num(cms.get('A', '0', '200.00', '001.00')), a2 = num(cms.get('A', '0', '200.00', '002.00'))
  if (!(a1?.gt(0) || a2?.gt(0)))
    emit('10000A', cms.where('A', '0', '200.00', '001.00'), 'Worksheet A line 200 has neither positive salaries (C1) nor other costs (C2)', { salaries: a1 ? canonical(a1) : null, other: a2 ? canonical(a2) : null })
  let inc = new D(0), dcr = new D(0), anyA6 = false
  for (const inst of cms.instances('A-6', '0'))
    for (const [line, col, v] of cms.cells('A-6', '0', inst)) {
      const d = num(v)
      if (line === '500.00' || !d) continue
      if (col === '004.00' || col === '005.00') (inc = inc.plus(d)), (anyA6 = true)
      if (col === '008.00' || col === '009.00') (dcr = dcr.plus(d)), (anyA6 = true)
    }
  if (anyA6 && inc.minus(dcr).abs().gt(ROUNDING))
    emit('10200A', cms.where('A-6', '0', '500.00', '004.00'), `A-6 increases (C4 + C5) ${canonical(inc)} ≠ decreases (C8 + C9) ${canonical(dcr)}`, { increases: canonical(inc), decreases: canonical(dcr) })
  for (const l of [1, 2, 26, 27]) {
    const fields = [['001.00', !!(cms.get('A-8', '0', ln(l), '001.00') ?? '').trim()], ['002.00', nz(num(cms.get('A-8', '0', ln(l), '002.00')))], ['005.00', !!(cms.get('A-8', '0', ln(l), '005.00') ?? '').trim()]] as const
    const missing = fields.filter(([, ok]) => !ok)
    if (missing.length && missing.length < fields.length)
      emit('10425A', cms.where('A-8', '0', ln(l), missing[0][0]), `A-8 line ${l}: column${missing.length > 1 ? 's' : ''} ${missing.map(([col]) => Number(col)).join(', ')} blank while the other capital adjustment fields are entered`, { line: String(l), missing: missing.map(([col]) => col).join(',') })
  }
  const b = num(cms.get('B', 'I', '202.00', '026.00'))
  if (!b || b.lte(0)) emit('10050B', cms.where('B', 'I', '202.00', '026.00'), `B/I line 202 column 26 total ${b ? canonical(b) : 'blank'} is not positive`, { total: b ? canonical(b) : null })
  for (let col = 1; col <= 23; col++) {
    const pool = num(cms.get('B-1', '0', '202.00', ln(col)))
    if (!pool || pool.lte(0)) continue
    const stat = num(cms.get('B-1', '0', ln(col), ln(col)))
    if (!stat || stat.lte(0))
      emit('10100B', cms.where('B-1', '0', ln(col), ln(col)), `B-1 column ${col} allocates ${canonical(pool)} but its total statistic (line ${col}) is ${stat ? canonical(stat) : 'blank'}`, { cost: canonical(pool), statistic: stat ? canonical(stat) : null })
  }
  const negative = cms.cells('C', 'I').filter(([, , v]) => num(v)?.isNegative())
  if (negative.length) {
    const [line, col, v] = negative[0]
    emit('10000C', cms.where('C', 'I', line, col), `C/I line ${Number(line)} column ${Number(col)} is negative (${v})${negative.length > 1 ? `; ${negative.length - 1} more` : ''}`, { value: v, count: String(negative.length) })
  }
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
