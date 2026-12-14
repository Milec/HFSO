// CMS Level I / Level II acceptance & regulatory edits.
// Every rule is sourced from CMS PRM Part 2 Chapter 40 §4095 Table 6, Chapter 41/49, or 42 CFR Parts 412, 413, 447.
import { k } from './address'
import type { CalcResult } from './calc'
import { profileOf } from './catalog'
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
  // CMS PRM Part 2, Chapter 40 §4095 Table 6 — Level I Edits
  { code: '10000S', level: 'I', title: 'S-2/I L1–L2 street address, city, state, and ZIP present', source: 'PRM2 Ch. 40 §4095 Table 6 (H20, T25)', remediation: 'Enter complete hospital street address, city, two-letter state, and ZIP code on Worksheet S-2 Part I lines 1–2.' },
  { code: '10025S', level: 'I', title: 'S-2/I L3–19 C3 CBSA five alphanumeric characters', source: 'PRM2 Ch. 40 §4095 Table 6 (H20, T25)', remediation: 'Enter the five-character CBSA code from the applicable CMS geographic wage index table.' },
  { code: '10050S', level: 'I', title: 'S-2/I L20 C1 FYB on or after 2010-05-01', source: 'PRM2 Ch. 40 §4095 Table 6 (H20)', remediation: 'Correct FYB on Worksheet S-2 Part I line 20 column 1 or use the applicable prior form.' },
  { code: '10100S', level: 'I', title: 'S-2/I L21 C1 type of control 1–13', source: 'PRM2 Ch. 40 §4095 Table 6 (H20)', remediation: 'Select the valid legal ownership and control code (1–13) on Worksheet S-2 Part I line 21 column 1.' },
  { code: '10200S', level: 'I', title: 'S-2/I L20 FYB must precede FYE', source: 'PRM2 Ch. 40 §4095 Table 6 (H20)', remediation: 'Correct fiscal year begin and end dates on Worksheet S-2 Part I line 20.' },
  { code: '10250S', level: 'I', title: 'S-2/I L3 provider name, CCN, type, cert. date, payment code', source: 'PRM2 Ch. 40 §4095 Table 6 (H20, T25)', remediation: 'Verify provider name, six-digit CCN, Table 3B provider type, certification date, and Medicare payment code (P/T/O/N).' },
  { code: '10300S', level: 'I', title: 'Short-term acute PPS hospital reports S-3/II wage data', source: 'PRM2 Ch. 40 §4095 Table 6 (H20, T26)', remediation: 'Report positive Worksheet S-3 Part II lines 2–43 column 2 wages for short-term acute PPS hospitals.' },
  { code: '10000A', level: 'I', title: 'Worksheet A L200 C1 (salaries) or C2 (other) positive', source: 'PRM2 Ch. 40 §4095 Table 6 (H20)', remediation: 'Verify general ledger expense mapping and Worksheet A trial balance totals.' },
  { code: '10200A', level: 'I', title: 'Worksheet A-6 increases equal decreases', source: 'PRM2 Ch. 40 §4095 Table 6 (H20)', remediation: 'Reconcile A-6 reclassification increases (C4 + C5) and decreases (C8 + C9) to balance within $1.' },
  { code: '10400A', level: 'I', title: 'Worksheet A-8 required fields and valid Worksheet A line refs', source: 'PRM2 Ch. 40 §4095 Table 6 (H20 §4016, §4018)', remediation: 'Complete basis code (A/B), amount, and valid Worksheet A or A-7 reference on each active A-6/A-8 line.' },
  { code: '10425A', level: 'I', title: 'Worksheet A-8 L1, 2, 26, 27 capital adjustments complete', source: 'PRM2 Ch. 40 §4095 Table 6 (H20)', remediation: 'Complete columns 1, 2, and 5 together on Worksheet A-8 capital adjustment lines 1, 2, 26, and 27.' },
  { code: '10450A', level: 'I', title: 'Worksheet A-8-1 Part A lines with amounts require Wkst A line', source: 'PRM2 Ch. 40 §4095 Table 6 (H20, PRM1)', remediation: 'Enter the corresponding Worksheet A cost center line in column 1 for each active A-8-1 Part A line.' },
  { code: '10000B', level: 'I', title: 'Worksheet B-1 allocation statistics non-negative', source: 'PRM2 Ch. 40 §4095 Table 6 (H20 §4020)', remediation: 'Correct negative allocation statistics on Worksheet B-1 (only reconciliation exclusions use −1).' },
  { code: '10050B', level: 'I', title: 'Worksheet B Part I L202 C26 total positive', source: 'PRM2 Ch. 40 §4095 Table 6 (H20)', remediation: 'Verify allowable costs and step-down allocation totals on Worksheet B Part I.' },
  { code: '10100B', level: 'I', title: 'Worksheet B-1 allocated pool has positive total statistic', source: 'PRM2 Ch. 40 §4095 Table 6 (H20)', remediation: 'Enter positive allocation statistics for each general service pool with positive cost on Worksheet B-1.' },
  { code: '10000C', level: 'I', title: 'Worksheet C Part I amounts non-negative', source: 'PRM2 Ch. 40 §4095 Table 6 (H20 §4023)', remediation: 'Reconcile negative costs or gross charges on Worksheet C Part I.' },
  // CMS PRM Part 2, Chapter 40 §4095 Table 6 — Level II Edits
  { code: '20000S', level: 'II', title: 'Worksheet S Part III L200 Title XVIII settlement non-zero', source: 'PRM2 Ch. 40 §4095 Table 6 (H20)', remediation: 'Verify Title XVIII Part A/B settlement balances carried to Worksheet S Part III line 200.' },
  { code: '20000A', level: 'II', title: 'Worksheet A-6 reclassification code alpha & A-8 basis code', source: 'PRM2 Ch. 40 §4095 Table 6 (H20 §4016, §4018)', remediation: 'Use an alpha reclassification code in A-6 column 1 and basis code A or B on non-supporting A-8 lines.' },
  { code: '20000G', level: 'II', title: 'Worksheet G total assets equal liabilities and fund balances', source: 'PRM2 Ch. 40 §4095 Table 6 (H20)', remediation: 'Reconcile Worksheet G total assets (L36) against total liabilities and fund balances (L60) within $1.' },
  // 42 CFR & CMS PRM-2 Chapter 41 / 49 Statutory Regulatory Checks
  { code: '413.24-CERT', level: 'I', title: 'Officer/administrator certification on Worksheet S Part I', source: '42 CFR §413.24(f)(4)(iv) (PART413, PRM2)', remediation: 'Confirm authorized officer or administrator certification on Worksheet S Part I.' },
  { code: '413.24-SYNC', level: 'I', title: 'File header agrees with S-2 identity & reporting period', source: '42 CFR §413.24 (PART413, S6)', remediation: 'Synchronize report header provider name, CCN, FYB, and FYE with Worksheet S-2 Part I.' },
  { code: '413.53-ALLOC', level: 'I', title: 'Step-down allocation conservation and statistics', source: '42 CFR §413.53 (PART413, PRM1, S6)', remediation: 'Correct step-down statistics and verify total post-allocation cost equals adjusted Worksheet A total.' },
  { code: '413.53-CCR', level: 'I', title: 'Gross charges support positive allocated cost / program charges', source: '42 CFR §413.53 (PART413, H20 §4023, S6 §4123)', remediation: 'Enter positive gross charges for cost centers with positive allocated cost or program charges.' },
  { code: '413.89-BD', level: 'I', title: 'Allowable Medicare bad debts non-negative', source: '42 CFR §413.89 (PART413)', remediation: 'Verify bad debt recoveries and allowable bad debts on Worksheet E.' },
  { code: '412.105-IME', level: 'I', title: 'Operating IME positive resident FTEs require positive beds', source: '42 CFR §412.105 (PPS)', remediation: 'Verify available beds (E Part A L4) and allowable resident FTEs (E Part A L18).' },
  { code: '412.106-DSH', level: 'I', title: 'DSH/SSI/UC fractions in [0,1] and payer days within total', source: '42 CFR §412.106 (PPS, H20)', remediation: 'Verify SSI fraction, DSH adjustment, UC Factor 3, and Worksheet S-3 patient day counts.' },
  { code: '447.272-UPL', level: 'II', title: 'Medicaid UPL headroom and DSH third-party payer documentation', source: '42 CFR §§447.272, 447.295, 447.299 (MD)', remediation: 'Confirm Medicaid supplemental proposal is within UPL headroom and document third-party payer DSH cohort.' },
  { code: 'CH49-2540-24', level: 'GATE', title: 'CMS-2540-24 required for SNF FYE on/after 2025-09-30', source: 'PRM2 Ch. 49 T1 (S49, S6)', remediation: 'SNF cost reporting periods ending on or after September 30, 2025 must use Form CMS-2540-24.' },
]

const meta = (code: string) => EDIT_CATALOG.find((e) => e.code === code)!

export const CH49_EFFECTIVE_FYE = '2025-09-30'

/** Map a workspace part (e.g. "0-CMS", "I-CMS") back to its Navigator sheet part while preserving component instances. */
export function normalizeSheetPart(part: string): string {
  return part.replace(/-(CMS|LABEL|HEADING)$/, '')
}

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
  const liveCms = (sheet: string, part: string, line: string, col: string, inst = ''): string | null => {
    const addr = cms.where(sheet, part, line, col, inst)
    return calc.derived.has(addr) ? (calc.derived.get(addr) ?? null) : cms.get(sheet, part, line, col, inst)
  }

  // Abbreviated low- or no-utilization filings without Worksheet A financial data bypass financial edits per Ch. 40 Table 6.
  const util = cms.get('S', 'I', '004.00', '001.00')
  const abbreviated = cms.present && (util === 'N' || util === 'L') && !cms.cells('A', '0').some(([, col]) => col !== '000.00')
  const fyb = raw.get(S2(20, 1)) ?? null, fye = raw.get(S2(20, 2)) ?? null

  // ---- Period (10200S / 10050S / 413.24-SYNC)
  const periodBad = !fyb || !fye || !isIsoDate(fyb) || !isIsoDate(fye) || fyb >= fye
  if (periodBad) {
    const msg = !fyb || !fye ? 'FYB/FYE missing' : !isIsoDate(fyb) || !isIsoDate(fye) ? 'FYB/FYE not valid dates' : `FYB ${fyb} is not before FYE ${fye}`
    if (H) emit('10200S', S2(20, 1), msg, { fyb, fye })
    else emit('413.24-SYNC', S2(20, 1), `SNF period: ${msg}`, { fyb, fye })
  }
  if (H && fyb && isIsoDate(fyb) && fyb < '2010-05-01') {
    emit('10050S', S2(20, 1), `FYB ${fyb} predates 2010-05-01 (CMS-2552-10 effective date)`, { fyb })
  }

  // ---- Hospital identification (10250S)
  if (H) {
    const name = raw.get(S2(3, 1)) ?? null
    if (!name || !name.trim()) emit('10250S', S2(3, 1), 'Provider name is blank', { name })
    const ccn = raw.get(S2(3, 2)) ?? null
    if (!ccn || !/^[0-9]{6}$/.test(ccn)) emit('10250S', S2(3, 2), 'CCN must be six digits', { ccn })
    const cbsa = raw.get(S2(3, 3)) ?? null
    if (!cbsa || !/^[A-Za-z0-9]{5}$/.test(cbsa)) emit('10250S', S2(3, 3), 'CBSA missing or not five alphanumeric characters', { cbsa })
    const type = (raw.get(S2(3, 4)) ?? '').trim()
    const rehOk = pack.flags.allowReh && !!pack.contexts.rehFybFrom && !!fyb && fyb >= pack.contexts.rehFybFrom
    const validType = cms.present
      ? (/^(?:[1-7]|9|1[01])$/.test(type) || (type === '12' && rehOk))
      : (/^(?:[1-7]|9|1[01])$/.test(type) || (type === '12' && rehOk))
    if (!validType) {
      emit('10250S', S2(3, 4), type === '12'
        ? `Provider type 12 (REH) requires FYB on/after ${pack.contexts.rehFybFrom ?? '2023-01-01'} under Ch. 40 T20`
        : `Provider type "${type}" is missing or outside CMS Table 3B`, { type, pack: pack.id })
    }
    const cert = raw.get(S2(3, 5)) ?? null
    if (!cert || !isIsoDate(cert)) emit('10250S', S2(3, 5), 'Certification date invalid', { certificationDate: cert })
    const pay = (raw.get(S2(3, 7)) ?? '').trim()
    if (!['P', 'T', 'O', 'N'].includes(pay)) emit('10250S', S2(3, 7), `Payment code "${pay}" outside P/T/O/N`, { payment: pay })
  }

  // ---- Officer certification (42 CFR §413.24(f)(4)(iv))
  const cert = raw.get(k('S', 'I', 1, 1)) ?? null
  if (cert !== 'true') {
    const received = cms.get('S', 'I', '006.00', '002.00')
    const why = cert === null ? 'Certification missing' : 'Certification not confirmed'
    emit('413.24-CERT', k('S', 'I', 1, 1), cms.present
      ? `${why}: signed officer certification is filed outside HCRIS/ECR${received ? ` (MAC received ${received})` : ''}.`
      : why, { certified: cert })
  }

  // ---- Header ↔ S-2 identity synchronization (42 CFR §413.24)
  const h = report.header
  const pairs: [string, string, string | null][] = [
    ['providerName', S2(3, 1), h.providerName], ['ccn', S2(3, 2), h.ccn], ['fyb', S2(20, 1), h.fyb], ['fye', S2(20, 2), h.fye],
  ]
  for (const [field, key, hv] of pairs) {
    const sv = raw.get(key) ?? null
    if (sv !== hv) emit('413.24-SYNC', key, `Header ${field} "${hv}" differs from S-2 "${sv ?? ''}"`, { header: hv, s2: sv })
  }

  // ---- S-3 days consistency (42 CFR §412.106 / Ch. 40 S-3)
  const s3 = (c: number) => dec(raw.get(k('S-3', 'I', 1, c)) ?? null)
  const totalDays = s3(2), mcrDays = s3(3), mcdDays = s3(4)
  if (totalDays && mcrDays && mcdDays && mcrDays.plus(mcdDays).gt(totalDays)) {
    emit('412.106-DSH', k('S-3', 'I', 1, 3), `Medicare ${canonical(mcrDays)} + Medicaid ${canonical(mcdDays)} days exceed total ${canonical(totalDays)}`, { medicare: canonical(mcrDays), medicaid: canonical(mcdDays), total: canonical(totalDays) })
  }

  // ---- Compact/SNF A-6, A-8, B, C checks (when not evaluated via full CMS Table 6 edits)
  if (!(H && cms.present)) {
    for (const s of calc.structural.filter((x) => x.code === 'A6_INVALID' || x.code === 'A8_ORPHAN')) {
      emit('10400A', s.address, s.message, s.values)
    }
    for (const ln of rowLines(report, 'A-8', '0')) {
      const amt = dec(raw.get(k('A-8', '0', ln, 2)) ?? null)
      const basis = raw.get(k('A-8', '0', ln, 3)) ?? null
      if (amt && !amt.isZero() && (!basis || !basis.trim())) {
        emit('20000A', k('A-8', '0', ln, 3), `A-8 line ${Number(ln)} adjustment ${canonical(amt)} has no supporting basis`, { amount: canonical(amt), basis })
      }
    }
    for (const s of calc.structural.filter((x) => x.code.startsWith('B_'))) {
      emit(s.code === 'B_NEG_STAT' ? '10000B' : '413.53-ALLOC', s.address, s.message, s.values)
    }
    const bBlocked = calc.structural.some((x) => x.code === 'B_NEG_STAT' || x.code === 'B_UNRESOLVED')
    const anc = p.ancillaryLine
    const cKey = (c: number) => k('C', p.cPart, anc, c)
    if (!bBlocked) {
      const charges = dec(raw.get(cKey(2)) ?? null)
      const c1 = dec(val(cKey(1)))
      const dCharges = dec(raw.get(k('D', 'I', anc, 1)) ?? null)
      const mcdCharges = dec(raw.get(k('MEDICAID', 'STATE', 3, 1)) ?? null)
      if (charges && charges.isNegative()) emit('413.53-CCR', cKey(2), 'Gross charges are negative', { charges: canonical(charges) })
      else if (charges && charges.isZero()) {
        const pos = [['allocated cost', c1], ['Medicare ancillary charges', dCharges], ['Medicaid ancillary charges', mcdCharges]].filter(([, v]) => v && (v as Dec).gt(0))
        if (pos.length) emit('413.53-CCR', cKey(2), `Gross charges zero with positive ${pos.map(([n]) => n).join(', ')}`, Object.fromEntries(pos.map(([n, v]) => [n as string, canonical(v as Dec)])))
      }
    }
  } else {
    // Full CMS-2552-10 Chapter 40 §4095 Table 6 edits (evaluated on live + filed CMS coordinates)
    cmsTable6Edits(cms, report, raw, liveCms, abbreviated, emit)
    if (!abbreviated) cmsWorksheetAEdits(cms, liveCms, emit)
  }

  // ---- Worksheet E statutory checks (42 CFR §§413.89, 412.105, 412.106)
  const E = (l: number) => k('E', p.ePart, l, 1)
  const bdKey = H && cms.present ? cms.where('E', 'A', '064.00', '001.00') : E(2)
  const bdVal = dec(H && cms.present ? (liveCms('E', 'A', '064.00', '001.00') ?? raw.get(E(2)) ?? null) : (raw.get(E(2)) ?? null))
  if (bdVal && bdVal.isNegative()) emit('413.89-BD', bdKey, 'Allowable Medicare bad debt is negative', { badDebt: canonical(bdVal) })

  if (H) {
    const fteKey = cms.present ? cms.where('E', 'A', '018.00', '001.00') : E(10)
    const bedsKey = cms.present ? cms.where('E', 'A', '004.00', '001.00') : E(11)
    const fte = dec(cms.present ? (liveCms('E', 'A', '018.00', '001.00') ?? raw.get(E(10)) ?? null) : (raw.get(E(10)) ?? null))
    const beds = dec(cms.present ? (liveCms('E', 'A', '004.00', '001.00') ?? raw.get(E(11)) ?? null) : (raw.get(E(11)) ?? null))
    if (fte && fte.isNegative()) emit('412.105-IME', fteKey, 'Resident FTE count is negative', { fte: canonical(fte) })
    if (fte && fte.gt(0) && (!beds || beds.lte(0))) emit('412.105-IME', bedsKey, 'Resident FTEs positive with nonpositive available beds', { fte: canonical(fte), beds: beds ? canonical(beds) : null })

    // Ratios in [0, 1]: SSI (L30 / E4), Medicaid % (L31), DSH adj (L33 / E7), UC Factor 3 (L35.01 / E17)
    const ratioChecks: [string, string, string | null][] = cms.present
      ? [
          ['SSI fraction (L30)', cms.where('E', 'A', '030.00', '001.00'), liveCms('E', 'A', '030.00', '001.00')],
          ['Medicaid fraction (L31)', cms.where('E', 'A', '031.00', '001.00'), liveCms('E', 'A', '031.00', '001.00')],
          ['DSH adjustment (L33)', cms.where('E', 'A', '033.00', '001.00'), liveCms('E', 'A', '033.00', '001.00')],
          ['UC Factor 3 (L35.01)', cms.where('E', 'A', '035.01', '001.00'), liveCms('E', 'A', '035.01', '001.00')],
        ]
      : [
          ['SSI fraction (E4)', E(4), raw.get(E(4)) ?? null],
          ['DSH adjustment (E7)', E(7), raw.get(E(7)) ?? null],
          ['UC Factor 3 (E17)', E(17), raw.get(E(17)) ?? null],
        ]
    for (const [label, addr, rawV] of ratioChecks) {
      const v = dec(rawV)
      if (v && (v.lt(0) || v.gt(1))) emit('412.106-DSH', addr, `${label} value ${canonical(v)} is outside [0, 1]`, { value: canonical(v) })
    }
    const e5 = dec(raw.get(E(5)) ?? null)
    if (e5 && (e5.lt(0) || (totalDays && e5.gt(totalDays)))) {
      emit('412.106-DSH', E(5), `Medicaid days ${canonical(e5)} outside [0, total days]`, { value: canonical(e5) })
    }
  }

  // ---- Worksheet G balance sheet equality (Table 6 20000G)
  if (H && cms.present && !abbreviated) {
    const gCells = cms.cells('G', '0')
    if (gCells.some(([l]) => Number(l) >= 11)) {
      const gCols = [...new Set(gCells.map(([, c]) => c))]
      for (const col of gCols) {
        const assets = dec(liveCms('G', '0', '036.00', col))
        const liabEq = dec(liveCms('G', '0', '060.00', col))
        if (assets !== null && liabEq !== null && assets.minus(liabEq).abs().gt(ROUNDING)) {
          emit('20000G', cms.where('G', '0', '036.00', col),
            `Worksheet G C${Number(col)} total assets (${canonical(assets)}) ≠ total liabilities & fund balances (${canonical(liabEq)}), diff ${canonical(assets.minus(liabEq))}`,
            { assets: canonical(assets), liabilitiesAndFundBalances: canonical(liabEq), difference: canonical(assets.minus(liabEq)) })
        }
      }
    } else {
      const g4 = dec(val(k('G', '0', 4, 1)))
      if (g4 && g4.abs().gt(1)) emit('20000G', k('G', '0', 3, 1), `Balance sheet difference ${canonical(g4)} exceeds $1`, { difference: canonical(g4) })
    }
  } else {
    const g4 = dec(val(k('G', '0', 4, 1)))
    if (g4 && g4.abs().gt(1)) emit('20000G', k('G', '0', 3, 1), `Balance sheet difference ${canonical(g4)} exceeds $1`, { difference: canonical(g4) })
  }

  // ---- Medicaid UPL & DSH third-party payer checks (42 CFR Part 447) — only when Medicaid worksheet has data
  const M = (l: number) => k('MEDICAID', 'STATE', l, 1)
  const hasMedicaidData = [1, 2, 3, 4, 5, 6, 7, 8, 13, 14, 15].some((l) => {
    const v = raw.get(M(l))
    return v !== null && v !== undefined && v.trim() !== ''
  })
  if (hasMedicaidData) {
    const m8 = dec(raw.get(M(8)) ?? null), m10 = dec(val(M(10)))
    if (m8 && m10 && m8.gt(m10)) {
      emit('447.272-UPL', M(8), `Proposed Medicaid supplemental ${canonical(m8)} exceeds UPL headroom ${canonical(m10)}`, { proposal: canonical(m8), headroom: canonical(m10) })
    }
    if (H && pack.flags.reviewDshPrimaryPayer) {
      const src = raw.get(M(13)) ?? null
      const dshClaimed = dec(val(M(9)))?.gt(0) || dec(raw.get(M(5)) ?? null)?.gt(0)
      if (dshClaimed && (!src || !src.trim())) {
        emit('447.272-UPL', M(13), `42 CFR §447.299 requires Medicaid DSH third-party payer source documentation`, { source: src, pack: pack.id })
      }
    }
  }

  // ---- Chapter 49 SNF filing gate (CMS-2540-24, FYE ≥ 2025-09-30)
  if (!H && h.fye >= CH49_EFFECTIVE_FYE) {
    emit('CH49-2540-24', S2(20, 2), `FYE ${h.fye} is on/after ${CH49_EFFECTIVE_FYE}: CMS PRM-2 Chapter 49 requires Form CMS-2540-24.`, { fye: h.fye, form: h.form })
  }

  return out
}

type Emit = (code: string, address: string, message: string, values: Record<string, string | null>) => void
type LiveCms = (sheet: string, part: string, line: string, col: string, inst?: string) => string | null
const ln = (n: number) => `${String(Math.trunc(n)).padStart(3, '0')}.${String(Math.round((n % 1) * 100)).padStart(2, '0')}`
const num = (v: string | null) => (v === null ? null : dec(v))
const nz = (d: Dec | null) => !!d && !d.isZero()
const ROUNDING = new D(1)

export const A8_SUPPORTING_LINES = [10, 12, 23, 24, 30, 31]
export const A8_UNREFERENCED_LINES = [10, 12, 23, 24, 28, 30, 31]

function cmsWorksheetAEdits(cms: CmsView, _liveCms: LiveCms, emit: Emit) {
  const known = (v: string | null) => !cms.aLines.size || (lineRef(v) !== null && cms.aLines.has(lineRef(v)!))
  for (const inst of cms.instances('A-6', '0')) {
    const code = inst || 'first code'
    const rows = new Map<string, Map<string, string>>()
    for (const [line, col, v] of cms.cells('A-6', '0', inst)) {
      if (!rows.has(line)) rows.set(line, new Map())
      rows.get(line)!.set(col, v)
    }
    for (const [line, cols] of rows) {
      if (line === '500.00') continue
      const rc = (cols.get('001.00') ?? '').trim()
      if (rc && !/^[A-Za-z]{1,2}$/.test(rc)) {
        emit('20000A', cms.where('A-6', '0', line, '001.00', inst), `A-6 ${code} line ${Number(line)}: reclassification code "${rc}" must be alphabetic`, { code: rc })
      }
      for (const [col, side] of [['003.00', 'increase'], ['007.00', 'decrease']] as const) {
        const ref = cols.get(col) ?? null
        if (ref !== null && !known(ref)) {
          emit('10400A', cms.where('A-6', '0', line, col, inst), `A-6 ${code} line ${Number(line)}: ${side} line ${ref} is not a cost center reported on Worksheet A`, { reference: ref, code })
        }
      }
    }
  }
  const a8 = new Map<string, Map<string, string>>()
  for (const [line, col, v] of cms.cells('A-8', '0')) {
    if (!a8.has(line)) a8.set(line, new Map())
    a8.get(line)!.set(col, v)
  }
  for (const [line, cols] of a8) {
    if (line === '050.00') continue
    const amt = num(cols.get('002.00') ?? null)
    const ref = cols.get('004.00') ?? null
    if (ref !== null && !known(ref)) {
      emit('10400A', cms.where('A-8', '0', line, '004.00'), `A-8 line ${Number(line)}: Worksheet A line ${ref} is not a cost center reported on Worksheet A`, { reference: ref })
    }
    if (!nz(amt)) continue
    const base = Math.trunc(Number(line))
    const basis = (cols.get('001.00') ?? '').trim()
    const problems: string[] = []
    if (!A8_SUPPORTING_LINES.includes(base) && basis !== 'A' && basis !== 'B') problems.push(basis ? `basis code "${basis}" is not A or B` : 'no basis code')
    if (!A8_UNREFERENCED_LINES.includes(base) && ref === null && !nz(num(cols.get('005.00') ?? null)) && !(cols.get('005.00') ?? '').trim()) {
      problems.push('no Worksheet A line or A-7 reference')
    }
    if (problems.length) {
      emit('20000A', cms.where('A-8', '0', line, problems[0].includes('basis') ? '001.00' : '004.00'),
        `A-8 line ${Number(line)} adjustment ${canonical(amt!)}: ${problems.join('; ')}`,
        { amount: canonical(amt!), basis: basis || null, reference: ref })
    }
  }
  // 10450A: Worksheet A-8-1 Part A lines 1–4 with non-zero C4 or C5 require C1 Worksheet A line
  for (const inst of cms.instances('A-8-1', '0')) {
    const rows = new Map<string, Map<string, string>>()
    for (const [line, col, v] of cms.cells('A-8-1', '0', inst)) {
      if (!rows.has(line)) rows.set(line, new Map())
      rows.get(line)!.set(col, v)
    }
    for (const [line, cols] of rows) {
      const n = Number(line)
      if (Number.isNaN(n) || n < 1 || n >= 5) continue
      const c4 = num(cols.get('004.00') ?? null)
      const c5 = num(cols.get('005.00') ?? null)
      const c1 = (cols.get('001.00') ?? '').trim()
      if ((nz(c4) || nz(c5)) && !c1) {
        emit('10450A', cms.where('A-8-1', '0', line, '001.00', inst),
          `A-8-1 Part A line ${Number(line)} has related-organization amounts without a Worksheet A line in column 1`,
          { line, c4: c4 ? canonical(c4) : null, c5: c5 ? canonical(c5) : null })
      }
    }
  }
}

/** CMS Chapter 40 §4095 Table 6 hospital acceptance edits evaluated on live + filed CMS coordinates. */
function cmsTable6Edits(cms: CmsView, report: CostReport, raw: Map<string, string | null>, liveCms: LiveCms, abbreviated: boolean, emit: Emit) {
  // 10000S: S-2/I L1–L2 address present (when street/city/ZIP lines are populated on a full filing)
  const hasAddressBlock = cms.get('S-2', 'I', '001.00', '001.00') !== null || cms.get('S-2', 'I', '002.00', '001.00') !== null || cms.get('S-2', 'I', '002.00', '003.00') !== null
  if (hasAddressBlock) {
    const checks: [string, string, string][] = [
      ['001.00', '001.00', 'Street address'],
      ['002.00', '001.00', 'City'],
      ['002.00', '002.00', 'State'],
      ['002.00', '003.00', 'ZIP code'],
    ]
    for (const [l, c, label] of checks) {
      const v = (cms.get('S-2', 'I', l, c) ?? '').trim()
      if (!v) emit('10000S', cms.where('S-2', 'I', l, c), `S-2/I ${label} is blank`, { field: label })
    }
  }
  // 10025S: CBSA on S-2/I L3–19 C3
  for (let l = 3; l <= 19; l++) {
    const v = cms.get('S-2', 'I', ln(l), '003.00')
    if (v !== null && !/^[A-Za-z0-9]{5}$/.test(v.trim())) {
      emit('10025S', cms.where('S-2', 'I', ln(l), '003.00'), `S-2/I line ${l} CBSA "${v}" is not five alphanumeric characters`, { cbsa: v })
    }
  }
  if (abbreviated) return

  // 10100S: Type of control 1–13
  const control = cms.get('S-2', 'I', '021.00', '001.00'), c = num(control)
  if (!c || !c.isInteger() || c.lt(1) || c.gt(13)) {
    emit('10100S', cms.where('S-2', 'I', '021.00', '001.00'), control === null ? 'S-2/I line 21 type of control is blank' : `S-2/I line 21 type of control "${control}" is outside 1–13`, { control })
  }

  // 10300S: Short-term acute PPS hospital reports S-3/II L2–43 C2 wages
  const pay = (raw.get(k('S-2', 'I', 3, 7)) ?? cms.get('S-2', 'I', '003.00', '007.00') ?? '').trim()
  const type = (raw.get(k('S-2', 'I', 3, 4)) ?? cms.get('S-2', 'I', '003.00', '004.00') ?? '').trim()
  const seq = Number(report.header.ccn.slice(2))
  if (pay === 'P' && type === '1' && seq >= 1 && seq <= 899) {
    let wages = new D(0)
    for (const [line, col, v] of cms.cells('S-3', 'II')) if (col === '002.00' && line >= '002.00' && line < '044.00' && num(v)) wages = wages.plus(num(v)!)
    if (wages.lte(0)) emit('10300S', cms.where('S-3', 'II', '002.00', '002.00'), `PPS hospital reports S-3/II lines 2–43 column 2 wages of ${canonical(wages)}`, { wages: canonical(wages) })
  }

  // 10000A: Worksheet A L200 C1 or C2 positive (live recalculated)
  const a1 = num(liveCms('A', '0', '200.00', '001.00'))
  const a2 = num(liveCms('A', '0', '200.00', '002.00'))
  if (!(a1?.gt(0) || a2?.gt(0))) {
    emit('10000A', cms.where('A', '0', '200.00', '001.00'), 'Worksheet A line 200 has neither positive salaries (C1) nor other costs (C2)', { salaries: a1 ? canonical(a1) : null, other: a2 ? canonical(a2) : null })
  }

  // 10200A: A-6 total increases equal decreases
  let inc = new D(0), dcr = new D(0), anyA6 = false
  for (const inst of cms.instances('A-6', '0')) {
    for (const [line, col, v] of cms.cells('A-6', '0', inst)) {
      const d = num(v)
      if (line === '500.00' || !d) continue
      if (col === '004.00' || col === '005.00') (inc = inc.plus(d)), (anyA6 = true)
      if (col === '008.00' || col === '009.00') (dcr = dcr.plus(d)), (anyA6 = true)
    }
  }
  if (anyA6 && inc.minus(dcr).abs().gt(ROUNDING)) {
    emit('10200A', cms.where('A-6', '0', '500.00', '004.00'), `A-6 increases (C4 + C5) ${canonical(inc)} ≠ decreases (C8 + C9) ${canonical(dcr)}`, { increases: canonical(inc), decreases: canonical(dcr) })
  }

  // 10425A: A-8 L1, 2, 26, 27 capital adjustments complete
  for (const l of [1, 2, 26, 27]) {
    const fields = [['001.00', !!(cms.get('A-8', '0', ln(l), '001.00') ?? '').trim()], ['002.00', nz(num(cms.get('A-8', '0', ln(l), '002.00')))], ['005.00', !!(cms.get('A-8', '0', ln(l), '005.00') ?? '').trim()]] as const
    const missing = fields.filter(([, ok]) => !ok)
    if (missing.length && missing.length < fields.length) {
      emit('10425A', cms.where('A-8', '0', ln(l), missing[0][0]), `A-8 line ${l}: column${missing.length > 1 ? 's' : ''} ${missing.map(([col]) => Number(col)).join(', ')} blank while the other capital adjustment fields are entered`, { line: String(l), missing: missing.map(([col]) => col).join(',') })
    }
  }

  // 10000B: B-1 statistics non-negative (except reconciliation columns like 5A)
  for (const [line, col, v] of cms.cells('B-1', '0')) {
    if (/[A-Za-z]/.test(col) || line === '202.00' || line === '203.00') continue
    const d = num(v)
    if (d && d.isNegative()) {
      emit('10000B', cms.where('B-1', '0', line, col), `B-1 line ${Number(line)} column ${Number(col)} statistic is negative (${canonical(d)})`, { statistic: canonical(d) })
      break
    }
  }

  // 10050B: B/I L202 C26 total positive (live recalculated)
  const b = num(liveCms('B', 'I', '202.00', '026.00'))
  if (!b || b.lte(0)) {
    emit('10050B', cms.where('B', 'I', '202.00', '026.00'), `B/I line 202 column 26 total ${b ? canonical(b) : 'blank'} is not positive`, { total: b ? canonical(b) : null })
  }

  // 10100B: B-1 allocated pool has positive diagonal total statistic
  for (let col = 1; col <= 23; col++) {
    const colStr = ln(col)
    const pool = num(liveCms('B-1', '0', '202.00', colStr))
    if (!pool || pool.lte(0)) continue
    // Check both raw diagonal stat (if explicitly zeroed) and live computed diagonal stat
    const rawDiag = cms.get('B-1', '0', colStr, colStr)
    const liveDiag = liveCms('B-1', '0', colStr, colStr)
    const stat = rawDiag !== null && num(rawDiag)?.lte(0) ? num(rawDiag) : num(liveDiag)
    if (!stat || stat.lte(0)) {
      emit('10100B', cms.where('B-1', '0', colStr, colStr), `B-1 column ${col} allocates ${canonical(pool)} but its total statistic (line ${col}) is ${stat ? canonical(stat) : 'blank'}`, { cost: canonical(pool), statistic: stat ? canonical(stat) : null })
    }
  }

  // 10000C: No negative C/I amounts (checks raw inputs & live derived values)
  const negC: [string, string, string][] = []
  for (const [line, col, rawV] of cms.cells('C', 'I')) {
    const liveV = liveCms('C', 'I', line, col) ?? rawV
    const d = num(liveV)
    if (d && d.isNegative()) negC.push([line, col, canonical(d)])
  }
  if (negC.length) {
    const [line, col, v] = negC[0]
    emit('10000C', cms.where('C', 'I', line, col), `C/I line ${Number(line)} column ${Number(col)} is negative (${v})${negC.length > 1 ? `; ${negC.length - 1} more` : ''}`, { value: v, count: String(negC.length) })
  }

  // 20000S: Worksheet S Part III L200 Title XVIII settlement (C2 + C3) non-zero when S/III is present
  if (cms.cells('S', 'III').length > 0) {
    const c2 = num(liveCms('S', 'III', '200.00', '002.00')) ?? new D(0)
    const c3 = num(liveCms('S', 'III', '200.00', '003.00')) ?? new D(0)
    if (c2.plus(c3).isZero()) {
      emit('20000S', cms.where('S', 'III', '200.00', '002.00'), 'Worksheet S Part III line 200 Title XVIII (C2 + C3) is zero', { partA: canonical(c2), partB: canonical(c3) })
    }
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
    const [sheet, rawPart] = f.address.split('/')
    const part = normalizeSheetPart(rawPart ?? '0')
    const key = `${sheet}/${part}`
    const cur = m.get(key) ?? { I: 0, II: 0 }
    cur[f.level]++
    m.set(key, cur)
  }
  return m
}
