// PRM-II Ch. 40 §4095 Table 6 — Transmittal 26 additions and revisions (through Rev. 26, 06-26).
import type { CmsView } from '../cmsView'
import { type Dec } from '../decimal'
import { isIsoDate } from '../rulepack'
import type { Header } from '../types'
import { codeOf, instFor, total } from './ctx'

export const t26Titles = {
  '12130S': 'Report positive resident FTEs on S-3 Part I line 27 column 9 when S-2 line 56 column 1 is Y',
  '12135S': 'Set S-2 line 58 to N when S-2 line 56 column 1 is N',
  '12160S': 'Only approved government/IHS/tribal IPF providers (CCN 4000–4499) may elect all-inclusive rate on S-2 line 115',
  '12410S': 'Zero all bad debt lines when S-2 Part II line 12 is N',
  '12411S': 'Set S-2 Part II line 12 to N when Worksheet S Part I line 4 is L or N',
  '12810S': 'Reconcile S-2 line 124 with Worksheet E-90 and E Part A line 70.76',
  '12981S': 'Zero S-3 Part I line 28 columns 5, 7 and 8 for Rural Emergency Hospitals (type 12)',
  '13262S': 'Zero obsolete S-3 Part II line 15 or lines 15.01–15.02 per effective date',
  '13455S': 'Enter G or N on S-8 line 13 column 3 when line 13 column 1 is Y',
  '10541A': 'Use allowable Worksheet A cost center line numbers on A-8-2 column 1',
  '10005D': 'D-6 Part I column 3 outpatient charges must be less than C Part I column 7 charges',
  '10010D': 'D-6 Part I column 2 inpatient charges must be less than C Part I column 6 charges',
  '10410D': 'D-1 Part II lines 55.02 and 55.03 are mutually exclusive',
  '10411D': 'Report B Part I line 73.01 column 26 when D-1 Part II line 55.03 is positive (FYB < 10/01/2022)',
  '10412D': 'Report B Part I line 78 column 26 when D-1 Part II line 55.03 is positive (FYB >= 10/01/2022)',
  '10510D': 'Reconcile D-4 Part III line 62 column 2 usable organs with Part IV lines 74, 82 and 83',
  '10511D': 'Reconcile D-4 Part III line 63 column 2 Medicare usable organs with Part IV organ counts',
  '10512D': 'D-4 Part IV line 75 must equal the sum of lines 75.01 through 75.04',
  '10513D': 'Reconcile D-4 Part IV line 75.03 column 3 revenue with Part III lines 66.01 and 66.02',
  '10514D': 'Zero D-4 Part IV line 76 columns 1 through 3 for periods beginning on or after 10/01/2022',
  '10515D': 'Report D-4 Part IV column 3 revenue for positive counts on lines 77 through 80 and 82',
  '10516D': 'Reconcile D-4 Part III line 66 column 1 with Part IV column 3 lines 77, 78 and 79.01',
  '10517D': 'D-4 Part IV line 74 must equal line 75 plus lines 77 through 83 for columns 1 and 2',
  '10518D': 'Zero D-4 Part IV lines 75.02 and 79.01 for non-kidney organ acquisition worksheets',
  '10600D': 'D-4 Part III line 62 column 2 total usable organs must be at least line 63 column 2',
  '10081E': 'E Part A line 70.75 or E Part B line 39.75 requires FYB on or after 01/01/2023',
  '10160E': 'E Part A line 45 must equal $435.60 for periods 01/01/2013–09/30/2024 when line 42 > 10% and line 41.01 > 0',
  '10161E': 'E Part A line 45 must equal $435.60 when S Part I line 5 is 2, 3 or 4 (FYB 01/01/2013–09/30/2024)',
  '10162E': 'E Part A line 45 must equal $821.46 when S Part I line 5 is 2, 3 or 4 (FYB 10/01/2024–09/30/2025)',
  '10163E': 'E Part A line 45 must equal $845.13 when S Part I line 5 is 2, 3 or 4 (FYB >= 10/01/2025)',
  '10175E': 'Report positive E Part B line 28.50 monthly facility payment for Rural Emergency Hospitals (type 12)',
  '10191E': 'Omit Worksheet E-90 and zero E Part A line 70.76 when E Part A line 4 beds exceed 100',
  '10192E': 'Worksheet E-90 cannot be completed when S-2 line 140 is Y or lines 141–143 contain data',
  '10710E': 'Report positive E-3 Part VI line 15.01 when line 1 is positive',
  '10310H': 'Report positive H-4 Part II line 31.01 when lines 11 through 14 are positive',
  '20160A': 'Complete Worksheet D-6 when Worksheet A line 77 column 7 is positive',
  '20060D': 'Complete Worksheet D-4 for certified organ acquisition centers with positive Worksheet A costs',
  '20126D': 'Reconcile D-4 Part III line 62 usable organs with Part IV lines 74, 82 and 83 (FYB >= 01/01/2023)',
}

interface Field { address: string; value: string | null; flag: string | null; n: Dec }
type Reader = (line: number, col?: number) => Field
const range = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, i) => i + first)
const rowSet = (cms: CmsView, sheet: string, part: string, inst = '') =>
  [...new Set(cms.cells(sheet, part, inst).map(([l]) => +l))].filter(n => !Number.isNaN(n)).sort((a, b) => a - b)

function isValidA82T26Line(l: number): boolean {
  const n = Math.floor(l)
  return (n >= 4 && n <= 41) || n === 43 || (n >= 50 && n <= 78) ||
    (n >= 90 && n <= 99) || n === 102 || (n >= 105 && n <= 111) || n === 115
}

function toIso(v: string | null): string {
  if (!v) return ''
  const s = v.trim()
  if (isIsoDate(s)) return s
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s)
  if (!m) return ''
  const iso = `${m[3]}-${m[1]}-${m[2]}`
  return isIsoDate(iso) ? iso : ''
}

const ORGAN_CENTERS: [number, number, string][] = [
  [105, 126, 'D4K0000'], [106, 127, 'D4H0000'], [107, 128, 'D4L0000'],
  [108, 129, 'D4U0000'], [109, 130, 'D4P0000'], [110, 131, 'D4I0000'], [111, 132, 'D4S0000'],
]

export function t26Checks(
  cms: CmsView,
  { fyb, fye }: Pick<Header, 'fyb' | 'fye'>,
  sheet: (name: string, part: string, inst?: string) => Reader,
  fail: (code: keyof typeof t26Titles, target: Field, ...related: Field[]) => void,
) {
  const s1 = sheet('S', 'I')
  const s = sheet('S-2', 'I')
  const s2ii = sheet('S-2', 'II')
  const stats = sheet('S-3', 'I')
  const wage = sheet('S-3', 'II')
  const a = sheet('A', '0')
  const b = sheet('B', 'I')
  const c1 = sheet('C', 'I')
  const ea = sheet('E', 'A')
  const eb = sheet('E', 'B')
  const reh = s(3, 4).value === '12'

  // --- S-series T26 additions (12130S, 12135S, 12410S, 12411S, 12810S, 12981S, 13262S, 13455S) ---
  if (fyb >= '2020-12-27' && s(56, 1).flag === 'Y' && !stats(27, 9).n.gt(0)) {
    fail('12130S', stats(27, 9), s(56, 1))
  }
  if (s(56, 1).flag === 'N' && s(58, 1).flag !== null && s(58, 1).flag !== 'N') {
    fail('12135S', s(58, 1), s(56, 1))
  }
  if (fyb >= '2024-10-01') {
    const ccn = (s(3, 2).value ?? '').trim()
    const tail = ccn.length === 6 && /^\d{4}$/.test(ccn.slice(2)) ? Number(ccn.slice(2)) : -1
    if (tail >= 4000 && tail <= 4499 && s(115, 1).flag === 'Y') {
      const ctrl = s(21, 1).n.toNumber()
      // Per FY 2025 IPF PPS Final Rule (42 CFR §412.404), only government/IHS/tribal IPFs (control 7–13) without a charge structure qualify.
      const eligible = Number.isInteger(ctrl) && ctrl >= 7 && ctrl <= 13 && ['A', 'B', 'E'].includes(s(115, 2).value ?? '')
      if (!eligible) fail('12160S', s(115, 1), s(3, 2), s(21, 1))
    }
  }
  if (fyb >= '2025-07-01') {
    if (['L', 'N'].includes(s1(4, 1).value ?? '') && s2ii(12, 1).flag !== 'N') {
      fail('12411S', s2ii(12, 1), s1(4, 1))
    }
    if (s2ii(12, 1).flag === 'N') {
      const bdFields: Field[] = [
        ea(64), eb(34),
        sheet('E-2', '0')(17, 1), sheet('E-2', '0')(17, 2),
        sheet('E-3', 'I')(11), sheet('E-3', 'II')(23), sheet('E-3', 'III')(24),
        sheet('E-3', 'IV')(14), sheet('E-3', 'V')(25), sheet('E-3', 'VI')(8),
        sheet('E-3', 'VII')(34, 1), sheet('E-3', 'VII')(34, 2),
        sheet('H-4', 'II')(27, 2),
        sheet('I-5', '0')(5.05, 1), sheet('I-5', '0')(5.05, 2),
        sheet('J-3', '0')(21), sheet('M-3', '0')(23, 2), sheet('N-4', '0')(9),
      ]
      for (const f of bdFields) {
        if (!f.n.isZero()) { fail('12410S', f, s2ii(12, 1)); break }
      }
    }
  }
  if (fyb >= '2024-10-01') {
    const e90i = sheet('E-90', 'I')
    const e90ii = sheet('E-90', 'II')
    const e90Present = cms.cells('E-90', 'I').length > 0 || cms.cells('E-90', 'II').length > 0
    if (s(124, 1).flag === 'N' && (e90Present || !ea(70.76).n.isZero())) {
      fail('12810S', s(124, 1), ea(70.76), e90i(3, 1))
    } else if (e90i(3, 1).n.gt(0) && s(124, 1).flag !== 'Y') {
      fail('12810S', s(124, 1), e90i(3, 1))
    }
    if (ea(4, 1).n.gt(100) && (e90Present || !ea(70.76).n.isZero())) {
      fail('10191E', ea(4, 1), ea(70.76), e90i(1, 1))
    }
    const e90HasData = range(1, 3).some(l => e90i(l, 1).value !== null) || range(1, 7).some(l => e90ii(l, 1).value !== null)
    const hasHomeOffice = s(140, 1).flag === 'Y' || rowSet(cms, 'S-2', 'I').some(l => l >= 141 && l < 144)
    if (e90HasData && (s(140, 1).flag !== 'N' || hasHomeOffice)) {
      fail('10192E', s(140, 1), e90i(1, 1))
    } else if (hasHomeOffice && e90Present) {
      fail('10192E', s(140, 1), e90i(1, 1))
    }
  }
  if (fyb >= '2023-01-01' && reh) {
    for (const c of [5, 7, 8]) {
      if (!stats(28, c).n.isZero()) { fail('12981S', stats(28, c), s(3, 4)); break }
    }
  }
  if (fye >= '2024-10-01' && cms.cells('S-3', 'II').length > 0) {
    const l15Bad = fyb >= '2022-10-01'
      ? [2, 3, 4, 5].some(c => !wage(15, c).n.isZero())
      : [15.01, 15.02].some(l => [2, 3, 4, 5].some(c => !wage(l, c).n.isZero()))
    if (l15Bad) fail('13262S', wage(15, 2))
  }
  if (fyb >= '2024-10-01') {
    for (const inst of cms.instances('S-8', '0')) {
      const s8 = sheet('S-8', '0', inst)
      if (s8(13, 1).flag === 'Y' && !['G', 'N'].includes(s8(13, 3).value ?? '')) {
        fail('13455S', s8(13, 3), s8(13, 1))
      }
    }
  }

  // --- A-series T26 additions (10541A, 20160A) ---
  const a82 = sheet('A-8-2', '0')
  for (const l of rowSet(cms, 'A-8-2', '0')) {
    if (l >= 200) continue
    const ref = a82(l, 1)
    if (ref.value && ref.n.gt(0) && !isValidA82T26Line(ref.n.toNumber())) fail('10541A', ref)
  }
  if (fye >= '2026-06-30' && a(77, 7).n.gt(0) && !['I', 'II', 'III', 'IV'].some(p => cms.cells('D-6', p).length > 0)) {
    fail('20160A', a(77, 7), sheet('D-6', 'I')(1, 1))
  }

  // --- D-series T26 additions (10005D, 10010D, 10410D–10412D, 10510D–10518D, 10600D, 20060D, 20126D) ---
  if (fyb >= '2020-10-01') {
    for (const inst of cms.instances('D-6', 'I')) {
      const d6 = sheet('D-6', 'I', inst)
      for (const l of rowSet(cms, 'D-6', 'I', inst)) {
        if (l >= 200) continue
        if (d6(l, 3).n.gt(0) && d6(l, 3).n.gte(c1(l, 7).n)) fail('10005D', d6(l, 3), c1(l, 7))
        if (d6(l, 2).n.gt(0) && d6(l, 2).n.gte(c1(l, 6).n)) fail('10010D', d6(l, 2), c1(l, 6))
      }
    }
  }
  if (fye >= '2019-08-07') {
    for (const inst of cms.instances('D-1', 'I')) {
      const d1 = sheet('D-1', 'I', inst)
      if (d1(55.03, 1).n.gt(0) && d1(55.02, 1).n.gt(0)) fail('10410D', d1(55.03, 1), d1(55.02, 1))
      if (d1(55.03, 1).n.gt(0)) {
        if (fyb < '2022-10-01' && !b(73.01, 26).n.gt(0)) fail('10411D', b(73.01, 26), d1(55.03, 1))
        if (fyb >= '2022-10-01' && !b(78, 26).n.gt(0)) fail('10412D', b(78, 26), d1(55.03, 1))
      }
    }
  }
  for (const inst of cms.instances('D-4', '0')) {
    if (!cms.cells('D-4', '0', inst).length) continue
    const code = codeOf('D-4', '0', inst)
    const isKidney = code === 'D4K0000'
    const d4 = sheet('D-4', '0', inst)
    const sum12 = (l: number) => d4(l, 1).n.plus(d4(l, 2).n)

    if (d4(62, 2).n.lt(d4(63, 2).n)) fail('10600D', d4(62, 2), d4(63, 2))
    if (d4(62, 2).n.gt(0)) {
      const expected = fyb >= '2023-01-01'
        ? sum12(74).minus(sum12(82)).minus(sum12(83))
        : sum12(74).minus(sum12(83))
      if (!d4(62, 2).n.eq(expected)) fail('10510D', d4(62, 2), d4(74, 1), d4(83, 1))
    }
    if (fyb >= '2023-01-01') {
      const usable = sum12(74).minus(sum12(82)).minus(sum12(83))
      if (!d4(62, 1).n.eq(usable)) fail('20126D', d4(62, 1), d4(74, 1), d4(82, 1), d4(83, 1))
    }
    if (fyb >= '2022-10-01') {
      if (d4(63, 2).n.gt(0)) {
        const medLines = isKidney ? [75.01, 75.02, 75.03, 77, 78, 79.01] : [75.01, 75.03, 77, 78, 79.01]
        const medSum = total(medLines.map(sum12))
        if (!d4(63, 2).n.eq(medSum)) fail('10511D', d4(63, 2), d4(75.01, 1))
      }
      for (const c of [1, 2]) {
        if (!d4(75, c).n.eq(total([75.01, 75.02, 75.03, 75.04].map(l => d4(l, c).n)))) {
          fail('10512D', d4(75, c), d4(75.01, c))
          break
        }
      }
      if (sum12(75.03).gt(0)) {
        const rev = d4(75.03, 3).n
        const p3 = d4(66.01, 1).n.plus(d4(66.02, 1).n)
        if (!rev.gt(0) || !rev.eq(p3)) fail('10513D', d4(75.03, 3), d4(66.01, 1), d4(66.02, 1))
      }
      if ([1, 2, 3].some(c => !d4(76, c).n.isZero())) fail('10514D', d4(76, 1))
      for (const l of [77, 78, 79, 80, 82]) {
        if (sum12(l).gt(0) && !d4(l, 3).n.gt(0)) { fail('10515D', d4(l, 3), d4(l, 1)); break }
      }
      if (total([77, 78, 79.01].map(sum12)).gt(0)) {
        const revSum = total([77, 78, 79.01].map(l => d4(l, 3).n))
        if (!d4(66, 1).n.gt(0) || !d4(66, 1).n.eq(revSum)) fail('10516D', d4(66, 1), d4(77, 3))
      }
      for (const c of [1, 2]) {
        const expected74 = d4(75, c).n.plus(total(range(77, 83).map(l => d4(l, c).n)))
        if (!d4(74, c).n.eq(expected74)) { fail('10517D', d4(74, c), d4(75, c)); break }
      }
      if (!isKidney && [75.02, 79.01].some(l => !d4(l, 1).n.isZero() || !d4(l, 2).n.isZero())) {
        fail('10518D', d4(75.02, 1), d4(79.01, 1))
      }
    }
  }
  for (const [aLine, s2Line, d4Code] of ORGAN_CENTERS) {
    const certDate = toIso(s(s2Line, 1).value)
    if (a(aLine, 7).n.gt(0) && certDate && certDate <= fye && !s(s2Line, 2).value) {
      const d4Inst = instFor('D-4', '0', d4Code)
      if (!cms.cells('D-4', '0', d4Inst).length) fail('20060D', a(aLine, 7), s(s2Line, 1))
    }
  }

  // --- E-series & H-series T26 additions (10081E, 10160E–10163E, 10175E, 10710E, 10310H) ---
  if (fye >= '2021-12-31' && (ea(70.75).n.gt(0) || eb(39.75).n.gt(0)) && fyb < '2023-01-01') {
    fail('10081E', ea(70.75).n.gt(0) ? ea(70.75) : eb(39.75), s(20, 1))
  }
  if (cms.cells('E', 'A').length > 0 && ea(42).n.gt(10)) {
    const has4101 = ea(41.01, 1).n.gt(0) || ea(41.01, 1.01).n.gt(0)
    const s1l5 = ['2', '3', '4'].includes(s1(5, 1).value ?? '')
    if (fyb >= '2013-01-01' && fyb < '2024-10-01' && has4101) {
      const bad435 = (ea(41.01, 1).n.gt(0) && !ea(45, 1).n.eq('435.6')) ||
        (ea(41.01, 1.01).n.gt(0) && !ea(45, 1.01).n.eq('435.6'))
      if (bad435) {
        if (s1l5) fail('10161E', ea(45, 1), ea(42), s1(5, 1))
        else if (fye >= '2024-06-30') fail('10160E', ea(45, 1), ea(42))
      }
    }
    if (s1l5 && ea(41.01, 1).n.gt(0)) {
      if (fyb >= '2024-10-01' && fyb < '2025-10-01' && !ea(45, 1).n.eq('821.46')) {
        fail('10162E', ea(45, 1), ea(42), s1(5, 1))
      }
      if (fyb >= '2025-10-01' && !ea(45, 1).n.eq('845.13')) {
        fail('10163E', ea(45, 1), ea(42), s1(5, 1))
      }
    }
  }
  if (fyb >= '2023-01-01' && (reh !== eb(28.5).n.gt(0)) && (reh || cms.cells('E', 'B').length > 0)) {
    fail('10175E', eb(28.5), s(3, 4))
  }
  if (fye >= '2022-04-01') {
    for (const inst of cms.instances('E-3', 'VI')) {
      const e3vi = sheet('E-3', 'VI', inst)
      if (e3vi(1, 1).n.gt(0) && !e3vi(15.01, 1).n.gt(0)) fail('10710E', e3vi(15.01, 1), e3vi(1, 1))
    }
    for (const inst of cms.instances('H-4', 'II')) {
      const h4ii = sheet('H-4', 'II', inst)
      for (const c of [1, 2]) {
        if (total(range(11, 14).map(l => h4ii(l, c).n)).gt(0) && !h4ii(31.01, c).n.gt(0)) {
          fail('10310H', h4ii(31.01, c), h4ii(11, c))
        }
      }
    }
  }
}
