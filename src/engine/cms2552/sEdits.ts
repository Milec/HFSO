// PRM-II Ch. 40 §4095 Table 6 checks for the S worksheet series (S-2 through S-9).
import type { CmsView } from '../cmsView'
import { type Dec, ZERO } from '../decimal'
import { isIsoDate } from '../rulepack'
import type { Header } from '../types'
import { codeOf, instFor, total } from './ctx'

export const sTitles = {
  '10350S': 'Complete CCN, CBSA, provider type, certification date and payment system for each named component',
  '10600S': 'Use CAH teaching question 107 instead of questions 56–59 when S-2 line 105 is Y',
  '12008S': 'Reconcile S-2 line 24 Medicaid days with S-3 Part I column 7 when line 23 is 3',
  '12010S': 'Report IRF Medicaid days on S-2 line 25 when S-3 line 1 column 7 is positive',
  '12013S': 'Set S-11 Part I line 8 to N and omit Part II when hospital-based FQHC CCNs are listed on S-2 lines 16.01–16.49',
  '12015S': 'Report IRF subprovider Medicaid days on S-2 line 25 when S-3 line 17 column 7 is positive',
  '12030S': 'Use a valid CCN range for each S-2 Part I provider or component line',
  '12040S': 'Set S-2 line 45 column 2 to N when both line 26 and line 27 equal 2',
  '12050S': 'Complete valid SCH status count (0–2) and dates on S-2 lines 35–36 within the reporting period',
  '12100S': 'Complete valid MDH dates on S-2 line 38 within the reporting period when line 37 is positive',
  '12105S': 'Leave S-2 line 37.01 blank for periods beginning on or after 10/01/2017',
  '12110S': 'Reconcile S-2 line 39 hospital readmissions reduction responses with E Part A lines 70.96–70.98',
  '12115S': 'Reconcile S-2 line 40 value-based purchasing responses with E Part A line 70.99',
  '12125S': 'Use S-11 and N-1 through N-5 (not S-8/M) for PPS FQHCs on periods beginning on or after 10/01/2014',
  '12150S': 'Enter A, B or E on S-2 line 115 column 2 for all-inclusive rate providers',
  '12200S': 'Answer S-2 line 48 column 2 when line 47 column 2 is Y',
  '12300S': 'Report positive Title XIX days and discharges on S-3 when S-2 line 90 column 2 is Y',
  '12450S': 'Enter nonnegative hours on S-3 Part II column 5 lines 1–43 for IPPS hospitals',
  '12535S': 'Reconcile IPF teaching status on S-2 line 71 with S-2 line 56 and E-3 Part II lines 4–7',
  '12536S': 'Reconcile IRF teaching status on S-2 line 76 with S-2 line 56 and E-3 Part III lines 5–8',
  '12550S': 'Reconcile IRF PPS status on S-2 line 75 with S-2 lines 3 and 5',
  '12600S': 'Set S-2 line 80 column 1 to Y for long-term care hospitals (CCN XX-2000 through XX-2299)',
  '12660S': 'Report D Part V column 2.01 charges when S-2 line 120 is Y, beds > 100 and period overlaps 03/01/2012',
  '12830S': 'Enter a valid five-digit nonzero contractor number on S-2 line 141 column 3 when line 140 is Y',
  '12900S': 'Reconcile S-7 lines 1–2 with S-3 Medicare SNF and swing-bed days for periods ending before 10/01/2019',
  '12905S': 'Reconcile S-2 Part II line 9 teaching response with S-2 Part I lines 56–57, A lines 21–22 and E-4',
  '12950S': 'Enter EHR reporting period dates on S-2 line 170 when line 167 is Y',
  '12975S': 'Zero S-3 Part I columns 1–8 lines 1, 5 and 6 for Rural Emergency Hospitals (type 12)',
  '12980S': 'Report S-3 Part I line 15.10 column 4 and column 8 together',
  '13000S': 'Enter nonnegative wage sums (columns 2 + 3) on S-3 Part II lines 1–43',
  '13050S': 'Reconcile S-3 Part II line 7 column 2 resident salaries with Worksheet A line 21 column 1',
  '13100S': 'Reconcile S-3 Part II line 9 SNF salaries with Worksheet A line 44 and A-6 reclassifications',
  '13150S': 'Reconcile S-3 Part II line 10 excluded salaries with Worksheet A and A-6 reclassifications',
  '13200S': 'Report positive contract labor wages on S-3 Part II line 17 for IPPS hospitals',
  '13250S': 'Report positive S-3 Part II column 5 hours whenever columns 2 + 3 wages are positive',
  '13255S': 'Reconcile or zero S-3 Part II line 18 column 4 and S-3 Part IV line 25 per effective date',
  '13260S': 'Zero obsolete S-3 Part II line 14 or lines 14.01–14.02 per effective date',
  '13265S': 'Zero obsolete S-3 Part II line 16 or lines 16.01–16.02 per effective date',
  '13267S': 'Report positive S-3 Part III line 1 columns 4 and 5 for IPPS providers',
  '13270S': 'Zero obsolete S-3 Part IV line 8 or lines 8.01–8.03 per effective date',
  '13275S': 'Report positive S-3 Part IV line 24 wage-related costs for short-term IPPS hospitals',
  '13350S': 'Use a five-character CBSA code on S-4 line 20 column 1',
  '13375S': 'Pair S-5 dialysis revenue and treatment lines (13/15, 14/16, 17/19, 18/20) with Worksheet A costs',
  '13376S': 'Pair S-5 line 22 columns 2/4 and 3/5 with Worksheet A lines 74 and 94',
  '13377S': 'Enter Y or N on S-5 lines 10.01 and 10.02',
  '13380S': 'Enter ESRD transition period 1–4 on S-5 line 10.03 when line 10.02 is N',
  '13385S': 'Reconcile S-5 line 23 column 2 treatments with I-4 line 12 column 1 when line 10.01 is Y',
  '13400S': 'Reconcile S-7 SNF and swing-bed RUG days with S-3 Part I for periods ending before 10/01/2019',
  '13450S': 'Leave S-8 line 13 column 2 and line 14 blank when line 13 column 1 is N',
  '13705S': 'Pair S-9 Part III line 10 column 4 with O-1 line 100 column 7',
  '13710S': 'Pair S-9 Part III line 11 column 4 with O-2 line 100 column 7',
  '13715S': 'Pair S-9 Part III line 12 column 4 with O-3 line 100 column 7',
  '13720S': 'Pair S-9 Part III line 13 column 4 with O-4 line 100 column 7',
  '13725S': 'S-9 Part IV line 15 cannot exceed Part III line 12 by payer column',
  '13730S': 'S-9 Part IV line 16 cannot exceed Part III line 13 by payer column',
  '13735S': 'Report O-3/O-4 line 25 column 7 costs when S-9 Part IV lines 15–16 column 4 are positive',
  '20201S': 'CHART DRG payments should be positive and exceed outlier payments',
  '20325S': 'Report L Part I line 1 column 1.01 when S-2 line 26 is 1 and line 27 is 2 (non-CAH)',
  '21150S': 'Pair S-3 Part I column 9 resident FTEs with B-1 columns 21–22 resident statistics',
  '21250S': 'Report S-3 Part II lines 26–43 when excluded hours reach 15% and Worksheet A salaries are positive',
}

interface Field { address: string; value: string | null; flag: string | null; n: Dec }
type Reader = (line: number, col?: number) => Field
const range = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, i) => i + first)
const rowSet = (cms: CmsView, sheet: string, part: string, inst = '') =>
  [...new Set(cms.cells(sheet, part, inst).map(([l]) => +l))].filter(n => !Number.isNaN(n)).sort((a, b) => a - b)

function toIso(v: string | null): string {
  if (!v) return ''
  const s = v.trim()
  if (isIsoDate(s)) return s
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s)
  if (!m) return ''
  const iso = `${m[3]}-${m[1]}-${m[2]}`
  return isIsoDate(iso) ? iso : ''
}

function ccnNum(ccn: string | null): number {
  const s = (ccn ?? '').trim()
  if (s.length !== 6 || !/^\d{4}$/.test(s.slice(2))) return -1
  return Number(s.slice(2))
}

function validCcnForLine(line: number, ccn: string): boolean {
  const s = ccn.trim().toUpperCase()
  if (s.length !== 6) return false
  const tail = s.slice(2)
  const n = /^\d{4}$/.test(tail) ? Number(tail) : -1
  const l = Math.floor(line)
  if (l === 3) {
    return (n >= 1 && n <= 899) || (n >= 1225 && n <= 1299) || (n >= 1300 && n <= 1399) ||
      (n >= 1990 && n <= 1999) || (n >= 2000 && n <= 2299) || (n >= 3025 && n <= 3099) ||
      (n >= 3300 && n <= 3399) || (n >= 4000 && n <= 4499)
  }
  if (l === 4 || l === 5 || l === 7) {
    if (/^[MRSTUWYZ]/.test(tail)) return true
    return (n >= 1 && n <= 899) || (n >= 1300 && n <= 1399) || (n >= 3025 && n <= 3099) || (n >= 4000 && n <= 4499)
  }
  if (l === 9) return (n >= 5000 && n <= 6499) || (n >= 6990 && n <= 6999)
  if (line === 10.01) return /^[GH]\d{3}$/.test(tail)
  if (l === 12) return (n >= 3100 && n <= 3199) || (n >= 7000 && n <= 8499) || (n >= 9000 && n <= 9799)
  if (l === 13) return /^C\d{3}$/.test(tail)
  if (l === 14) return n >= 1500 && n <= 1799
  if (l === 15) return (n >= 3400 && n <= 3499) || (n >= 3975 && n <= 3999) || (n >= 8500 && n <= 8899)
  if (l === 16) return (n >= 1000 && n <= 1199) || (n >= 1800 && n <= 1989)
  if (l === 17) return (n >= 1400 && n <= 1499) || (n >= 4600 && n <= 4799) || (n >= 4900 && n <= 4999) ||
    (n >= 3200 && n <= 3299) || (n >= 4500 && n <= 4599) || (n >= 4800 && n <= 4899) || (n >= 6500 && n <= 6989)
  if (l === 18) return (n >= 2300 && n <= 2499) || (n >= 3500 && n <= 3799)
  if (l === 134) return /^P\d{3}$/.test(tail) || (n >= 9800 && n <= 9899)
  return true
}

const EXCLUDED_WAGE_LINES = new Set([
  20, 23, 40, 41, 42, 45, 46, 94, 95, 98, 99, 100, 101,
  105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 190, 191, 192, 193, 194,
])

export function sChecks(
  cms: CmsView,
  { fyb, fye }: Pick<Header, 'fyb' | 'fye'>,
  sheet: (name: string, part: string, inst?: string) => Reader,
  fail: (code: keyof typeof sTitles, target: Field, ...related: Field[]) => void,
) {
  const s = sheet('S-2', 'I')
  const s2ii = sheet('S-2', 'II')
  const stats = sheet('S-3', 'I')
  const wage = sheet('S-3', 'II')
  const wage3 = sheet('S-3', 'III')
  const wage4 = sheet('S-3', 'IV')
  const a = sheet('A', '0')
  const b1 = sheet('B-1', '0')
  const ea = sheet('E', 'A')
  const cah = s(105).flag === 'Y'
  const reh = s(3, 4).value === '12'
  const hospCcn = (s(3, 2).value ?? '').trim().toUpperCase()
  const hospNum = ccnNum(hospCcn)
  const isShortTerm = hospNum >= 1 && hospNum <= 879
  const isShortTerm899 = hospNum >= 1 && hospNum <= 899
  const isIppsAcute = s(3, 7).value === 'P' && !reh &&
    !(hospNum >= 2000 && hospNum <= 2299) && !(hospNum >= 3025 && hospNum <= 3099) && !(hospNum >= 4000 && hospNum <= 4499) &&
    !/^[STMR]$/.test(hospCcn[2] ?? '')

  // --- S-2 Part I Component Completeness & CCN Ranges (10350S, 12030S) ---
  const compRows = rowSet(cms, 'S-2', 'I').filter(l => {
    const f = Math.floor(l)
    return (f >= 3 && f <= 5) || (f >= 7 && f <= 10) || (f >= 12 && f <= 19)
  })
  for (const l of compRows) {
    const f = Math.floor(l)
    const name = s(l, 1)
    const ccn = s(l, 2)
    const cbsa = s(l, 3)
    const ptype = s(l, 4)
    const cert = s(l, 5)
    const payCols = [14, 18, 19].includes(f) ? [] : [6, 7, 8]
    const anyDetail = [2, 3, 4, 5, ...payCols].some(c => s(l, c).value !== null)
    if (name.value?.trim()) {
      const missingBasic = !ccn.value || !cbsa.value || !ptype.value || !cert.value
      const badPay = payCols.some(c => {
        const v = s(l, c).value
        return v !== null && !['P', 'T', 'O', 'N'].includes(v)
      })
      if (missingBasic || badPay) fail('10350S', name, ccn, cbsa, ptype, cert)
    } else if (anyDetail) {
      fail('10350S', name, ccn)
    }
    if (ccn.value && !validCcnForLine(l, ccn.value)) fail('12030S', ccn)
  }
  const opo = s(134, 2)
  if (opo.value && !validCcnForLine(134, opo.value)) fail('12030S', opo)

  // --- S-2 Status, DSH, SCH/MDH, VBP/HRRP, All-Inclusive, Teaching (10600S–12980S) ---
  if (cah && s(56, 1).flag === 'Y') fail('10600S', s(56, 1), s(105, 1))
  if (fye >= '2012-06-30' && s(22, 1).flag === 'Y' && isShortTerm && s(23, 1).value === '3') {
    const l24 = total(range(1, 6).map(c => s(24, c).n))
    const s3Med = total([1, 2, 8, 9, 10, 11, 12, 13, 32].map(l => stats(l, 7).n))
    if (!l24.eq(s3Med)) fail('12008S', s(24, 1), stats(1, 7))
  }
  if (fye >= '2012-06-30' && hospNum >= 3025 && hospNum <= 3099 && stats(1, 7).n.gt(0)) {
    if (!total(range(1, 6).map(c => s(25, c).n)).gt(0)) fail('12010S', s(25, 1), stats(1, 7))
  }
  if (fye >= '2014-10-01') {
    const hasSubFqhc = rowSet(cms, 'S-2', 'I').some(l => l > 16 && l < 17 && s(l, 2).value !== null)
    if (hasSubFqhc) {
      const s11i = sheet('S-11', 'I')
      if ((s11i(8, 1).flag !== null && s11i(8, 1).flag !== 'N') || cms.cells('S-11', 'II').length > 0) {
        fail('12013S', s11i(8, 1), s(16.01, 2))
      }
    }
  }
  if (fye >= '2012-06-30' && stats(17, 7).n.gt(0) && !total(range(1, 6).map(c => s(25, c).n)).gt(0)) {
    fail('12015S', s(25, 1), stats(17, 7))
  }
  if (fye >= '2020-11-30' && s(26, 1).value === '2' && s(27, 1).value === '2' && s(45, 2).flag && s(45, 2).flag !== 'N') {
    fail('12040S', s(45, 2), s(26, 1), s(27, 1))
  }

  // SCH (12050S) and MDH (12100S, 12105S)
  const schCount = s(35, 1)
  const schDateRows = rowSet(cms, 'S-2', 'I').filter(l => Math.floor(l) === 36)
  if (schCount.value !== null && !['0', '1', '2'].includes(schCount.value.trim())) {
    fail('12050S', schCount)
  } else if (schCount.n.gt(0)) {
    const filled = schDateRows.filter(l => s(l, 1).value || s(l, 2).value)
    const bad = !schCount.n.eq(filled.length) || filled.some(l => {
      const d1 = toIso(s(l, 1).value), d2 = toIso(s(l, 2).value)
      return !d1 || !d2 || d1 < fyb || d2 > fye || d2 < d1
    })
    if (bad) fail('12050S', schCount, s(36, 1), s(36, 2))
  } else if (schDateRows.some(l => s(l, 1).value || s(l, 2).value)) {
    fail('12050S', schCount, s(36, 1))
  }

  const mdhCount = s(37, 1)
  const mdhDateRows = rowSet(cms, 'S-2', 'I').filter(l => Math.floor(l) === 38)
  if (mdhCount.n.gt(0)) {
    const filled = mdhDateRows.filter(l => s(l, 1).value || s(l, 2).value)
    const bad = !filled.length || filled.some(l => {
      const d1 = toIso(s(l, 1).value), d2 = toIso(s(l, 2).value)
      return !d1 || !d2 || d1 < fyb || d2 > fye || d2 < d1
    })
    if (bad) fail('12100S', mdhCount, s(38, 1), s(38, 2))
  } else if (mdhDateRows.some(l => s(l, 1).value || s(l, 2).value)) {
    fail('12100S', mdhCount, s(38, 1))
  }
  if (fyb >= '2017-10-01' && s(37.01, 1).value !== null) fail('12105S', s(37.01, 1))

  // HRRP (12110S) and HVBP (12115S)
  if (fye >= '2022-07-01' && cms.cells('E', 'A').length > 0) {
    const hrrpAny = !ea(70.96).n.isZero() || !ea(70.97).n.isZero() || !ea(70.98).n.isZero()
    if ((s(39, 1).flag === 'N' && s(39, 2).flag === 'N' && hrrpAny) ||
      ((s(39, 1).flag === 'Y' || s(39, 2).flag === 'Y') && !hrrpAny && s(39, 1).flag !== 'N' && s(39, 2).flag !== 'N')) {
      fail('12110S', s(39, 1), ea(70.96), ea(70.97), ea(70.98))
    }
    const hvbpPos = ea(70.99).n.gt(0)
    if (s(40, 1).flag === 'N' && s(40, 2).flag === 'N' && !ea(70.99).n.isZero()) fail('12115S', ea(70.99), s(40, 1))
    if ((s(40, 1).flag === 'Y' || s(40, 2).flag === 'Y') && !hvbpPos) fail('12115S', ea(70.99), s(40, 1))
  }

  // FQHC M vs N (12125S)
  if (fyb >= '2014-10-01' && a(89, 7).n.gt(0) && s(16, 7).value === 'P' && sheet('S-11', 'III')(4, 2).n.gt(0)) {
    const hasOldM = cms.instances('M-1', '0').some(i => codeOf('M-1', '0', i)[3] === 'Q')
    const hasN = cms.cells('N-1', '0').length > 0 && cms.cells('N-2', '0').length > 0
    if (hasOldM || !hasN) fail('12125S', a(89, 7), s(16, 7))
  }

  if (s(115, 1).flag === 'Y' && !['A', 'B', 'E'].includes(s(115, 2).value ?? '')) fail('12150S', s(115, 2), s(115, 1))
  if (s(47, 2).flag === 'Y' && !s(48, 2).value) fail('12200S', s(48, 2), s(47, 2))
  if (s(90, 2).flag === 'Y') {
    const days19 = stats(2, 7).n.plus(stats(14, 7).n)
    const disch19 = stats(2, 14).n.plus(stats(14, 14).n)
    if (!days19.gt(0) || !disch19.gt(0)) fail('12300S', stats(14, 7), stats(14, 14), s(90, 2))
  }
  if (isShortTerm && s(3, 7).value === 'P' && !reh) {
    for (const l of rowSet(cms, 'S-3', 'II').filter(r => r >= 1 && r < 44)) {
      if (wage(l, 5).n.lt(0)) { fail('12450S', wage(l, 5)); break }
    }
  }
  if (fye >= '2019-12-31') {
    const e3ii = sheet('E-3', 'II')
    if ((s(71, 1).flag === 'Y' || s(71, 2).flag === 'Y') && s(56, 1).flag !== 'Y') fail('12535S', s(56, 1), s(71, 1))
    if (s(71, 1).flag === 'N' && s(71, 2).flag === 'N' && [4, 5, 6, 7].some(l => !e3ii(l, 1).n.isZero())) {
      fail('12535S', e3ii(4, 1), s(71, 1))
    }
    const e3iii = sheet('E-3', 'III')
    if ((s(76, 1).flag === 'Y' || s(76, 2).flag === 'Y') && s(56, 1).flag !== 'Y') fail('12536S', s(56, 1), s(76, 1))
    if (s(76, 1).flag === 'N' && s(76, 2).flag === 'N' && [5, 6, 7, 8].some(l => !e3iii(l, 1).n.isZero())) {
      fail('12536S', e3iii(5, 1), s(76, 1))
    }
  }
  if (s(75, 1).flag === 'Y' && s(3, 7).value !== 'P' && s(5, 7).value !== 'P') fail('12550S', s(75, 1), s(3, 7), s(5, 7))
  if (s(75, 1).flag === 'N' && ((hospNum >= 3025 && hospNum <= 3099) || s(5, 2).value !== null)) fail('12550S', s(75, 1), s(5, 2))
  if (hospNum >= 2000 && hospNum <= 2299 && s(80, 1).flag !== 'Y') fail('12600S', s(80, 1), s(3, 2))
  if (s(120, 1).flag === 'Y' && ea(4, 1).n.gt(100) && fyb <= '2012-03-01' && fye >= '2012-03-01') {
    const dv = sheet('D', 'V')
    const dvSum = total(range(50, 98).map(l => dv(l, 2.01).n))
    if (!dvSum.gt(0)) fail('12660S', dv(50, 2.01), s(120, 1))
  }
  if (fye >= '2015-12-31' && s(140, 1).flag === 'Y' && s(140, 2).value) {
    const mac = (s(141, 3).value ?? '').trim()
    if (!/^\d{5}$/.test(mac) || mac === '00000') fail('12830S', s(141, 3), s(140, 1))
  }
  if (fye < '2019-10-01' && cms.cells('S-7', '0').length > 0) {
    const s7 = sheet('S-7', '0')
    if ((s7(1, 1).flag === 'Y') !== stats(19, 6).n.isZero()) fail('12900S', s7(1, 1), stats(19, 6))
    if (s7(2, 1).flag === 'N' && !stats(5, 6).n.isZero()) fail('12900S', s7(2, 1), stats(5, 6))
    const s7Rows = rowSet(cms, 'S-7', '0').filter(l => l >= 3 && l <= 199)
    if (!total(s7Rows.map(l => s7(l, 2).n)).eq(stats(19, 6).n)) fail('13400S', s7(3, 2), stats(19, 6))
    if (!cah && !total(s7Rows.map(l => s7(l, 3).n)).eq(stats(5, 6).n.plus(stats(5, 6.01).n))) {
      fail('13400S', s7(3, 3), stats(5, 6))
    }
  }
  if (fye >= '2012-06-30' && s(105, 1).flag === 'N' && s2ii(9, 1).flag === 'Y') {
    const hasE4 = cms.cells('E-4', '0').length > 0
    const irCost = a(21, 7).n.plus(a(22, 7).n)
    if (s(56, 1).flag !== 'Y' || !irCost.gt(0)) {
      fail('12905S', s2ii(9, 1), s(56, 1), a(21, 7))
    } else if (fyb >= '2020-12-27') {
      if (s(57, 1).flag !== 'Y' || !hasE4) fail('12905S', s(57, 1), s2ii(9, 1))
    } else if (s(57, 1).flag === 'Y' && s(57, 2).flag === 'N') {
      if (hasE4) fail('12905S', s(57, 1), s(57, 2))
    } else if ((s(57, 1).flag === 'N' || (s(57, 1).flag === 'Y' && s(57, 2).flag === 'Y')) && !hasE4) {
      fail('12905S', s(57, 1), s2ii(9, 1))
    }
  }
  if (s(167, 1).flag === 'Y' && (fyb < '2016-10-01' || hospCcn.startsWith('40'))) {
    if (!toIso(s(170, 1).value) || !toIso(s(170, 2).value)) fail('12950S', s(170, 1), s(170, 2), s(167, 1))
  }
  if (fyb >= '2023-01-01') {
    if (reh) {
      for (const l of [1, 5, 6]) {
        for (const c of range(1, 8)) if (!stats(l, c).n.isZero()) { fail('12975S', stats(l, c), s(3, 4)); break }
      }
    }
    if (stats(15.1, 4).n.gt(0) !== stats(15.1, 8).n.gt(0)) fail('12980S', stats(15.1, 4), stats(15.1, 8))
  }

  // --- S-3 Part II/III/IV Wage Index Edits (13000S–13275S, 21250S) ---
  if (isIppsAcute && cms.cells('S-3', 'II').length > 0) {
    const wRows = rowSet(cms, 'S-3', 'II').filter(l => l >= 1 && l < 44)
    for (const l of wRows) {
      if (wage(l, 2).n.plus(wage(l, 3).n).lt(0)) { fail('13000S', wage(l, 2), wage(l, 3)); break }
    }
    const a21 = total(rowSet(cms, 'A', '0').filter(l => Math.floor(l) === 21).map(l => a(l, 1).n))
    if (!wage(7, 2).n.eq(a21)) fail('13050S', wage(7, 2), a(21, 1))

    // A-6 salary reclassifications across all A-6 instances by target line
    const a6Sal = (pred: (line: number) => boolean) => {
      let net = ZERO
      for (const inst of cms.instances('A-6', '0')) {
        const a6 = sheet('A-6', '0', inst)
        for (const l of rowSet(cms, 'A-6', '0', inst)) {
          if (l >= 100) continue
          if (pred(Math.floor(a6(l, 3).n.toNumber()))) net = net.plus(a6(l, 4).n)
          if (pred(Math.floor(a6(l, 7).n.toNumber()))) net = net.minus(a6(l, 8).n)
        }
      }
      return net
    }
    const snfSal = total(rowSet(cms, 'A', '0').filter(l => Math.floor(l) === 44).map(l => a(l, 1).n)).plus(a6Sal(n => n === 44))
    if (!wage(9, 2).n.plus(wage(9, 3).n).eq(snfSal)) fail('13100S', wage(9, 2), a(44, 1))

    const exclA = total(rowSet(cms, 'A', '0').filter(l => EXCLUDED_WAGE_LINES.has(Math.floor(l))).map(l => a(l, 1).n))
    const exclSal = exclA.plus(a6Sal(n => EXCLUDED_WAGE_LINES.has(n)))
    if (!wage(10, 2).n.plus(wage(10, 3).n).eq(exclSal)) fail('13150S', wage(10, 2), wage(10, 3))

    if (!wage(17, 2).n.plus(wage(17, 3).n).gt(0)) fail('13200S', wage(17, 2), wage(17, 3))

    const denom = wage(1, 5).n.minus(total([2, 3, 5, 6, 7, 8].map(l => wage(l, 5).n)))
    const exclRatio = denom.gt(0) ? wage(9, 5).n.plus(wage(10, 5).n).div(denom) : ZERO
    for (const l of wRows) {
      const f = Math.floor(l)
      if ((f >= 1 && f <= 16) || (f >= 26 && f <= 43 && exclRatio.gte('0.15'))) {
        if (wage(l, 2).n.plus(wage(l, 3).n).gt(0) && !wage(l, 5).n.gt(0)) {
          fail('13250S', wage(l, 5), wage(l, 2))
          break
        }
      }
    }
    if (fye >= '2017-09-30') {
      const w4l25 = total(rowSet(cms, 'S-3', 'IV').filter(l => Math.floor(l) === 25).map(l => wage4(l, 1).n))
      if (fyb >= '2018-10-01') {
        if (!wage(18, 4).n.isZero() || !w4l25.isZero()) fail('13255S', wage(18, 4), wage4(25, 1))
      } else if (!wage(18, 4).n.eq(w4l25)) {
        fail('13255S', wage(18, 4), wage4(25, 1))
      }
    }
    if (fye >= '2018-09-30') {
      const l14Bad = fyb >= '2015-10-01'
        ? [2, 3, 4, 5, 6].some(c => !wage(14, c).n.isZero())
        : [14.01, 14.02].some(l => [2, 3, 4, 5, 6].some(c => !wage(l, c).n.isZero()))
      if (l14Bad) fail('13260S', wage(14, 2))
      const l8Bad = fyb >= '2015-10-01'
        ? !wage4(8, 1).n.isZero()
        : [8.01, 8.02, 8.03].some(l => !wage4(l, 1).n.isZero())
      if (l8Bad) fail('13270S', wage4(8, 1))
      if (cms.cells('S-3', 'III').length > 0 && (!wage3(1, 4).n.gt(0) || !wage3(1, 5).n.gt(0))) {
        fail('13267S', wage3(1, 4), wage3(1, 5))
      }
    }
    if (fye >= '2019-12-31') {
      const l16Bad = fyb >= '2017-10-01'
        ? !wage(16, 2).n.isZero() || !wage(16, 3).n.isZero() || !wage(16, 5).n.isZero()
        : [16.01, 16.02].some(l => !wage(l, 2).n.isZero() || !wage(l, 3).n.isZero() || !wage(l, 5).n.isZero())
      if (l16Bad) fail('13265S', wage(16, 2))
    }
    if (isShortTerm899 && cms.cells('S-3', 'IV').length > 0 && !wage4(24, 1).n.gt(0)) {
      fail('13275S', wage4(24, 1))
    }

    // 21250S (Level II): excluded hours >= 15% requires lines 26–43 if A col 1 > 0
    const denom21250 = wage(1, 5).n.minus(total([3, 5, 8].map(l => wage(l, 5).n)))
    if (denom21250.gt(0) && wage(9, 5).n.plus(wage(10, 5).n).div(denom21250).gte('0.15')) {
      for (const l of range(26, 43)) {
        if (a(l - 25, 1).n.gt(0) && wage(l, 2).value === null) { fail('21250S', wage(l, 2), a(l - 25, 1)); break }
      }
    }
  }

  // --- S-4 CBSA (13350S) ---
  for (const inst of cms.instances('S-4', '0')) {
    const s4 = sheet('S-4', '0', inst)
    for (const l of rowSet(cms, 'S-4', '0', inst).filter(r => Math.floor(r) === 20)) {
      const v = s4(l, 1).value?.trim()
      if (v && !/^[A-Z0-9]{5}$/i.test(v)) fail('13350S', s4(l, 1))
    }
  }

  // --- S-5 Dialysis (13375S, 13376S, 13377S, 13380S, 13385S) ---
  if (cms.cells('S-5', '0').length > 0) {
    const s5 = sheet('S-5', '0')
    if (fye >= '2012-06-30') {
      for (const [l1, l2] of [[13, 15], [14, 16], [17, 19], [18, 20]]) {
        if (s5(l1, 1).n.gt(0) !== s5(l2, 1).n.gt(0)) fail('13375S', s5(l1, 1), s5(l2, 1))
      }
      if ((s5(13, 1).n.gt(0) || s5(17, 1).n.gt(0)) && !a(74, 7).n.gt(0)) fail('13375S', a(74, 7), s5(13, 1))
      if ((s5(14, 1).n.gt(0) || s5(18, 1).n.gt(0)) && !a(94, 7).n.gt(0)) fail('13375S', a(94, 7), s5(14, 1))
    }
    if (fye >= '2013-01-01') {
      const l22Rows = rowSet(cms, 'S-5', '0').filter(l => Math.floor(l) === 22)
      for (const l of l22Rows) {
        if (s5(l, 2).n.gt(0) !== s5(l, 4).n.gt(0)) fail('13376S', s5(l, 2), s5(l, 4))
        if (s5(l, 3).n.gt(0) !== s5(l, 5).n.gt(0)) fail('13376S', s5(l, 3), s5(l, 5))
      }
      if (total(l22Rows.map(l => s5(l, 2).n)).gt(0) && !a(74, 7).n.gt(0)) fail('13376S', a(74, 7), s5(22, 2))
      if (total(l22Rows.map(l => s5(l, 3).n)).gt(0) && !a(94, 7).n.gt(0)) fail('13376S', a(94, 7), s5(22, 3))
    }
    if (fyb >= '2012-10-01') {
      for (const l of [10.01, 10.02]) {
        if (!['Y', 'N'].includes(s5(l, 1).flag ?? '')) fail('13377S', s5(l, 1))
      }
      if (s5(10.02, 1).flag === 'N') {
        const ok2 = /^[1-4]$/.test(s5(10.03, 2).value ?? '')
        const isCalYear = fyb.endsWith('-01-01') && fye.endsWith('-12-31') && fyb.slice(0, 4) === fye.slice(0, 4)
        const ok1 = isCalYear || /^[1-4]$/.test(s5(10.03, 1).value ?? '')
        if (!ok2 || !ok1) fail('13380S', s5(10.03, 2), s5(10.03, 1), s5(10.02, 1))
      }
    }
    if (fye >= '2016-09-30' && s5(10.01, 1).flag === 'Y') {
      const l23Sum = total(rowSet(cms, 'S-5', '0').filter(l => Math.floor(l) === 23).map(l => s5(l, 2).n))
      const i4Sum = sheet('I-4', '0')(12, 1).n.plus(sheet('I-4', '0', instFor('I-4', '0', 'I4H0010'))(12, 1).n)
      if (!l23Sum.eq(i4Sum)) fail('13385S', s5(23, 2), sheet('I-4', '0')(12, 1))
    }
  }

  // --- S-8 RHC (13450S) ---
  for (const inst of cms.instances('S-8', '0')) {
    const s8 = sheet('S-8', '0', inst)
    if (s8(13, 1).flag === 'N') {
      const l14Has = rowSet(cms, 'S-8', '0', inst).some(l => Math.floor(l) === 14 && (s8(l, 1).value !== null || s8(l, 2).value !== null))
      if (s8(13, 2).value !== null || l14Has) fail('13450S', s8(13, 1), s8(13, 2))
    }
  }

  // --- S-9 Hospice vs O-1 through O-4 (13705S–13735S) ---
  if (fyb >= '2015-10-01') {
    for (const inst of cms.instances('S-9', '0')) {
      if (!cms.cells('S-9', '0', inst).length) continue
      const id = codeOf('S-9', '0', inst).slice(2, 3)
      const s9 = sheet('S-9', '0', inst)
      const o1 = sheet('O-1', '0', instFor('O-1', '0', `O1${id}0000`))
      const o2 = sheet('O-2', '0', instFor('O-2', '0', `O2${id}0000`))
      const o3 = sheet('O-3', '0', instFor('O-3', '0', `O3${id}0000`))
      const o4 = sheet('O-4', '0', instFor('O-4', '0', `O4${id}0000`))
      if (s9(10, 4).n.gt(0) !== o1(100, 7).n.gt(0)) fail('13705S', s9(10, 4), o1(100, 7))
      if (s9(11, 4).n.gt(0) !== o2(100, 7).n.gt(0)) fail('13710S', s9(11, 4), o2(100, 7))
      if (s9(12, 4).n.gt(0) !== o3(100, 7).n.gt(0)) fail('13715S', s9(12, 4), o3(100, 7))
      if (s9(13, 4).n.gt(0) !== o4(100, 7).n.gt(0)) fail('13720S', s9(13, 4), o4(100, 7))
      for (const c of [1, 2, 3]) {
        if (s9(15, c).n.gt(s9(12, c).n)) { fail('13725S', s9(15, c), s9(12, c)); break }
      }
      for (const c of [1, 2, 3]) {
        if (s9(16, c).n.gt(s9(13, c).n)) { fail('13730S', s9(16, c), s9(13, c)); break }
      }
      if ((s9(15, 4).n.gt(0) && !o3(25, 7).n.gt(0)) || (s9(16, 4).n.gt(0) && !o4(25, 7).n.gt(0))) {
        fail('13735S', s9(15, 4), o3(25, 7), o4(25, 7))
      }
    }
  }

  // --- Level II S-series (20201S, 20325S, 21150S) ---
  if (fye >= '2024-01-01' && s(113, 1).flag === 'Y' && cms.cells('E', 'A').length > 0) {
    const chartE = [ea, sheet('E', 'A', instFor('E', 'A', 'E00H18A'))]
    const drg = total(chartE.flatMap(x => [x(1.01).n, x(1.02).n]))
    const out = total(chartE.map(x => x(2).n))
    if (!drg.gt(0) || drg.lte(out)) fail('20201S', ea(1.01), ea(2))
  }
  if (fye >= '2021-04-30' && !cah && s(26, 1).value === '1' && s(27, 1).value === '2' && !sheet('L', 'I')(1, 1.01).n.gt(0)) {
    fail('20325S', sheet('L', 'I')(1, 1.01), s(26, 1), s(27, 1))
  }
  if (cms.cells('B-1', '0').length > 0) {
    const s3Ftes = total([14, ...range(16, 26)].map(l => stats(l, 9).n))
    const b1IrLines = [...range(30, 46), 88, 89, 94, 99, 115, 116]
    const b1IrStats = total(b1IrLines.flatMap(l => [b1(l, 21).n, b1(l, 22).n]))
    if (s3Ftes.gt(0) !== b1IrStats.gt(0)) fail('21150S', stats(14, 9), b1(30, 21))
  }
}
