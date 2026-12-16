// PRM-II Ch. 40 §4095 Table 6 checks for Schedules D and E.
import type { CmsView } from '../cmsView'
import { type Dec } from '../decimal'
import type { Header } from '../types'
import { codeOf, componentOf, instFor, total } from './ctx'

export const reimbursementTitles = {
  '10050D': 'Report D-3 inpatient ancillary costs when Medicare days and D/IV pass-through costs are positive',
  '10150D': 'Reconcile D-1 Part IV line 87 observation bed days with S-3 Part I line 28',
  '10200D': 'Reconcile D-1 Part I swing-bed SNF days with S-3 line 5',
  '10201D': 'Reconcile D-1 Part I swing-bed NF days with S-3 line 6',
  '10205D': 'Reconcile PARHM and hospital D-1 Part I swing-bed SNF days with S-3 line 5',
  '10206D': 'Reconcile CHART and hospital D-1 Part I swing-bed SNF days with S-3 line 5',
  '10250D': 'Reconcile D-1 Part I Medicare swing-bed SNF days with S-3 line 5 column 6',
  '10255D': 'Reconcile PARHM and hospital D-1 Medicare swing-bed SNF days with S-3 line 5',
  '10256D': 'Reconcile CHART and hospital D-1 Medicare swing-bed SNF days with S-3 line 5',
  '10300D': 'D-2 Part I line 28 column 1 must equal 100% when provider-based physician percentages are reported',
  '10350D': 'Combined D-1 line 85 and E-2 line 7 swing-bed/SNF adjustments cannot exceed |A-8 line 25|',
  '10400D': 'Use consistent swing-bed rates across Title V, XVIII and XIX D-1 worksheets',
  '10450D': 'Match S-3 Medicare inpatient days to D-3 column 2 inpatient routine charges',
  '10451D': 'Match PARHM S-3 Medicare inpatient days to PARHM D-3 column 2 routine charges',
  '10452D': 'Match CHART S-3 Medicare inpatient days to CHART D-3 column 2 routine charges',
  '10460D': 'Zero D-3 line 77 column 2 for periods beginning on or after 10/01/2020',
  '10500D': 'Enter transplant certification dates on S-2 lines 126–132 when D-4 is completed',
  '10505D': 'Report D-4 organ acquisition counts on lines 70–73 when line 62 column 2 is positive',
  '10540D': 'Use allowable Worksheet A cost center line numbers on D-5 Part III column 1',
  '10545D': 'Zero D Part III column 3 and D Part IV column 4 for periods beginning on or after 12/27/2020',
  '10550D': 'Reconcile S-2 line 60 with D Part III columns 1–2 and D Part IV columns 2–3',
  '10560D': 'Omit Worksheet D-5 when S-2 line 58 is N',
  '10000E': 'Reconcile S-2 line 22 DSH eligibility with E Part A lines 32–34',
  '10001E': 'Reconcile CHART S-2 line 22 DSH eligibility with E Part A lines 32–34',
  '10005E': 'Report E Part A lines 35.02 and 36 when S-2 line 22 is Y and Factor 3 is positive',
  '10006E': 'Reconcile CHART S-2 line 22 with E Part A lines 35.02 and 36',
  '10010E': 'Complete E Part A lines 35 and 35.01 columns 1 and 2 per S-2 line 22.01',
  '10060E': 'Zero E Part A line 1 and report lines 1.01/1.02 when Medicare days are positive',
  '10061E': 'Zero CHART E Part A line 1 and report lines 1.01/1.02 when Medicare days are positive',
  '10080E': 'Leave E Part A column 1 lines 35–35.03 blank when period overlaps 10/01/2013',
  '10170E': 'Reconcile S-2 lines 35/37 SCH/MDH status with E Part A line 48',
  '10171E': 'Reconcile CHART S-2 lines 35/37 SCH/MDH status with E Part A line 48',
  '10180E': 'E-3 Part IV lines 1.01 through 1.04 must sum to line 1',
  '10200E': 'Reconcile IRF PPS status on S-2 line 75 with E-3 Part III line 1',
  '10225E': 'Zero NAHE managed care payment lines on E and E-3 when S-2 line 60 is N',
  '10226E': 'Zero NAHE managed care payments for IPF/IRF subproviders on E-3 Parts II and III',
  '10235E': 'Reconcile S-3 Part I lines 2–4 Medicare days with E-4 line 26 when S-2 line 56 column 2 is Y',
  '10250E': 'Reconcile IRF teaching status on S-2 line 76 with E-3 Part III line 5',
  '10300E': 'Reconcile IRF new teaching program on S-2 line 76 with E-3 Part III line 8',
  '10350E': 'Zero E-3 Part III line 8 when S-2 line 76 column 1 is Y and column 2 is N',
  '10400E': 'Report E-3 Part III line 6 when line 7 is positive and S-2 line 76 columns 1–2 are N',
  '10450E': 'Reconcile LTCH PPS status on S-2 lines 80 and 87 with E-3 Part IV line 1',
  '10455E': 'Report E-3 Part I line 1 for extended neoplastic disease care hospitals',
  '10500E': 'Reconcile IPF PPS status on S-2 line 70 with E-3 Part II line 1',
  '10600E': 'Report E-3 Part II line 4 for IPF teaching hospitals',
  '10650E': 'Report E-3 Part II line 7 for IPF new teaching programs',
  '10700E': 'Zero E-3 Part II line 7 when S-2 line 71 column 1 is Y and column 2 is N',
  '10750E': 'Report E-3 Part II line 5 when line 6 is positive and S-2 line 71 columns 1–2 are N',
  '20050D': 'Report general inpatient routine charges on D-1 line 28 when inpatient days are positive',
  '20100D': 'Reconcile D-4 Part III line 66 with Part IV lines 76–80',
  '20125D': 'Reconcile D-4 Part III line 62 usable organs with Part IV lines 74 and 83',
  '20150D': 'Reconcile organ acquisition costs on B Part I lines 105–112 with D-4 Part IV lines 70–73',
  '20200D': 'Reconcile D-4 Part IV organ counts on lines 70–73 with lines 75–83',
  '20250D': 'Report E-4 line 6 resident FTEs when D-5 Part IV line 20 or 21 is positive',
}

interface Field { address: string; value: string | null; flag: string | null; n: Dec }
type Reader = (line: number, col?: number) => Field
const range = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, i) => i + first)
const sum = (get: Reader, lines: number[], col = 1) => total(lines.map(l => get(l, col).n))
const rowSet = (cms: CmsView, sheet: string, part: string, inst = '') =>
  [...new Set(cms.cells(sheet, part, inst).map(([l]) => +l))].filter(n => !Number.isNaN(n)).sort((a, b) => a - b)

function isValidD5Line(l: number): boolean {
  const n = Math.floor(l)
  return (n >= 4 && n <= 41) || n === 43 || (n >= 50 && n <= 78) ||
    (n >= 90 && n <= 99) || n === 102 || (n >= 105 && n <= 111) || n === 115
}

const D4_ORGAN_LINES: Record<string, [number, number]> = {
  K: [126, 105], H: [127, 106], L: [128, 107], U: [129, 108], P: [130, 109], I: [131, 110], S: [132, 111],
}

export function reimbursementChecks(
  cms: CmsView,
  { fyb, fye }: Pick<Header, 'fyb' | 'fye'>,
  sheet: (name: string, part: string, inst?: string) => Reader,
  fail: (code: keyof typeof reimbursementTitles, target: Field, ...related: Field[]) => void,
) {
  const s = sheet('S-2', 'I')
  const stats = sheet('S-3', 'I')
  const b = sheet('B', 'I')
  const d1 = sheet('D-1', 'I')
  const d3 = sheet('D-3', '0')
  const d4i = sheet('D', 'IV')
  const d3i = sheet('D', 'III')
  const ea = sheet('E', 'A')
  const e4 = sheet('E-4', '0')
  const cah = s(105).flag === 'Y'
  const parhm = s(112).flag === 'Y'
  const chart = s(113).flag === 'Y'

  // --- D-3 & D/IV Ancillary Costs (10050D, 10460D) ---
  if (stats(14, 6).n.plus(stats(14, 6.01).n).gt(0) && d4i(200, 11).n.gt(0) && s(115).flag === 'N' && !d3(200, 3).n.gt(0)) {
    fail('10050D', d3(200, 3), stats(14, 6), d4i(200, 11))
  }
  if (fyb >= '2020-10-01') {
    for (const inst of cms.instances('D-3', '0')) {
      const x = sheet('D-3', '0', inst)
      if (!x(77, 2).n.isZero()) fail('10460D', x(77, 2))
    }
  }

  // --- D-1 Observation & Swing-Bed Days (10150D, 10200D, 10201D, 10205D, 10206D, 10250D, 10255D, 10256D) ---
  const d1Present = cms.cells('D-1', 'I').length > 0
  if (d1Present) {
    if (!d1(87, 1).n.eq(stats(28, 8).n)) fail('10150D', d1(87, 1), stats(28, 8))
    const snfTotal = d1(5, 1).n.plus(d1(6, 1).n)
    const snfMed = d1(10, 1).n.plus(d1(11, 1).n)
    if (!parhm && !chart) {
      if (!snfTotal.eq(stats(5, 8).n) || snfMed.gt(snfTotal)) fail('10200D', d1(5, 1), d1(10, 1), stats(5, 8))
      if (!snfMed.eq(stats(5, 6).n)) fail('10250D', d1(10, 1), stats(5, 6))
    }
    if (fye >= '2022-02-28' && !d1(7, 1).n.plus(d1(8, 1).n).eq(stats(6, 8).n)) {
      fail('10201D', d1(7, 1), stats(6, 8))
    }
    if (parhm && fye >= '2019-01-29') {
      const d1p = sheet('D-1', 'I', instFor('D-1', 'I', 'D10S181'))
      const pMed = d1p(10, 1).n.plus(d1p(11, 1).n)
      if (!snfTotal.eq(stats(5, 8).n) || snfMed.plus(pMed).gt(snfTotal)) fail('10205D', d1(5, 1), d1p(10, 1), stats(5, 8))
      if (!pMed.eq(stats(5, 6.01).n) || !snfMed.eq(stats(5, 6).n)) fail('10255D', d1p(10, 1), stats(5, 6.01), stats(5, 6))
    }
    if (chart && fye >= '2024-01-01') {
      const d1c = sheet('D-1', 'I', instFor('D-1', 'I', 'D10H181'))
      const cMed = d1c(10, 1).n.plus(d1c(11, 1).n)
      if (!snfTotal.eq(stats(5, 8).n) || snfMed.plus(cMed).gt(snfTotal)) fail('10206D', d1(5, 1), d1c(10, 1), stats(5, 8))
      if (!cMed.eq(stats(5, 6.01).n) || !snfMed.eq(stats(5, 6).n)) fail('10256D', d1c(10, 1), stats(5, 6.01), stats(5, 6))
    }
  }

  // --- D-1 Across Titles & SNF/NF Adjustments (10350D, 10400D, 20050D) ---
  const allD1 = cms.instances('D-1', 'I')
  const snfNfD1 = allD1.filter(i => ['D', 'E', 'F', 'G'].includes(componentOf('D-1', 'I', i)))
  const d1L85 = total(snfNfD1.map(i => sheet('D-1', 'I', i)(85, 1).n))
  const e2L7 = total(cms.instances('E-2', '0').map(i => sheet('E-2', '0', i)(7, 1).n))
  const a8L25 = sheet('A-8', '0')(25, 2)
  if ((d1L85.gt(0) || e2L7.gt(0)) && d1L85.plus(e2L7).gt(a8L25.n.abs())) {
    fail('10350D', a8L25, d1(85, 1))
  }
  if (!cah) {
    const hospD1 = allD1.filter(i => componentOf('D-1', 'I', i) === 'A' && sheet('D-1', 'I', i)(21, 1).n.gt(0))
    if (hospD1.length > 1) {
      const rateLines = [5, 6, 7, 8, 17, 18, 19, 20]
      const base = sheet('D-1', 'I', hospD1[0])
      if (rateLines.some(l => base(l, 1).n.gt(0))) {
        for (const inst of hospD1.slice(1)) {
          const other = sheet('D-1', 'I', inst)
          const diff = rateLines.find(l => !other(l, 1).n.eq(base(l, 1).n))
          if (diff !== undefined) { fail('10400D', other(diff, 1), base(diff, 1)); break }
        }
      }
    }
  }
  if (!['A', 'B', 'E'].includes(s(115, 2).value ?? '')) {
    for (const inst of allD1) {
      const x = sheet('D-1', 'I', inst)
      if (x(1, 1).n.gt(0) && x(3, 1).n.gt(0) && !x(28, 1).n.gt(0)) fail('20050D', x(28, 1), x(1, 1))
    }
  }

  // --- D-2 Physician Apportionment (10300D) ---
  const d2 = sheet('D-2', '0')
  if (cms.cells('D-2', '0').length) {
    const d2Sum = sum(d2, [...range(2, 8), ...range(10, 19), ...range(21, 26)], 1)
    if (d2Sum.gt(0) && !d2(28, 1).n.eq(100)) fail('10300D', d2(28, 1))
  }

  // --- S-3 Medicare Days vs D-3 Routine Charges (10450D, 10451D, 10452D) ---
  const routinePairs: [number, number][] = [[1, 30], [8, 31], [9, 32], [10, 33], [11, 34], [12, 35]]
  if (cms.cells('D-3', '0').length) {
    for (const [s3l, d3l] of routinePairs) {
      if (stats(s3l, 6).n.gt(0) !== d3(d3l, 2).n.gt(0)) fail('10450D', d3(d3l, 2), stats(s3l, 6))
    }
  }
  for (const [subCode, s3l, d3l] of [['D30B180', 16, 40], ['D30C180', 17, 41]] as const) {
    const inst = instFor('D-3', '0', subCode)
    if (cms.cells('D-3', '0', inst).length) {
      const subD3 = sheet('D-3', '0', inst)
      if (stats(s3l, 6).n.gt(0) !== subD3(d3l, 2).n.gt(0)) fail('10450D', subD3(d3l, 2), stats(s3l, 6))
    }
  }
  if (parhm && fye >= '2019-01-29') {
    const pD3 = sheet('D-3', '0', instFor('D-3', '0', 'D30S180'))
    for (const [s3l, d3l] of routinePairs) {
      if (stats(s3l, 6.01).n.gt(0) !== pD3(d3l, 2).n.gt(0)) fail('10451D', pD3(d3l, 2), stats(s3l, 6.01))
    }
  }
  if (chart && fye >= '2024-01-01') {
    const cD3 = sheet('D-3', '0', instFor('D-3', '0', 'D30H180'))
    for (const [s3l, d3l] of routinePairs) {
      if (stats(s3l, 6.01).n.gt(0) !== cD3(d3l, 2).n.gt(0)) fail('10452D', cD3(d3l, 2), stats(s3l, 6.01))
    }
  }

  // --- D-4 Organ Acquisition (10500D, 10505D, 20100D, 20125D, 20150D, 20200D) ---
  for (const inst of cms.instances('D-4', '0')) {
    if (!cms.cells('D-4', '0', inst).length) continue
    const d4 = sheet('D-4', '0', inst)
    const organKey = codeOf('D-4', '0', inst)[2]
    const meta = D4_ORGAN_LINES[organKey]
    const hasPart12 = range(1, 6).some(l => !d4(l, 1).n.isZero() || !d4(l, 3).n.isZero()) ||
      range(8, 40).some(l => !d4(l, 2).n.isZero())
    if (fye >= '2012-06-30' && hasPart12 && meta && !s(meta[0], 1).value) {
      fail('10500D', s(meta[0], 1), d4(1, 1))
    }
    const org7073 = total(range(70, 73).flatMap(l => [d4(l, 1).n, d4(l, 2).n]))
    if (fye >= '2014-06-30' && d4(62, 2).n.gt(0) && !org7073.gt(0)) {
      fail('10505D', d4(70, 1), d4(62, 2))
    }
    const org7680 = total(range(76, 80).flatMap(l => [d4(l, 1).n, d4(l, 2).n]))
    if (d4(66, 1).n.gt(0) !== org7680.gt(0)) fail('20100D', d4(66, 1), d4(76, 1))
    if (fyb >= '2014-10-01') {
      const usable = d4(74, 1).n.plus(d4(74, 2).n).minus(d4(83, 1).n).minus(d4(83, 2).n)
      if (!d4(62, 1).n.eq(usable)) fail('20125D', d4(62, 1), d4(74, 1), d4(83, 1))
    }
    if (meta && (b(meta[1], 26).n.gt(0) !== org7073.gt(0))) {
      fail('20150D', d4(70, 1), b(meta[1], 26))
    }
    const org7583 = total(range(75, 83).flatMap(l => [d4(l, 1).n, d4(l, 2).n]))
    if (!org7073.eq(org7583)) fail('20200D', d4(70, 1), d4(75, 1))
  }

  // --- D Part III/IV & D-5 (10540D, 10545D, 10550D, 10560D, 20250D) ---
  for (const inst of cms.instances('D-5', 'III')) {
    const d5iii = sheet('D-5', 'III', inst)
    for (const l of rowSet(cms, 'D-5', 'III', inst)) {
      const ref = d5iii(l, 1)
      if (ref.value && ref.n.gt(0) && !isValidD5Line(ref.n.toNumber())) fail('10540D', ref)
    }
  }
  if (fyb >= '2020-12-27') {
    for (const inst of cms.instances('D', 'III')) {
      const x = sheet('D', 'III', inst)
      for (const l of rowSet(cms, 'D', 'III', inst)) if (!x(l, 3).n.isZero()) { fail('10545D', x(l, 3)); break }
    }
    for (const inst of cms.instances('D', 'IV')) {
      const x = sheet('D', 'IV', inst)
      for (const l of rowSet(cms, 'D', 'IV', inst)) if (!x(l, 4).n.isZero()) { fail('10545D', x(l, 4)); break }
    }
  }
  if (fye >= '2012-06-30' && s(60).flag !== null) {
    const na = s(60).flag === 'N'
    const hasD34 = rowSet(cms, 'D', 'III').some(l => !d3i(l, 1).n.isZero() || !d3i(l, 2).n.isZero()) ||
      rowSet(cms, 'D', 'IV').some(l => !d4i(l, 2).n.isZero() || !d4i(l, 3).n.isZero())
    if (na === hasD34) fail('10550D', s(60), d3i(200, 1), d4i(200, 2))
  }
  if (s(58).flag === 'N') {
    const d5Parts = fye >= '2014-06-30' ? ['III', 'IV'] : ['I', 'II']
    if (d5Parts.some(p => cms.cells('D-5', p).length > 0)) fail('10560D', s(58), sheet('D-5', d5Parts[0])(1, 1))
  }
  if (fye >= '2014-06-30') {
    const d5iv = sheet('D-5', 'IV')
    if ((d5iv(20, 1).n.gt(0) || d5iv(21, 1).n.gt(0)) && !e4(6, 1).n.gt(0)) {
      fail('20250D', e4(6, 1), d5iv(20, 1), d5iv(21, 1))
    }
  }

  // --- E Part A (10000E, 10001E, 10005E, 10006E, 10010E, 10060E, 10061E, 10080E, 10170E, 10171E) ---
  const eaPresent = cms.cells('E', 'A').length > 0
  if (eaPresent) {
    const eaSet = [ea]
    if (parhm) eaSet.push(sheet('E', 'A', instFor('E', 'A', 'E00S18A')))
    if (chart) eaSet.push(sheet('E', 'A', instFor('E', 'A', 'E00H18A')))
    const sumE = (l: number, c = 1) => total(eaSet.map(x => x(l, c).n))
    const dshFlag = s(22).flag
    if (dshFlag === 'N') {
      if (!sumE(34).isZero()) fail(chart ? '10001E' : '10000E', ea(34), s(22))
      if (chart && fye >= '2024-01-01' && (!sumE(35.02, 1).isZero() || !sumE(35.02, 2).isZero() || !sumE(36).isZero())) {
        fail('10006E', ea(36), s(22))
      }
    } else if (dshFlag === 'Y') {
      if (!sumE(32).gt(0) || !sumE(33).gt(0) || !sumE(34).gt(0)) {
        fail(chart ? '10001E' : '10000E', ea(32), ea(33), ea(34), s(22))
      }
      const factor3Positive = sumE(35.02, 1).gt(0) || sumE(35.02, 2).gt(0) || sumE(35.03, 1).gt(0) || sumE(35.03, 2).gt(0)
      if (fyb >= '2013-10-01' && factor3Positive) {
        const has3502 = sumE(35.02, 1).gt(0) || sumE(35.02, 2).gt(0)
        if (!has3502 || !sumE(36).gt(0)) fail(chart ? '10006E' : '10005E', ea(36), ea(35.02), s(22))
        if (s(22.01, 1).flag === 'N' || s(22.01, 2).flag === 'N') {
          const overlaps = fyb < '2013-10-01' && fye >= '2013-10-01'
          if (overlaps) {
            if (!ea(35, 1).n.isZero() || !ea(35.01, 1).n.isZero() || !ea(35, 2).n.gt(0) || !ea(35.01, 2).n.gt(0)) {
              fail('10010E', ea(35, 2), ea(35.01, 2), s(22.01, 1))
            }
          } else if (!(sumE(35, 1).gt(0) || sumE(35, 2).gt(0)) || !(sumE(35.01, 1).gt(0) || sumE(35.01, 2).gt(0))) {
            fail('10010E', ea(35, 1), ea(35.01, 1), s(22.01, 1))
          }
        }
      }
    }
    if (fye >= '2013-10-01') {
      const medDays = stats(14, 6).n.plus(stats(14, 6.01).n)
      if (medDays.gt(0) && (!sumE(1).isZero() || !sumE(1.01).plus(sumE(1.02)).gt(0))) {
        fail(chart ? '10061E' : '10060E', ea(1), ea(1.01), ea(1.02))
      }
    }
    if (fyb < '2013-10-01' && fye >= '2013-10-01') {
      for (const l of [35, 35.01, 35.02, 35.03]) {
        if (ea(l, 1).value !== null) { fail('10080E', ea(l, 1)); break }
      }
    }
    const sch = s(35).n.gt(0) || (s(37.01).flag !== 'Y' && s(37).n.gt(0))
    const has48 = sumE(48).gt(0)
    if (has48 !== sch || (s(37.01).flag === 'Y' && !s(37).n.isZero())) {
      fail(chart ? '10171E' : '10170E', ea(48), s(35), s(37))
    }
  }

  // --- E-3 & E-4 Component Settlement Edits (10180E–10750E) ---
  const e3i = sheet('E-3', 'I')
  const e3ii = sheet('E-3', 'II')
  const e3iii = sheet('E-3', 'III')
  const e3iv = sheet('E-3', 'IV')
  const e3v = sheet('E-3', 'V')

  if (fye >= '2017-08-31' && cms.cells('E-3', 'IV').length) {
    const l1 = e3iv(1, 1).n
    const parts = total([1.01, 1.02, 1.03, 1.04].map(l => e3iv(l, 1).n))
    if ((l1.gt(0) || parts.gt(0)) && !parts.eq(l1)) fail('10180E', e3iv(1, 1), e3iv(1.01, 1))
  }
  if (fye >= '2018-09-30' && s(60).flag === 'N') {
    const naFields = [ea(53), e3i(1.01), e3ii(13), e3iii(14), e3iv(4), e3v(2)]
    for (const f of naFields) if (!f.n.isZero()) fail('10225E', f, s(60))
  }
  if (fye >= '2019-08-31') {
    if (s(4, 2).value && !e3ii(13).n.isZero()) fail('10226E', e3ii(13), s(4, 2))
    if (s(5, 2).value && !e3iii(14).n.isZero()) fail('10226E', e3iii(14), s(5, 2))
  }
  if (s(56, 2).flag === 'Y' && cms.cells('E-4', '0').length) {
    const s3a = total([2, 3, 4].map(l => stats(l, 6).n))
    const s3b = total([2, 3, 4].map(l => stats(l, 6.01).n))
    if (!s3a.eq(e4(26, 2).n) || !s3b.eq(e4(26, 2.01).n)) fail('10235E', e4(26, 2), stats(2, 6))
  }

  // IRF (E-3 Part III): 10200E, 10250E, 10300E, 10350E, 10400E
  const irfDays = stats(1, 6).n.gt(0) || stats(17, 6).n.gt(0)
  const isIrf = (s(3, 4).value === '5' || s(5, 4).value === '5') && s(75, 1).flag === 'Y' && irfDays
  if (isIrf !== e3iii(1).n.gt(0) && (isIrf || cms.cells('E-3', 'III').length > 0)) {
    fail('10200E', e3iii(1), s(75, 1))
  }
  if (irfDays && cms.cells('E-3', 'III').length > 0) {
    if ((s(76, 1).flag === 'Y' && s(76, 2).flag === 'N') !== e3iii(5).n.gt(0)) fail('10250E', e3iii(5), s(76, 1))
    const irfNew = s(76, 1).flag === 'N' && s(76, 2).flag === 'Y' && /^[1-5]$/.test(s(76, 3).value ?? '')
    if (irfNew !== e3iii(8).n.gt(0)) fail('10300E', e3iii(8), s(76, 2))
    if (s(76, 1).flag === 'Y' && s(76, 2).flag === 'N' && !e3iii(8).n.isZero()) fail('10350E', e3iii(8), s(76, 1))
    if (s(76, 1).flag === 'N' && s(76, 2).flag === 'N' && e3iii(7).n.gt(0) && !e3iii(6).n.gt(0)) fail('10400E', e3iii(6), e3iii(7))
  }

  // LTCH (E-3 Part IV) & Extended Neoplastic (E-3 Part I): 10450E, 10455E
  const isLtch = s(3, 4).value === '2' && s(80, 1).flag === 'Y' && s(87, 1).flag === 'N' && stats(1, 6).n.gt(0)
  if (isLtch !== e3iv(1).n.gt(0) && (isLtch || cms.cells('E-3', 'IV').length > 0)) {
    fail('10450E', e3iv(1), s(80, 1), s(87, 1))
  }
  if (fyb >= '2014-10-01' && s(3, 4).value === '10' && s(80, 1).flag === 'Y' && s(87, 1).flag === 'Y' && stats(1, 6).n.gt(0) && !e3i(1).n.gt(0)) {
    fail('10455E', e3i(1), s(80, 1), s(87, 1))
  }

  // IPF (E-3 Part II): 10500E, 10600E, 10650E, 10700E, 10750E
  const ipfDays = stats(1, 6).n.gt(0) || stats(16, 6).n.gt(0)
  const isIpf = (s(3, 4).value === '4' || s(4, 4).value === '4') && s(70, 1).flag === 'Y' && ipfDays
  if (isIpf !== e3ii(1).n.gt(0) && (isIpf || cms.cells('E-3', 'II').length > 0)) {
    fail('10500E', e3ii(1), s(70, 1))
  }
  if (ipfDays && cms.cells('E-3', 'II').length > 0) {
    if (s(71, 1).flag === 'Y' && s(71, 2).flag === 'N' && !e3ii(4).n.gt(0)) fail('10600E', e3ii(4), s(71, 1))
    if (s(71, 1).flag === 'N' && s(71, 2).flag === 'Y' && /^[1-5]$/.test(s(71, 3).value ?? '') && !e3ii(7).n.gt(0)) fail('10650E', e3ii(7), s(71, 2))
    if (s(71, 1).flag === 'Y' && s(71, 2).flag === 'N' && !e3ii(7).n.isZero()) fail('10700E', e3ii(7), s(71, 1))
    if (s(71, 1).flag === 'N' && s(71, 2).flag === 'N' && e3ii(6).n.gt(0) && !e3ii(5).n.gt(0)) fail('10750E', e3ii(5), e3ii(6))
  }
}
